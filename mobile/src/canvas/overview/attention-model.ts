import type { Ask, TaskSummary } from "@axe-os/api-types";

/** Categories that need the owner's call, shown first and in the escalated tone. */
export const URGENT = new Set(["decision", "approval"]);

const CATEGORY_LABEL: Record<string, string> = {
  approval: "Approval",
  decision: "Decision",
  choice: "Choice",
  confirm: "Confirm",
  digest: "Digest",
  access: "Access",
  stuck: "Stuck",
  other: "Other",
};

export function categoryLabel(c: string | undefined): string {
  return c ? (CATEGORY_LABEL[c] ?? c) : "";
}

/** `bot:cedar` reads as `cedar`; any other owner as written. */
export function ownerName(owner: string | null | undefined): string {
  if (!owner) return "";
  return owner.startsWith("bot:") ? owner.slice(4) : owner;
}

export const at = (s: string | undefined) => {
  const t = s ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? t : 0;
};

export type EscalatedItem = { task: TaskSummary; ask: Ask | null; since: string };

/**
 * Escalated tasks with their latest escalation ask, urgent categories
 * (decision, approval) first, then the longest waiting; and the unrated cards
 * that are not about one of those tasks, newest first.
 */
export function attentionQueue(tasks: readonly TaskSummary[], asks: readonly Ask[]) {
  const latest = new Map<number, Ask>();
  for (const a of asks) {
    if (a.kind !== "escalation" || a.task === null) continue;
    const prev = latest.get(a.task);
    if (!prev || at(a.at) > at(prev.at)) latest.set(a.task, a);
  }
  const escalated: EscalatedItem[] = tasks
    .filter((t) => t.state === "escalated")
    .map((task) => {
      const ask = latest.get(task.id) ?? null;
      return { task, ask, since: ask?.at ?? task.updated_at };
    })
    .sort(
      (a, b) =>
        Number(URGENT.has(b.ask?.category ?? "")) - Number(URGENT.has(a.ask?.category ?? "")) ||
        at(a.since) - at(b.since) ||
        a.task.id - b.task.id,
    );
  const shown = new Set(escalated.map((e) => e.task.id));
  const cards = asks
    .filter((a) => a.kind === "card" && !a.rating && (a.task === null || !shown.has(a.task)))
    .sort((a, b) => at(b.at) - at(a.at) || b.id.localeCompare(a.id));
  return { escalated, cards };
}
