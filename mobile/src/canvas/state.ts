import { metrics } from "../tokens";
import { isStoreWidgetId } from "../../../desktop/src/shared/canvas/store-widgets";
import { overviews } from "./catalog";
import { computePixelLayout } from "../../../desktop/src/renderer/canvas/canvas-layout";
import { clampRatio } from "../../../desktop/src/shared/canvas/split-tree";
import { isControlPlaneUrl, validateBrowserUrl } from "../../../desktop/src/shared/browser";
import type { Resource } from "./links";
export type Selection = {
  section?: string;
  owner?: string;
  label?: string;
  sort?: "updated" | "created" | "id";
  q?: string;
  node?: string;
  bot?: string;
  source?: string;
  range?: string;
  breakdown?: string;
  open?: string;
  lens?: "you" | "runs";
  run?: number;
  version?: string;
  widgetState?: Record<string,unknown>;
  removed?: boolean;
  filter?: string;
  url?: string;
  host?: string; // Tunnel title only. Never persist a handoff URL.
  expanded?: string[];
  offset?: number;
};
export type Pane = { id: string; resource: Resource; view: Selection };
export type Tab = { panes: Pane[]; focus: number; ratio: number };
export type CanvasState = { tabs: Tab[]; active: number };
export const empty: CanvasState = { tabs: [], active: 0 };
export function place(state: CanvasState, pane: Pane, newTab = false): CanvasState {
  const tabs = state.tabs.slice();
  const current = tabs[state.active];
  if (!current || newTab) {
    tabs.push({ panes: [pane], focus: 0, ratio: 0.5 });
    return { tabs, active: tabs.length - 1 };
  }
  const panes = [...current.panes];
  const focus = panes.length === 1 ? 1 : current.focus;
  panes[focus] = pane;
  tabs[state.active] = { ...current, panes, focus };
  return { ...state, tabs };
}
export function edit(state: CanvasState, patch: Partial<Tab>): CanvasState {
  return { ...state, tabs: state.tabs.map((t, i) => (i === state.active ? { ...t, ...patch } : t)) };
}
export function closePane(state: CanvasState, index: number): CanvasState {
  const panes = state.tabs[state.active].panes.filter((_, i) => i !== index);
  if (panes.length) return edit(state, { panes, focus: 0 });
  const tabs = state.tabs.filter((_, i) => i !== state.active);
  return { tabs, active: Math.max(0, Math.min(state.active, tabs.length - 1)) };
}
export const gutter = metrics.touch;
export function geometry(tab: Tab, width: number) {
  if (tab.panes.length < 2 || width < 600 + gutter) return null;
  const min = 300 / (width - gutter);
  const ratio = Math.max(min, Math.min(1 - min, clampRatio(tab.ratio)));
  return computePixelLayout(
    {
      type: "split",
      id: "pair",
      direction: "horizontal",
      ratio,
      first: { type: "leaf", paneId: "left" },
      second: { type: "leaf", paneId: "right" },
    },
    width,
    1,
    gutter,
  );
}
// A removed widget stays visible until dismissed, and may return while the
// app is running. Keep its neighbour and the active tab across relaunch.
export function forStorage(state: CanvasState): CanvasState {
  let active = state.active;
  const tabs: Tab[] = [];
  state.tabs.forEach((t, i) => {
    const panes = t.panes.filter((p) => p.resource.kind !== "widget" || !p.view.removed);
    if (panes.length === t.panes.length) tabs.push(t);
    else if (panes.length) tabs.push({ ...t, panes, focus: 0 });
    else if (i < state.active) active--;
  });
  return { tabs, active: Math.max(0, Math.min(active, tabs.length - 1)) };
}
export function restore(raw: string | null, server: string): CanvasState {
  try {
    const state = JSON.parse(raw ?? "") as CanvasState & { server: string };
    if (state.server !== server || !Array.isArray(state.tabs) || !state.tabs[state.active]) return empty;
    for (const tab of state.tabs) {
      if (![1, 2].includes(tab.panes.length) || !tab.panes[tab.focus] || !Number.isFinite(tab.ratio)) return empty;
      for (const { id, resource: r, view } of tab.panes) {
        if (!id || !view) return empty;
        switch (r.kind) {
          case "overview":
            if (!Object.hasOwn(overviews, r.name)) return empty;
            break;
          case "widget":
            if (typeof r.id !== "string" || !isStoreWidgetId(r.id)) return empty;
            break;
          case "portal":
          case "web":
            if (!validateBrowserUrl(r.url).ok || (r.kind === "portal" && !isControlPlaneUrl(r.url, server)))
              return empty;
            break;
          case "task":
            if (!Number.isSafeInteger(r.id) || r.id <= 0) return empty;
            break;
          case "blob":
            if (!/^[a-f0-9]{64}$/.test(r.hash)) return empty;
            break;
          case "doc":
            if (typeof r.path !== "string" || !r.path) return empty;
            break;
          case "tunnel":
            if (!/^[a-z0-9-]+$/i.test(r.tunnel)) return empty;
            break;
          default:
            return empty;
        }
      }
    }
    return { active: state.active, tabs: state.tabs };
  } catch {
    return empty;
  }
}
