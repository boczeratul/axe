import { botsOf, isReadOnly, isThread, unchatted, type BotSummary, type Chat } from "@axe-os/api-types";

export function threadsButton(chat: Chat) {
  const count = isReadOnly(chat) ? 0 : (chat.thread_summary?.unread ?? 0);
  return count > 0
    ? { label: `Threads, ${count} unread`, badge: count > 99 ? "99+" : String(count) }
    : { label: "Threads" };
}

export function title(chat: Chat) {
  if (isThread(chat)) return cleanDisplayTitle(chat.title || "") || `Thread #${chat.id}`;
  const bots = botsOf(chat);
  return isReadOnly(chat) && bots.length >= 2 ? bots.slice(0, 2).join(" ↔ ") : bots[0] || chat.title;
}

export function ago(at: string, now: number) {
  const minutes = Math.floor((now - Date.parse(at)) / 60000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return "now";
  if (minutes < 60) return minutes + "m";
  return minutes < 1440 ? Math.floor(minutes / 60) + "h" : Math.floor(minutes / 1440) + "d";
}

const recent = (a: Chat, b: Chat) => b.updated_at.localeCompare(a.updated_at) || b.id - a.id;
export function activity(retainedId?: number) {
  const unread = (c: Chat) => Number(c.id === retainedId || c.unread + (c.thread_summary?.unread ?? 0) > 0);
  return (a: Chat, b: Chat) => unread(b) - unread(a) || recent(a, b);
}

type Row =
  { kind: "chat"; chat: Chat } | { kind: "bot"; bot: BotSummary } | { kind: "header"; count: number };

// Mirror Desktop chatRailItems. Search and archive also expose individual thread hits on iOS.
export function sections(
  chats: Chat[],
  bots: BotSummary[],
  query = "",
  archived = false,
  retainedParent?: number,
) {
  const term = query.trim().toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(term);
  const writable: Chat[] = [],
    readOnly: Chat[] = [];
  for (const chat of chats) {
    if (Boolean(chat.archived_at) !== archived) continue;
    if (isThread(chat) && (!(archived || term) || !chat.last_message)) continue;
    const names = botsOf(chat);
    if (term && ![title(chat), chat.title, ...names].some(matches)) continue;
    if (!isReadOnly(chat)) writable.push(chat);
    else if (names.length >= 2) readOnly.push(chat);
  }
  const rows: Row[] = writable.sort(activity(retainedParent)).map((chat) => ({ kind: "chat", chat }));
  if (!archived)
    for (const bot of unchatted(bots, chats)) if (matches(bot.name)) rows.push({ kind: "bot", bot });
  const count = rows.length;
  if (readOnly.length) rows.push({ kind: "header", count: readOnly.length });
  for (const chat of readOnly.sort(recent)) rows.push({ kind: "chat", chat });
  return { rows, count };
}

export function subtitle(chat: Chat, total: number) {
  const working = chat.status === "working" || !!chat.thread_summary?.working;
  if (chat.archived_at) return "Archived";
  if (!total) return working ? "Working…" : chat.status === "queued" ? "Waiting to start" : "Idle";
  const threads = total + (total === 1 ? " thread" : " threads");
  if (working) return "Working… · " + threads;
  const n = chat.thread_summary?.unread;
  return threads + " · " + (n ? n + " unread" : "Idle");
}
export function botInitials(raw: string): string {
  const cleaned = raw.trim().replace(/^bot:/i, "").trim();
  if (!cleaned) return "?";
  const parts = cleaned
    .split(/[-_\s./:]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const a = Array.from(parts[0])[0] ?? "";
    const b = Array.from(parts[1])[0] ?? "";
    return (a + b).toLocaleUpperCase();
  }
  const token = parts[0] ?? cleaned;
  // Split camelCase if a single token has internal uppercase boundaries (e.g. "axeOs" -> "AO").
  const camel = token.match(/[A-Z][a-z0-9]*|[a-z0-9]+|[^\x00-\x7F]+/g);
  if (camel && camel.length >= 2) {
    const a = Array.from(camel[0])[0] ?? "";
    const b = Array.from(camel[1])[0] ?? "";
    return (a + b).toLocaleUpperCase();
  }
  const chars = Array.from(token);
  return chars.slice(0, 2).join("").toLocaleUpperCase() || "?";
}
function cleanDisplayTitle(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;
  let s = trimmed;
  s = s.replace(/^(?:>\s*)+/, "");
  s = s.replace(/^#{1,6}\s+/, "");
  s = s.replace(/!?\[([^\]]+)\]\([^)]*\)?/g, "$1");
  for (let pass = 0; pass < 2; pass++) {
    s = s.replace(/`([^`]+)`/g, "$1");
    s = s.replace(/\*\*([^*]+)\*\*/g, "$1");
    s = s.replace(/(^|[\s([{"'“‘])__([^_\s](?:[^_]*[^_\s])?)__(?=$|[\s.,;:!?)\]}"'”’])/g, "$1$2");
    s = s.replace(/~~([^~]+)~~/g, "$1");
    s = s.replace(/(^|[\s([{"'“‘])\*([^*\s](?:[^*]*[^*\s])?)\*(?=$|[\s.,;:!?)\]}"'”’])/g, "$1$2");
    s = s.replace(/(^|[\s([{"'“‘])_([^_\s](?:[^_]*[^_\s])?)_(?=$|[\s.,;:!?)\]}"'”’])/g, "$1$2");
  }
  // Unclosed trailing bold/code markers from 80-char auto-derived truncation.
  s = s.replace(/(^|[\s([{"'“‘])\*\*([^*\s][^*]*)$/, "$1$2");
  s = s.replace(/(^|[\s([{"'“‘])`([^`\s][^`]*)$/, "$1$2");
  s = s.replace(/\s+/g, " ").trim();
  return s || trimmed;
}
