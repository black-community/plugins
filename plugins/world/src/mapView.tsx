import type { NodeInfo } from "@black-studio/plugin";
import { useEffect, useState, type ReactNode } from "react";
import { MapBoard } from "./mapBoard";
import type { TabContext } from "./tab";

/**
 * The World view's Maps tab: one of the world's maps, as large as the view, with its pins. The maps are named in a row
 * above it, to pick another. Opening a map from an item's World tab shows it here.
 */
export function MapView({ context, modes }: { context: TabContext; modes: ReactNode }) {
  const { app, t } = context;
  const [maps, setMaps] = useState<NodeInfo[] | null>(null);
  const [chosen, setChosen] = useState(context.currentMap());

  useEffect(() => {
    let live = true;
    const load = async () => {
      const nodes = await app.project.nodes();
      if (!live) return;
      setMaps(nodes.filter((n) => n.kind === "world:map" && !n.inTrash).sort((a, b) => a.title.localeCompare(b.title)));
      setChosen(context.currentMap());
    };
    void load();
    const stop = context.watch((what) => {
      if (what.has("nodes") || what.has("view")) void load();
    });
    return () => {
      live = false;
      stop();
    };
  }, []);

  /** Makes a map and opens it, so the writer can give it a picture on its Sheet tab. */
  const addMap = async () => {
    try {
      const id = await app.project.create({ kind: "map" }, t("mapView.newMap"));
      context.showMap(id);
      await app.project.select(id, { open: true });
    } catch (err) {
      app.ui.notify((err as Error).name === "ReadOnly" ? t("tab.readOnly") : (err as Error).message);
    }
  };

  if (maps === null) return null;
  if (!maps.length)
    return (
      <div className="world-view">
        <div className="world-view-bar">{modes}</div>
        <div className="empty">
          <h3>{t("mapView.none.title")}</h3>
          <p>{t("mapView.none")}</p>
          <button className="btn primary" onClick={() => void addMap()}>
            {t("mapView.add")}
          </button>
        </div>
      </div>
    );
  const map = maps.find((m) => m.id === chosen) ?? maps[0];
  return (
    <div className="world-view world-map-view">
      <div className="world-view-bar">
        {modes}
        <span className="world-bar-gap" />
        <button className="btn ghost sm" onClick={() => void app.project.select(map.id, { open: true })}>
          {t("mapView.sheet")}
        </button>
      </div>
      {/* The world's maps by name, to switch between them: the one shown is marked. */}
      <div className="world-map-names" role="group" aria-label={t("mapView.choose")}>
        {maps.map((m) => (
          <button
            key={m.id}
            className="world-map-name"
            aria-pressed={m.id === map.id}
            onClick={() => {
              if (m.id === map.id) return;
              context.showMap(m.id);
              setChosen(m.id);
              // Another map is something else on screen, so nothing is picked on it yet.
              app.ui.clearPick?.();
            }}
          >
            {m.title}
          </button>
        ))}
      </div>
      <MapBoard key={map.id} mapId={map.id} context={context} large />
    </div>
  );
}
