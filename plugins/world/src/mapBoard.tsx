import type { NodeInfo } from "@black-studio/plugin";
import { useEffect, useRef, useState } from "react";
import { newLinkId } from "./links";
import { addPin, readPins, removePin } from "./maps";
import { targetGroups, usePicked, type TabContext } from "./tab";
import { RemoveIcon } from "./icons";

/** Which edges of the map a pin is near, so its name turns away from them (see .world-pin in styles.css). */
const near = (pin: { x: number; y: number }) =>
  (pin.x < 0.12 ? " near-left" : pin.x > 0.82 ? " near-right" : "") + (pin.y < 0.1 ? " near-top" : "");

/** How far an arrow key moves a pin being placed, as a share of the map: a small step, or a large one with Shift. */
const STEP = 0.01;
const BIG_STEP = 0.05;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * A map with its pins: the map entry's picture, each pin a name that picks what it marks, or opens it on a double-click.
 * Clicking the map puts a pin there, once the writer says what it marks. From the keyboard, "Add a pin" puts one in the
 * middle, which the arrow keys move. In the map's World tab, and larger on the World view's Maps tab.
 */
export function MapBoard({ mapId, context, large = false }: { mapId: string; context: TabContext; large?: boolean }) {
  const { app, t } = context;
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [nodes, setNodes] = useState<NodeInfo[]>([]);
  const [all, setAll] = useState<Record<string, unknown>>({});
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const [to, setTo] = useState("");
  /** The item picked, whose pins are marked and which the side panel shows. */
  const [picked, setPicked] = usePicked(context);
  /** A click on a pin picks what it marks, and a double-click opens it. */
  const pick = (itemId: string) => {
    setPicked(itemId);
    void app.project.select(itemId);
  };
  const open = (itemId: string) => void app.project.select(itemId, { open: true });
  const frame = useRef<HTMLDivElement>(null);
  /** The pin being placed, which takes the focus when it was put there from the keyboard. */
  const marker = useRef<HTMLDivElement>(null);
  const [fromKeys, setFromKeys] = useState(false);
  useEffect(() => {
    if (pending && fromKeys) marker.current?.focus();
  }, [pending !== null, fromKeys]);

  useEffect(() => {
    let live = true;
    /** Reads the pins and the items they mark, and the picture too when the navigator changed, which is where it's set. */
    const load = async (picture: boolean) => {
      const [p, n, data] = await Promise.all([
        picture ? (app.project.picture?.(mapId) ?? null) : undefined,
        app.project.nodes(),
        app.project.itemsWithData?.() ?? ({} as Record<string, unknown>),
      ]);
      if (!live) return;
      if (picture) setUrl(p);
      setNodes(n);
      setAll(data);
    };
    void load(true);
    const stop = context.watch((what) => {
      if (what.has("items") || what.has("nodes")) void load(what.has("nodes"));
    });
    return () => {
      live = false;
      stop();
    };
  }, [mapId]);

  /** Changes the map's data: reads it, changes it, and writes it, once more if it changed meanwhile. */
  const change = async (edit: (current: unknown) => unknown) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await app.project.setItemData!(mapId, edit(await app.project.getItemData!(mapId)));
        return;
      } catch (err) {
        const name = (err as Error).name;
        if (name === "Stale" && attempt === 0) continue;
        app.ui.notify(name === "ReadOnly" ? t("tab.readOnly") : (err as Error).message);
        return;
      }
    }
  };

  if (url === undefined) return null;
  if (!url)
    return large ? (
      <div className="empty">
        <p>{t("map.noPicture")}</p>
      </div>
    ) : (
      <p className="insp-hint">{t("map.noPicture")}</p>
    );
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pins = Object.entries(readPins(all[mapId])).filter(([, p]) => byId.get(p.to) && !byId.get(p.to)!.inTrash);
  const groups = targetGroups(nodes, t, mapId);

  return (
    <div className={`world-map${large ? " large" : ""}`}>
      <div className="world-map-head">
        {/* While a pin is placed from the keyboard, the hint says how to move it. */}
        <p className="insp-hint">{pending && fromKeys ? t("map.placing") : t("map.hint")}</p>
        {!pending && (
          <button
            className="btn ghost sm"
            onClick={() => {
              setFromKeys(true);
              setPending({ x: 0.5, y: 0.5 });
            }}
          >
            {t("map.add")}
          </button>
        )}
      </div>
      <div
        ref={frame}
        className="world-map-frame"
        onClick={(e) => {
          const box = frame.current!.getBoundingClientRect();
          setFromKeys(false);
          setPending({ x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height });
        }}
      >
        <img src={url} alt={byId.get(mapId)?.title ?? ""} draggable={false} />
        {pins.map(([id, pin]) => (
          <div
            key={id}
            className={`world-pin${near(pin)}${picked === pin.to ? " picked" : ""}`}
            data-pin={id}
            style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}
            onClick={(e) => {
              e.stopPropagation();
              // The dot itself does what its name does.
              if (e.target === e.currentTarget) pick(pin.to);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) open(pin.to);
            }}
          >
            <span className="world-pin-body">
              <button
                className="world-pin-label"
                title={t("view.cardHint")}
                aria-current={picked === pin.to ? "true" : undefined}
                onClick={() => pick(pin.to)}
                onDoubleClick={() => open(pin.to)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  open(pin.to);
                }}
              >
                {byId.get(pin.to)!.title}
              </button>
              <button className="world-pin-remove" title={t("map.remove")} aria-label={t("map.remove")} onClick={() => void change((cur) => removePin(cur, id))}>
                <RemoveIcon size={10} />
              </button>
            </span>
          </div>
        ))}
        {pending && (
          <div
            ref={marker}
            className="world-pin pending"
            style={{ left: `${pending.x * 100}%`, top: `${pending.y * 100}%` }}
            tabIndex={0}
            role="img"
            aria-label={t("map.placing")}
            title={t("map.placing")}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                return setPending(null);
              }
              const step = e.shiftKey ? BIG_STEP : STEP;
              const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
              if (!move) return;
              e.preventDefault();
              setPending({ x: clamp(pending.x + move[0]), y: clamp(pending.y + move[1]) });
            }}
          />
        )}
      </div>
      {pending && (
        <form
          className="world-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (!to) return;
            void change((cur) => addPin(cur, { ...pending, to }, newLinkId())).then(() => {
              setPending(null);
              setTo("");
            });
          }}
        >
          <select className="select" aria-label={t("map.pinWhat")} value={to} onChange={(e) => setTo(e.target.value)} autoFocus={!fromKeys}>
            <option value="">{t("map.pinWhat")}</option>
            {groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.items.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <button className="btn sm" type="submit" disabled={!to}>
            {t("map.pin")}
          </button>
          <button className="btn ghost sm" type="button" onClick={() => setPending(null)}>
            {t("map.cancel")}
          </button>
        </form>
      )}
    </div>
  );
}
