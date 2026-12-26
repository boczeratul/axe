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
  changed?: boolean;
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
        x.bot === row.bot &&
        ((card && x.refs.includes(card)) ||
          (row.message && row.message === x.message && row.chat === x.chat) ||
          (!row.message && !x.message && !card && !x.telegram && row.task && row.task === x.task && !x.board)),
    );
    if (!match) {
      rows.push(row);
      return;
    }
    if (row.board) {
      match.key = row.key;
      match.board = true;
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
    const telegram = Number(l.ref?.match(/^card:(\d+)$/)?.[1]) || undefined;
    const id =
      telegram || !loc.chat
        ? undefined
        : (loc.message ?? (Number(l.text.match(/\b(?:msg|message)\s*[:#]?\s*(\d+)\b/i)?.[1]) || undefined));

    add({
      key: "b" + l.id,
      board: true,
      telegram,
      revision: JSON.stringify([l.since, l.text, l.ref]),
      bot: l.bot,
      question: l.text,
      kind: "Decision",
      at: new Date(l.since * 1000).toISOString(),
      refs,
      task,
      chat: loc.chat,
      message: id,
    });
  }
  for (const row of rows) {
    row.chat ??= chatWith(chats, row.bot)?.id;
    const original = messages.find(
      (m) => m.id === row.message && m.chat_id === row.chat && m.sender === "bot:" + row.bot,
    );
    if (original) {
      const result = results.get(original.id);
      if (result && result.chat_id === original.chat_id && Date.parse(result.at) >= Date.parse(row.at)) {
        row.answer = flagsOf(result).press?.label || result.text || "Attachment";
        row.choice = flagsOf(result).press?.data;
      }
      row.closed = closed(original);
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
  return JSON.stringify([row.bot, row.revision, row.question, row.details, row.message, row.kind]);
}
export function group(rows: Todo[], receipts: Record<string, { version: string; text: string; choice?: string }>) {
  const waiting: Todo[] = [],
    answered: Todo[] = [];
  for (const row of rows) {
    const saved = receipts[row.key];
    const item = !saved
      ? row
      : saved.version === version(row)
        ? { ...row, answer: saved.text, choice: row.choice ?? saved.choice }
        : { ...row, answer: undefined, changed: true };
    if (item.answer || item.closed) answered.push(item);
    else waiting.push(item);
  }
  return { rows: [...waiting, ...answered], count: waiting.length };
}
