import { type Attachment, type Chat, type ChatMessage, type Result } from "@axe-os/api-types";
import type { AxeDataHub } from "@axe-os/data-hub";
import { ok } from "./transport";

export type Target =
  | { kind: "chat"; chat: Chat }
  | { kind: "reply"; parent: Chat; root: ChatMessage }
  | { kind: "new"; parent: Chat };
export type ReplyTarget =
  Target | { kind: "todo"; key: string; bot: string; chatId?: number; message?: number; context: string };
export const draftId = (target: ReplyTarget) =>
  target.kind === "todo"
    ? "todo-" + target.key
    : target.kind === "chat"
      ? "chat-" + target.chat.id
      : target.kind === "reply"
        ? "reply-" + target.root.id
        : "new-" + target.parent.id;
export type Draft = {
  text: string;
  attachments: Attachment[];
  quote?: ChatMessage;
  key?: string;
  error?: string;
  busy?: boolean;
};
export const blank: Draft = { text: "", attachments: [] };
export function layout(width: number) {
  return width >= 1000 ? "three" : width >= 640 ? "split" : "compact";
}
export type Focus = "main" | "thread";
export function panes(width: number, thread: boolean, focus: Focus | null) {
  const mode = layout(width);
  return {
    rail: mode === "three",
    main: !thread || mode !== "compact" || focus === "main",
    thread: thread && (mode !== "compact" || focus !== "main"),
  };
}

export async function submit(
  hub: AxeDataHub,
  target: ReplyTarget,
  draft: Draft,
  key: string,
): Promise<Result<Chat | null>> {
  const message = {
    text: draft.text.trim(),
    replyTo: draft.quote?.id,
    attachments: draft.attachments,
    idempotencyKey: draft.key ?? key,
  };
  if (target.kind === "todo") {
    let chatId = target.chatId;
    if (!chatId) {
      const pair = await hub.action({ type: "pairChat", bot: target.bot });
      if (!pair.ok) return pair;
      chatId = pair.value.id;
    }
    const sent = await hub.action({
      type: "sendMessage",
      chatId,
      ...message,
      replyTo: target.message,
      text: target.message
        ? message.text
        : "> " + target.context.replace(/\s+/g, " ").trim().slice(0, 140) + "\n\n" + message.text,
    });
    return sent.ok ? ok(null) : sent;
  }
  if (target.kind === "new") {
    const result = await hub.action({ type: "startThread", chatId: target.parent.id, ...message });
    return result.ok ? ok(result.value.thread) : result;
  }
  let chat: Chat;
  if (target.kind === "reply") {
    const opened = await hub.action({ type: "openThread", chatId: target.parent.id, msgId: target.root.id });
    if (!opened.ok) return opened;
    chat = opened.value;
  } else chat = target.chat;
  const sent = await hub.action({ type: "sendMessage", chatId: chat.id, ...message });
  return sent.ok ? ok(target.kind === "reply" ? chat : null) : sent;
}

export function chatLink(input: string, server: string) {
  try {
    const url = new URL(input.replace(/^chat:(\d+)/, "axe://chats/$1"), server);
    const path =
      url.protocol === "axe:"
        ? "/" + url.host + url.pathname
        : url.origin === new URL(server).origin
          ? url.pathname
          : "";
    const m = path.match(/^\/(?:chats?|threads?)\/(\d+)\/?$/);
    if (!m) return;
    const id = Number(url.searchParams.get("thread") ?? m[1]);
    return Number.isSafeInteger(id) && id > 0 ? id : undefined;
  } catch {
    return;
  }
}

const paneMinimum = 320;

// Settings holds the user's choice in points. A smaller window only limits
// the projection of that choice, never the stored preference.
export function railSplit(width: number, end: number, companion: "threads" | "canvas" | "none", saved: unknown) {
  const reserve =
    companion === "canvas" ? 360 + paneMinimum : companion === "threads" ? 2 * paneMinimum : paneMinimum;
  const max = Math.max(0, Math.min(420, Math.floor(end - reserve)));
  const min = Math.min(220, max);
  const preferred =
    typeof saved === "number" && Number.isFinite(saved) && saved > 0 ? saved : Math.min(248, width * 0.29);
  return { min, max, x: Math.max(min, Math.min(max, Math.round(preferred))) };
}

// The fraction is relative to the safe space after the Chats rail.
export function threadSplit(space: number, fraction: number) {
  const min = paneMinimum;
  const max = space - min;
  const preferred = Number.isFinite(fraction) ? fraction : 0.5;
  return { min, max, left: Math.max(min, Math.min(max, Math.round(space * preferred))) };
}
