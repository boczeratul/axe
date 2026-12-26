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
    /(?:https?:\/\/[^\s/]+|axe:\/)?\/(?:chats?|threads?)\/\d+(?:\?[\w=&]+)?|\bchat:\d+(?:\?thread=\d+)?/i,
  )?.[0];
  if (link)
    try {
      const url = new URL(link.replace(/^chat:(\d+)/, "/chats/$1"), server);
      const id = Number(url.searchParams.get("thread") ?? link.split("?")[0].split(/[/:]/).pop());
      if ((url.protocol === "axe:" || url.origin === new URL(server).origin) && id)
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
  const pressed = new Set(messages.map((m) => flagsOf(m).press?.message));
  for (const m of messages) {
    const f = flagsOf(m),
      raw = m.flags as Record<string, unknown> | null;
    if (
      !m.sender.startsWith("bot:") ||
      !f.buttons?.length ||
      f.deleted ||
      pressed.has(m.id) ||
      raw?.answered ||
      raw?.closed ||
      raw?.superseded ||
      raw?.superseded_by ||
      /^(?:closed|decided|superseded):/i.test(m.text.trim())
    )
      continue;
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
      refs,
      task,
    });
  }
  // Only join unambiguous identities. Two open cards on one task may ask different questions.
  function add(row: Todo) {
    // Board card refs use bot_messages IDs, a different space from chat_messages.
    const card = row.refs.find((r) => r.startsWith("card:"));
    const sameCard = card && rows.find((x) => x.bot === row.bot && x.refs.includes(card));
    const byMessage = row.message ? rows.filter((x) => x.message === row.message) : [];
    const matches = byMessage.length
      ? byMessage
      : rows.filter((x) => row.task && row.task === x.task && !(x.message && row.message));
    const match = sameCard || (matches.length === 1 ? matches[0] : undefined);
    if (
      !match ||
      (!sameCard && !row.message && match.key.startsWith(row.key[0]) && match.question !== row.question) ||
      (row.message && match.chat && row.chat && row.chat !== match.chat)
    ) {
      rows.push(row);
      return;
    }
    match.refs = [...new Set([...match.refs, ...row.refs])];
    match.title ??= row.title;
    match.task ??= row.task;
    match.chat ??= row.chat;
    match.message ??= row.message;
    if (Date.parse(row.at) < Date.parse(match.at)) match.at = row.at;
    if (row.question !== match.question) match.details = [match.details, row.question].filter(Boolean).join("\n");
  }
  for (const { task, ask, since } of attentionQueue(tasks, asks).escalated) {
    const bot = ownerName(ask?.bot ?? task.owner);
    const question = ask?.question || task.title;
    add({
      key: "t" + task.id,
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
    const id = loc.message ?? (Number(l.text.match(/\b(?:msg|message)\s*[:#]?\s*(\d+)\b/i)?.[1]) || undefined);
    const exact = id ? messages.find((m) => m.id === id && m.sender === "bot:" + l.bot) : undefined;
    add({
      key: "b" + l.id,
      bot: l.bot,
      question: l.text,
      kind: "Decision",
      at: new Date(l.since * 1000).toISOString(),
      refs,
      task,
      chat: loc.chat || exact?.chat_id,
      message: loc.chat || exact ? id : undefined,
    });
  }
  for (const row of rows) {
    const related = messages.filter(
      (m) => m.sender === "bot:" + row.bot && refsOf(m).some((r) => row.refs.includes(r)),
    );
    const ids = new Set(related.map((m) => m.chat_id));
    if (!row.chat && ids.size === 1) row.chat = related[0].chat_id;
    row.chat ??= chatWith(chats, row.bot)?.id;
    row.refs = row.refs.filter((r) => /^(task|doc):/.test(r));
  }
  return rows.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.key.localeCompare(b.key));
}
