import type { Values } from "@axe-os/client-core";
import { BREAKDOWNS, RANGES, type CostBreakdown, type CostRange } from "@axe-os/client-core/cost";
import { newKey } from "../writing";

/** Keep links, not snapshots. Layer resolves them with the current connection's rules. */
export type Filters = {
  widget?: Values;
  range?: CostRange;
  by?: CostBreakdown;
  goals?: "open" | "all";
  goalTab?: "goals" | "routines";
  pulseBot?: string;
  pulseMetric?: "spend" | "done" | "runs" | "you";
  goal?: string | null;
  section?: "spec" | "artifacts" | "events" | "runs";
};
export type Pane = { id: string; target: string; filters: Filters };
export type Tab = { panes: Pane[]; focus: number; ratio: number };
export type Layout = { tabs: Tab[]; active: number; width?: number; shortcuts?: string[] };
export const empty: Layout = { tabs: [], active: 0 };

export function edit(layout: Layout, patch: Partial<Tab>): Layout {
  return { ...layout, tabs: layout.tabs.map((t, i) => i === layout.active ? { ...t, ...patch } : t) };
}

export function place(layout: Layout, target: string, newTab: boolean): Layout {
  const pane = { id: newKey(), target, filters: {} };
  const tab = layout.tabs[layout.active];
  if (!tab || newTab) return { ...layout, active: layout.tabs.length, tabs: [...layout.tabs, { panes: [pane], focus: 0, ratio: 0.5 }] };
  const focus = tab.panes.length === 1 ? 1 : tab.focus;
  const panes = tab.panes.slice();
  panes[focus] = pane;
  return edit(layout, { panes, focus });
}

/** Removing a tab before the current one keeps the same tab selected. */
export function without(layout: Layout, remove: (pane: Pane) => boolean): Layout {
  let active = layout.active;
  const tabs: Tab[] = [];
  layout.tabs.forEach((tab, i) => {
    const panes = tab.panes.filter((pane) => !remove(pane));
    if (panes.length === tab.panes.length) tabs.push(tab);
    else if (panes.length) tabs.push({ ...tab, panes, focus: 0 });
    else if (i < layout.active) active--;
  });
  return { ...layout, tabs, active: Math.max(0, Math.min(active, tabs.length - 1)) };
}

const ratio = (n: number) => Number.isFinite(n) && n > 0 && n < 1;
const record = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);

function valid(f: Filters) {
  return record(f) && (f.range === undefined || RANGES.some((r) => r.id === f.range))
    && (f.by === undefined || BREAKDOWNS.some((b) => b.id === f.by))
    && (f.goals === undefined || f.goals === "open" || f.goals === "all")
    && (f.goalTab === undefined || f.goalTab === "goals" || f.goalTab === "routines")
    && (f.pulseBot === undefined || typeof f.pulseBot === "string")
    && (f.pulseMetric === undefined || ["spend", "done", "runs", "you"].includes(f.pulseMetric))
    && (f.goal == null || typeof f.goal === "string")
    && (f.section === undefined || ["spec", "artifacts", "events", "runs"].includes(f.section))
    && (f.widget === undefined || record(f.widget));
}

export function restore(raw: string | null, server: string): Layout {
  try {
    const saved = JSON.parse(raw ?? "null") as Layout & { server: string };
    if (saved?.server !== server) return empty;
    const { tabs, active, width, shortcuts } = saved;
    if (shortcuts !== undefined && (!Array.isArray(shortcuts) || shortcuts.some((t) => typeof t !== "string" || !t))) return empty;
    if (!Array.isArray(tabs) || !Number.isInteger(active) || (!tabs[active] && !(tabs.length === 0 && active === 0 && shortcuts?.length)) || (width !== undefined && !ratio(width))) return empty;
    const ids = new Set<string>();
    for (const tab of tabs) {
      if (!Array.isArray(tab.panes) || tab.panes.length > 2 || !Number.isInteger(tab.focus) || !tab.panes[tab.focus] || !ratio(tab.ratio)) return empty;
      for (const p of tab.panes) {
        if (typeof p.id !== "string" || !p.id || ids.has(p.id) || typeof p.target !== "string" || !p.target || !valid(p.filters)) return empty;
        ids.add(p.id);
      }
    }
    return { tabs, active, width, shortcuts };
  } catch {
    return empty;
  }
}
