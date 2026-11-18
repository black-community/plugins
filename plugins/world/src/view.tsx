import type { MetaInfo, NodeInfo } from "@black-studio/plugin";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { holds, KINDS } from "./kinds";
import { linksOf, namesOf } from "./links";
import { usePicked, type TabContext, type ViewMode } from "./tab";
import { CalendarView } from "./calendarView";
import { MapView } from "./mapView";

/** An entry as a card shows it. */
interface Card {
  node: NodeInfo;
  names: string;
  meta: MetaInfo | null;
}

/** Whether a card matches what's typed in the search: its name, other names, synopsis or any field. */
const matches = (card: Card, query: string) => {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return true;
  const texts = [card.node.title, card.names, card.meta?.synopsis ?? "", ...Object.values(card.meta?.fields ?? {})];
  return texts.some((text) => text.toLocaleLowerCase().includes(q));
};

/** The first filled fields of a card, to show under its synopsis. */
const glimpse = (meta: MetaInfo | null) =>
  Object.entries(meta?.fields ?? {})
    .filter(([, v]) => v.trim())
    .slice(0, 2);

/** The World view's tabs and their names. */
const MODES = [
  ["entries", "view.mode.entries"],
  ["maps", "view.mode.maps"],
  ["calendar", "view.mode.calendar"],
] as const;

/**
 * The World view, with the book's other views: the world's entries as cards, its maps, or the scenes in its calendar,
 * on three tabs. The tab is kept while the writer is elsewhere, and opening a map from an item's World tab shows it on
 * the Maps tab.
 */
export function WorldView({ context }: { context: TabContext }) {
  const { app, t } = context;
  const [mode, setMode] = useState<ViewMode>(context.viewMode());

  useEffect(() => context.watch((what) => what.has("view") && setMode(context.viewMode())), []);

  const choose = (m: ViewMode) => {
    if (m === mode) return;
    context.setViewMode(m);
    setMode(m);
    // Each tab shows something else, so what was picked on the last one isn't shown beside this one.
    app.ui.clearPick?.();
  };
  const modes = (
    <div className="segmented world-view-modes" role="group" aria-label={t("view.modes")}>
      {MODES.map(([m, label]) => (
        <button key={m} aria-pressed={mode === m} onClick={() => choose(m)}>
          {t(label)}
        </button>
      ))}
    </div>
  );
  if (mode === "maps") return <MapView context={context} modes={modes} />;
  if (mode === "calendar") return <CalendarView context={context} modes={modes} />;
  return <EntriesView context={context} modes={modes} />;
}

/**
 * Every entry as a card, grouped by kind. Characters and places include the book's own, which are part of the world
 * too; World's own are marked. It has a search, a filter by what they're linked to, and a row of the kinds with how
 * many of each, to jump to them. Clicking a card shows its sheet and links in the side panel, and double-clicking opens it.
 */
