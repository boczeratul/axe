import { columns, DEFAULT, limit, MIN, type Fold } from "../columns";
import type { Tab } from "./state";

/** Keep the chat at the left and give a pair room on a full-size iPad. */
export function beside(left: number, width: number, fold?: Fold, share?: number) {
  const thread = share ?? (width >= MIN + 644 ? 0.65 : 0.5);
  const { chat, replies, threadMax } = columns(left, width, true, { ...DEFAULT, thread }, fold, true);
  return { writing: replies && chat, canvas: replies ?? chat, max: threadMax };
}

export function pair(tab: Tab, width: number, drag?: number) {
  if (tab.panes.length < 2 || width < 644) return;
  const max = width - MIN;
  const x = limit(drag ?? Math.round(width * tab.ratio), max);
  return { x, max };
}
