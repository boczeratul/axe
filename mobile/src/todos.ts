import { telegramHtml } from "./telegramHtml";
import {
  botsOf,
  chatWith,
  flagsOf,
  refsOf,
  type Ask,
  type Chat,
  type ChatMessage,
  type TaskSummary,
} from "@axe-os/api-types";
import type { BoardLine } from "../../web/lib/api";
import {
  attentionQueue,
  categoryLabel,
  ownerName,
} from "../../desktop/src/renderer/canvas/presets/attention-model";

export type Decision = Pick<BoardLine, "id" | "ref" | "task" | "text" | "since"> & { bot: string };
export type Todo = {
  key: string;
  bot: string;
  question: string;
  at: string;
  kind: string;
  refs: string[];
  task?: number;
  title?: string;
  chat?: number;
  message?: number;
  details?: string;
  telegram?: number;
  revision?: string;
  answer?: string;
  choice?: string;
  closed?: boolean;
  board?: boolean;
  shared?: boolean;
  sourceAt?: string;
  answeredAt?: string;
  card?: Card;
};
export function badge(count: number) {
  return count > 99 ? "99+" : count ? String(count) : "";
}
export function availability(sources: Record<string, { status: string }>, count: number) {
  const missing = Object.keys(sources).filter((k) => sources[k].status === "error");
  const loading = Object.values(sources).some((s) => s.status === "idle" || s.status === "loading");
  return { missing, loading, empty: !count && !loading && !missing.length };
}
function taskOf(refs: string[], text: string) {
  const ids = new Set(refs.map((r) => r.match(/^task:#?(\d+)$/)?.[1]).filter(Boolean));
  if (ids.size > 1) return;
  return Number([...ids][0] ?? text.match(/(?:\btask\s*[:#]?\s*|^\s*#)(\d+)\b/i)?.[1]) || undefined;
}
function location(text: string, bot: string, chats: Chat[], server: string) {
  const link = text.match(
    /(?:https?:\/\/[^\s/]+|axe:\/)?\/(?:chats?|threads?)\/\d+(?:\?[\w=&]+)?|\bchat:\d+(?:\?[\w=&]+)?/i,
  )?.[0];
  if (link)
    try {
      const url = new URL(link.replace(/^chat:(\d+)/, "/chats/$1"), server);
      const id = Number(url.searchParams.get("thread") ?? link.split("?")[0].split(/[/:]/).pop());
      if (
        (url.protocol === "axe:" || url.origin === new URL(server).origin) &&
        Number.isSafeInteger(id) &&
        id > 0 &&
        !chats.some((c) => c.id === id && !botsOf(c).includes(bot))
      )
        return {
          chat: id,
          message: Number(url.searchParams.get("message") ?? url.searchParams.get("msg")) || undefined,
        };
    } catch {
      /* Ignore malformed URLs in free text. */
    }
  const n = Number(text.match(/\b(?:chat|thread)\s+#?(\d+)\b/i)?.[1]);
  return { chat: chats.find((c) => c.id === n && botsOf(c).includes(bot))?.id };
}
export function todos(
  lines: Decision[],
  tasks: TaskSummary[],
  asks: Ask[],
  messages: ChatMessage[],
  chats: Chat[],
  server: string,
  cards: Card[] = [],
  shared: Record<string, string> = {},
) {
  const rows: Todo[] = [];
  const results = new Map<number, ChatMessage>();
  for (const m of messages) {
    const id = flagsOf(m).press?.message ?? m.reply_to;
    if (id && m.sender === "owner") results.set(id, m);
  }
  for (const m of messages) {
    const f = flagsOf(m);
    if (!m.sender.startsWith("bot:") || !f.buttons?.length || closed(m)) continue;
    const refs = refsOf(m);
    const task = taskOf(refs, m.text);
    if (task && !refs.includes("task:" + task)) refs.push("task:" + task);
    rows.push({
      key: "m" + m.id,
      bot: ownerName(m.sender),
      question: m.text || "Choose an option",
      kind: f.buttons.map((b) => b[0]).join(" / "),
      at: m.at,
      chat: m.chat_id,
      message: m.id,
      revision: f.edited_at ?? m.at,
      refs,
      task,
    });
  }
  // Only join unambiguous identities. Two open cards on one task may ask different questions.
  function add(row: Todo) {
    // Board card refs use bot_messages IDs, a different space from chat_messages.
    const card = row.refs.find((r) => r.startsWith("card:"));
    const match = rows.find(
      (x) =>
        !(x.board && row.board) &&
        x.bot === row.bot &&
        ((card && x.refs.includes(card)) ||
          (row.message && row.message === x.message && row.chat === x.chat) ||
          (!row.message &&
            !x.message &&
            !row.telegram &&
            !card &&
            !x.telegram &&
            row.task &&
            row.task === x.task &&
            !x.board)),
    );
    if (!match) {
      rows.push(row);
      return;
    }
    if (row.board) {
      match.key = row.key;
      match.board = true;
      match.telegram = row.telegram;
      match.revision = row.revision;
      if (match.message) {
        match.question = row.question;
        match.kind = row.kind;
      }
    }
    match.refs = [...new Set([...match.refs, ...row.refs])];
    match.title ??= row.title;
    match.task ??= row.task;
    match.chat ??= row.chat;
    match.message ??= row.message;
    if (row.board || Date.parse(row.at) < Date.parse(match.at)) match.at = row.at;
    if (row.question !== match.question) match.details = [match.details, row.question].filter(Boolean).join("\n");
  }
  for (const { task, ask, since } of attentionQueue(tasks, asks).escalated) {
    const bot = ownerName(task.owner?.startsWith("bot:") ? task.owner : (ask?.bot ?? task.owner));
    const question = ask?.question || task.title;
    add({
      key: "t" + task.id,
      revision: ask?.id ?? since,
      bot,
      question,
      kind: categoryLabel(ask?.category) || "Escalated",
      at: since,
      task: task.id,
      title: task.title,
      refs: ["task:" + task.id],
      ...location(question, bot, chats, server),
    });
  }
  for (const l of lines) {
    const refs = l.ref ? [l.ref] : [];
    const task = l.task ?? taskOf(refs, "Board: " + l.text);
    if (task && !refs.includes("task:" + task)) refs.push("task:" + task);
    const loc = location([l.ref, l.text].join(" "), l.bot, chats, server);
    const telegram = Number(l.ref?.match(/^card:(\d+)$/)?.[1] ?? l.text.match(/\bcard:(\d+)\b/)?.[1]) || undefined;
    const id =
      telegram || !loc.chat
        ? undefined
        : (loc.message ?? (Number(l.text.match(/\b(?:msg|message)\s*[:#]?\s*(\d+)\b/i)?.[1]) || undefined));

    add({
      key: "b" + l.id,
      board: true,
      telegram,
      revision: JSON.stringify([l.since, l.text]),
      bot: l.bot,
      question: telegram ? telegramHtml(l.text).plain.replace(/\s+/g, " ").trim() : l.text,
      kind: "Decision",
      at: new Date(l.since * 1000).toISOString(),
      refs,
      task,
      chat: loc.chat,
      message: id,
    });
  }
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = source(row);
    if (key && row.board) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const row of rows) {
    row.chat ??= chatWith(chats, row.bot)?.id;
    const key = source(row);
    row.shared = !!key && ((counts.get(key) ?? 0) > 1 || shared[row.key] === key);
    const original = messages.find(
      (m) => m.id === row.message && m.chat_id === row.chat && m.sender === "bot:" + row.bot,
    );
    const card = cards.find((m) => m.bot === row.bot && m.id === row.telegram && m.direction === "out");
    row.card = card;
    row.sourceAt = original?.at ?? card?.at;
    if (!row.shared && original) {
      const result = results.get(original.id);
      if (result && result.chat_id === original.chat_id && Date.parse(result.at) >= Date.parse(original.at)) {
        row.answer = flagsOf(result).press?.label || result.text || "Attachment";
        row.choice = flagsOf(result).press?.data;
        row.answeredAt = result.at;
      }
      row.closed = closed(original);
    }
    if (!row.shared && (card?.flags?.answered || card?.flags?.closed)) {
      row.answer =
        card.flags.answered?.label || (card.flags.closed ? "Closed on Telegram" : "Answered on Telegram");
    }
    row.refs = row.refs.filter((r) => /^(task|doc):/.test(r));
  }
  return rows.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.key.localeCompare(b.key));
}

export function closed(m: ChatMessage) {
  const raw = m.flags as Record<string, unknown> | null;
  return !!(
    flagsOf(m).deleted ||
    raw?.answered ||
    raw?.closed ||
    raw?.superseded ||
    raw?.superseded_by ||
    /^(?:closed|decided|superseded):/i.test(m.text.trim())
  );
}
export function version(row: Todo) {
  if (row.board) return JSON.stringify([row.bot, row.revision]);
  return JSON.stringify([row.bot, row.revision, row.question, row.details, row.message, row.kind]);
}
export type Card = {
  bot: string;
  id: number;
  at: string;
  direction: string;
  text: string;
  flags?: { buttons?: string[][]; answered?: { label?: string }; closed?: string };
};
export type Receipt = { version: string; text: string; choice?: string; at?: string };

export function source(row: Todo) {
  if (row.telegram) return row.bot + ":card:" + row.telegram;
  if (row.message) return row.chat + ":message:" + row.message;
}

// Installed builds stored [since, text, ref] inside the revision. The link
// and the presentation (including a joined escalation) aren't the question.
export function sameQuestion(row: Todo, saved: Receipt) {
  if (!row.board) return saved.version === version(row);
  try {
    const [bot, revision] = JSON.parse(saved.version);
    const [since, text] = JSON.parse(revision);
    return (
      bot === row.bot &&
      row.revision === JSON.stringify([since, text]) &&
      !(saved.at && row.sourceAt && Date.parse(row.sourceAt) > Date.parse(saved.at))
    );
  } catch {
    return false;
  }
}

export function group(items: Todo[], receipts: Record<string, Receipt>) {
  const all = items.map((row) => {
    const saved = receipts[row.key];
    if (!saved) return row;
    if (sameQuestion(row, saved)) return { ...row, answer: saved.text, choice: row.choice ?? saved.choice };
    // A changed line must not inherit the old message's answer.
    if (
      saved.at &&
      (Date.parse(row.answeredAt ?? "") > Date.parse(saved.at) ||
        Date.parse(row.sourceAt ?? "") > Date.parse(saved.at))
    )
      return row;
    return { ...row, answer: undefined, choice: undefined, closed: false };
  });
  const rows = all.filter((r) => !r.answer && !r.closed);
  return { all, rows, count: rows.length };
}