function EntriesView({ context, modes }: { context: TabContext; modes: ReactNode }) {
  const { app, t } = context;
  const [cards, setCards] = useState<Card[] | null>(null);
  const [nodes, setNodes] = useState<NodeInfo[]>([]);
  const [all, setAll] = useState<Record<string, unknown>>({});
  const [query, setQuery] = useState("");
  const [linkedTo, setLinkedTo] = useState("");
  /** The card picked here, which the side panel shows beside the view. */
  const [picked, setPicked] = usePicked(context);
  const view = useRef<HTMLDivElement>(null);

  /**
   * The cards' synopses and fields, read once for each entry. They send no event as they're edited, so the card picked
   * last is read again when the writer moves on from it (below), and a new entry is read when it first shows.
   */
  const metas = useRef(new Map<string, MetaInfo | null>());
  const reload = useRef<() => void>(() => {});

  useEffect(() => {
    let live = true;
    const load = async () => {
      const [n, data, off] = await Promise.all([app.project.nodes(), app.project.itemsWithData?.() ?? ({} as Record<string, unknown>), context.kindsOff()]);
      // World's entries, characters and places, except of a kind the writer turned off, and the book's own characters and places.
      const entries = n.filter(
        (x) =>
          !x.inTrash &&
          (x.kind?.startsWith("world:") ? !off.includes(x.kind.slice("world:".length)) : x.type === "character" || x.type === "place"),
      );
      const known = metas.current;
      const read = await Promise.all(entries.map((e) => (known.has(e.id) ? known.get(e.id)! : app.project.meta(e.id))));
      if (!live) return;
      entries.forEach((e, i) => known.set(e.id, read[i]));
      setNodes(n);
      setAll(data);
      setCards(entries.map((node, i) => ({ node, names: namesOf(data[node.id]), meta: read[i] })));
    };
    void load();
    reload.current = () => void load();
    const stop = context.watch((what) => {
      if (what.has("items") || what.has("nodes") || what.has("shared")) void load();
    });
    return () => {
      live = false;
      stop();
    };
  }, []);

  // A card's synopsis and fields send no event as they're edited in the side panel, so the card picked last is read
  // again when the writer moves on from it.
  const lastPick = useRef(picked);
  useEffect(() => {
    if (lastPick.current === picked) return;
    if (lastPick.current) metas.current.delete(lastPick.current);
    lastPick.current = picked;
    reload.current();
  }, [picked]);

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const exists = (id: string) => !!byId.get(id) && !byId.get(id)!.inTrash;
  /** The items that have links, to filter by: anything linked to something. */
  const linkedItems = [...new Set(nodes.filter((n) => exists(n.id) && linksOf(n.id, all, exists).length).map((n) => n.id))]
    .map((id) => byId.get(id)!)
    .sort((a, b) => a.title.localeCompare(b.title));
  const linked = linkedTo ? new Set(linksOf(linkedTo, all, exists).map((l) => l.other)) : null;
  const shown = (cards ?? []).filter((c) => matches(c, query) && (!linked || linked.has(c.node.id)));
  /** The groups of cards, by World's kinds, leaving out those with nothing to show. */
  const groups = KINDS.map((kind) => ({
    id: kind.id,
    label: t(kind.plural),
    cards: shown.filter((c) => holds(kind, c.node)).sort((a, b) => a.node.title.localeCompare(b.node.title)),
  })).filter((g) => g.cards.length);
  const jump = (id: string) => view.current?.querySelector(`[data-kind="${id}"]`)?.scrollIntoView({ block: "start" });

  return (
    <div className="world-view" ref={view}>
      <div className="world-view-bar">
        {modes}
        <input
          className="input selectable"
          type="search"
          aria-label={t("view.search")}
          placeholder={t("view.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {linkedItems.length > 0 && (
          <select className="select" aria-label={t("view.linkedTo")} value={linkedTo} onChange={(e) => setLinkedTo(e.target.value)}>
            <option value="">{t("view.anyLink")}</option>
            {linkedItems.map((n) => (
              <option key={n.id} value={n.id}>
                {t("view.linkedToItem", { name: n.title })}
              </option>
            ))}
          </select>
        )}
        <button className="btn ghost sm" onClick={() => context.chooseKinds()}>
          {t("kinds.button")}
        </button>
      </div>
      {cards === null ? null : cards.length === 0 ? (
        <div className="empty">
          <h3>{t("view.empty.title")}</h3>
          <p>{t("view.empty")}</p>
        </div>
      ) : shown.length === 0 ? (
        <div className="empty">
          <h3>{t("view.noMatch")}</h3>
          <button
            className="btn"
            onClick={() => {
              setQuery("");
              setLinkedTo("");
            }}
          >
            {t("view.clearSearch")}
          </button>
        </div>
      ) : (
        <>
          {groups.length > 1 && (
            <nav className="world-jump" aria-label={t("view.jump")}>
              {groups.map((g) => (
                <button key={g.id} className="world-jump-kind" onClick={() => jump(g.id)}>
                  {g.label} <span className="world-count">{g.cards.length}</span>
                </button>
              ))}
            </nav>
          )}
          {groups.map((g) => (
            <section key={g.id} className="world-view-group" data-kind={g.id}>
              <h3 className="field-label">
                {g.label} <span className="world-count">{g.cards.length}</span>
              </h3>
              <div className="world-cards">
                {g.cards.map((c) => (
                  <button
                    key={c.node.id}
                    className={`world-card${picked === c.node.id ? " picked" : ""}`}
                    data-entry={c.node.id}
                    title={t("view.cardHint")}
                    aria-current={picked === c.node.id ? "true" : undefined}
                    // A click shows it in the side panel, beside the cards. A double-click or Enter opens it.
                    onClick={() => {
                      setPicked(c.node.id);
                      void app.project.select(c.node.id);
                    }}
                    onDoubleClick={() => void app.project.select(c.node.id, { open: true })}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      void app.project.select(c.node.id, { open: true });
                    }}
                  >
                    <span className="world-card-head">
                      <strong>{c.node.title}</strong>
                      {c.node.kind?.startsWith("world:") && (c.node.type === "character" || c.node.type === "place") && (
                        <span className="world-card-own" title={t("view.ownHint")}>
                          {t("section")}
                        </span>
                      )}
                    </span>
                    {c.names && <span className="world-card-names">{c.names}</span>}
                    {c.meta?.synopsis && <span className="world-card-synopsis">{c.meta.synopsis}</span>}
                    {glimpse(c.meta).map(([field, value]) => (
                      <span key={field} className="world-card-field">
                        <em>{field}</em> {value}
                      </span>
                    ))}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
