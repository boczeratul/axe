import { runFailed, type RunsListItem } from "@axe-os/data-hub";

/** A run's outcome for its text tone: running, failed, interrupted (the node stopped or reconciled it) or done. */
export function runOutcome(run: RunsListItem): "running" | "failed" | "interrupted" | "done" {
  if (run.live) return "running";
  if (runFailed(run)) return "failed";
  const reason = run.source === "task" ? run.end_reason : run.stop_reason;
  if (reason && reason !== "exit") return "interrupted";
  return "done";
}

export const OUTCOME_LABEL = { running: "Running", failed: "Failed", interrupted: "Interrupted", done: "Done" } as const;

/** A bot run's context in words: `background`, `axe_chat:12` -> `Chat 12`, `telegram:…` -> `Telegram`. */
export function contextLabel(context: string | undefined): string {
  if (!context) return "";
  if (context === "background") return "Background";
  if (context.startsWith("axe_chat:")) return `Chat ${context.slice("axe_chat:".length)}`;
  if (context.startsWith("telegram:")) return "Telegram";
  return context;
}

/** Counts for the summary strip, over the fetched runs. */
export function runCounts(runs: readonly RunsListItem[]) {
  const c = { running: 0, task: 0, bot: 0, failed: 0 };
  for (const r of runs) {
    if (r.live) {
      c.running++;
      if (r.source === "task") c.task++;
      else c.bot++;
    } else if (runFailed(r)) c.failed++;
  }
  return c;
}
