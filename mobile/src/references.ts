import { refWords } from "../../desktop/src/shared/refs";
import { refView, type ResolvedRef, type RefView } from "../../packages/ui/src/components/ref-view";

export type References = Map<string, RefView>;

export function referenceViews(entries: Record<string, ResolvedRef | null | undefined>) {
  const views: References = new Map();
  for (const [ref, entry] of Object.entries(entries)) {
    const view = refView(ref, entry ?? undefined);
    // A transport failure doesn't establish that the target is missing.
    if (entry === null) view.status = "found";
    views.set(ref, view);
  }
  return views;
}

export function dockRefs(text: string, refs: string[]) {
  // Match Desktop's proseOf. Code and link labels don't render inline chips.
  const prose = text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(/\[[^\]\n]*\]\([^)\n]*\)/g, " ");
  const inline = new Set(refWords(prose, new Set(refs)).map((w) => w.ref));
  return refs.filter((ref) => !inline.has(ref));
}

export const stateText = (v: RefView) =>
  v.status === "loading" ? "Loading…" : v.kind === "task" && v.status === "found" ? v.description : v.note;

export const chipText = (v: RefView) => [v.idText, v.title, v.note].filter(Boolean).join(" ");
