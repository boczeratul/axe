import type { TaskSummary } from "@axe-os/api-types";

/** Counts of the not-done states, for the summary strip. */
export function stateCounts(tasks: readonly TaskSummary[]) {
  const c = { in_progress: 0, escalated: 0, waiting: 0, pending: 0 };
  for (const t of tasks) {
    if (t.state === "in_progress") c.in_progress++;
    else if (t.state === "escalated") c.escalated++;
    else if (t.state === "waiting" || t.state === "blocked") c.waiting++;
    else if (t.state === "pending") c.pending++;
  }
  return c;
}
