import { validateManifest } from "../../../desktop/src/shared/canvas/contract";
import { isStoreWidgetId } from "../../../desktop/src/shared/canvas/store-widgets";

export const overviews = {
  tasks: "Tasks",
  cost: "Cost & Usage",
  runs: "Runs",
  attention: "Attention",
  services: "Services",
  fleet: "Fleet",
  goals: "Goals",
  pulse: "Pulse",
};
export type Overview = keyof typeof overviews;
export type WidgetInfo = { id: string; title: string; version: string; revision: string };

export function storeManifest(id: string, content?: string) {
  if (!isStoreWidgetId(id) || !content || content.length > 65536) return null;
  try {
    const result = validateManifest(JSON.parse(content));
    if (!result.ok) return null;
    const m = result.value;
    if (m.id !== id || m.source !== "store" || m.entry.kind !== "blob") return null;
    return m;
  } catch {
    return null;
  }
}
export function widgetInfo(id: string, content?: string): WidgetInfo | null {
  const m = storeManifest(id, content);
  if (!m || m.entry.kind !== "blob") return null;
  return {
    id,
    title: m.title.trim().slice(0, 140),
    version: m.version,
    revision: m.version + "@" + m.entry.ref.slice(5),
  };
}
