import type { Goal, RoutineSummary } from "@axe-os/api-types";
import type { Tone } from "./overview-tone";

/** Goal states the Open filter keeps. */
export const OPEN = new Set(["active", "proposed", "paused"]);

/** A goal's tone: active ok (warn while idle with no next action), anything else quiet. */
export function goalTone(g: Goal): Tone {
  if (g.state === "active") return g.idle_since ? "warn" : "ok";
  return "idle";
}

/** Closed goals read dimmed; proposed and paused ones stay at full weight. */
export const closed = (g: Goal) => g.state === "done" || g.state === "dropped";

const STATE_WORD: Record<string, string> = { active: "Active", proposed: "Proposed", paused: "Paused", done: "Done", dropped: "Dropped" };
export const goalStateWord = (g: Goal) => STATE_WORD[g.state] ?? g.state;

/** `$1.84`, `$0`. */
export const money = (usd: number) => (usd < 0.005 ? "$0" : `$${usd.toFixed(2)}`);

/** This week's spend against the budget: `$12.40 of $50/wk`, `$3.10 this week`, or empty. */
export function budgetText(g: Goal): string {
  const spent = g.budget?.cost_spent;
  const cap = g.budget?.cost_week ?? g.budget_cost_week;
  if (spent === undefined && cap === null) return "";
  if (cap !== null && cap !== undefined) return `${money(spent ?? 0)} of ${money(cap)}/wk`;
  return `${money(spent ?? 0)} this week`;
}

/** Over its weekly cost or attention budget. */
export function overBudget(g: Goal): boolean {
  const b = g.budget;
  if (!b) return false;
  return (b.cost_week !== null && b.cost_spent > b.cost_week) || (b.attention_week !== null && b.attention_spent > b.attention_week);
}

/** Counts for the Goals strip. */
export function goalCounts(goals: readonly Goal[]) {
  const c = { active: 0, proposed: 0, idle: 0, over: 0 };
  for (const g of goals) {
    if (g.state === "active") c.active++;
    if (g.state === "proposed") c.proposed++;
    if (g.state === "active" && g.idle_since) c.idle++;
    if (OPEN.has(g.state) && overBudget(g)) c.over++;
  }
  return c;
}

/** Counts for the Routines strip. */
export function routineCounts(routines: readonly RoutineSummary[]) {
  const live = routines.filter((r) => !r.archived);
  const on = live.filter((r) => r.enabled);
  const next = on.reduce<number | null>((n, r) => (r.next_at > 0 && (n === null || r.next_at < n) ? r.next_at : n), null);
  return { enabled: on.length, paused: live.length - on.length, archived: routines.length - live.length, next };
}
