import {
  botsFrom,
  resolvedFrom,
  type Chat,
  type ChatMessage,
  type Result,
  type ChatPage,
  type Attachment,
} from "@axe-os/api-types";
import type { AxeTransport } from "@axe-os/data-hub";
import { isChat, isMessage } from "../../desktop/src/shared/frames";
import { version } from "../package.json";

export type Credentials = { server: string; key: string };
const client = { client: "axe_ios_app", client_version: version };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (status: number, error: string): Result<never> => ({ ok: false, status, error });
export const malformed = () => fail(502, "The server returned an invalid response.");
export function headers(key: string): Record<string, string> {
  return { "x-axe-protocol": "2", ...(key ? { Authorization: "Bearer " + key } : {}) };
}
const query = (fields: object) =>
  Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== false)
    .map(([k, v]) => k + "=" + encodeURIComponent(String(v)))
    .join("&");

export async function request<T>(
  auth: Credentials,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
  method = body === undefined ? "GET" : "POST",
  mime?: string,
): Promise<Result<T>> {
  const abort = new AbortController();
  const cancel = () => abort.abort();
  const timer = setTimeout(cancel, mime ? 90000 : 15000);
  signal?.addEventListener("abort", cancel);
  if (signal?.aborted) cancel();
  try {
    const response = await fetch(auth.server + "/api/" + path, {
      method,
      headers: {
        ...headers(auth.key),
        "Cache-Control": "no-store",
        ...(body === undefined ? {} : { "Content-Type": mime || "application/json" }),
      },
      body: mime ? (body as ArrayBuffer) : JSON.stringify(body),
      signal: abort.signal,
      credentials: "omit",
    });
    if (!response.ok) {
      const status = response.status;
      return fail(
        status,
        status === 401 || status === 403
          ? "Access denied. Check your API key and permissions."
          : status === 400 && path.includes("pairing")
            ? "This pairing link is invalid, expired or already used."
            : status === 413
              ? "This file is too large."
              : status === 429
                ? "Too many requests. Try again shortly."
                : "Axe could not complete this request (HTTP " + status + ").",
      );
    }
    if (response.status === 204) return ok(null as T);
    try {
      return ok((await response.json()) as T);
    } catch {
      return malformed();
    }
  } catch {
    return fail(0, "Cannot reach the server. Check the address and your connection.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

function post(m: Parameters<AxeTransport["sendMessage"]>[0]) {
  return {
    ...client,
    text: m.text,
    refs: m.refs,
    attachments: m.attachments,
    idempotency_key: m.idempotencyKey,
    reply_to: m.replyTo,
  };
}
export function transport(auth: Credentials): AxeTransport {
  const read = async (q: object, signal?: AbortSignal): Promise<Result<ChatPage>> => {
    const r = await request<ChatPage>(auth, "chats?" + query(q), undefined, signal);
    if (!r.ok) return r;
    if (!Array.isArray(r.value?.chats) || !r.value.chats.every(isChat)) return malformed();
    return ok({ chats: r.value.chats, next: typeof r.value.next === "string" ? r.value.next : null });
  };
  return {
    async listChats(signal) {
      const r = await read({}, signal);
      return r.ok ? ok(r.value.chats) : r;
    },
    pageChats: read,
    async listMessages(id, q, signal) {
      const r = await request<{ messages: ChatMessage[] }>(
        auth,
        `chats/${id}/messages?${query(q)}`,
        undefined,
        signal,
      );
      if (!r.ok) return r;
      return Array.isArray(r.value?.messages) && r.value.messages.every((m) => isMessage(m) && m.chat_id === id)
        ? ok(r.value.messages)
        : malformed();
    },
    async listBots(signal) {
      const r = await request(auth, "bots", undefined, signal);
      return r.ok ? ok(botsFrom(r.value)) : r;
    },
    async resolveRefs(refs, signal) {
      const r = await request(auth, "refs?ids=" + refs.map(encodeURIComponent).join(","), undefined, signal);
      return r.ok ? ok(resolvedFrom(r.value)) : r;
    },
    sendMessage: (m) => request(auth, `chats/${m.chatId}/messages`, post(m)),
    editMessage: (id, msg, body) => request(auth, `chats/${id}/messages/${msg}`, body, undefined, "PATCH"),
    pressButton: (id, msg, data, key) =>
      request(auth, `chats/${id}/messages/${msg}/press`, { ...client, data, idempotency_key: key }),
    openThread: (id, msg) => request(auth, `chats/${id}/messages/${msg}/thread`, {}),
    startThread: (m) => request(auth, `chats/${m.chatId}/threads`, { ...post(m), title: m.title }),
    updateChat: (id, body) => request(auth, `chats/${id}`, body, undefined, "PATCH"),
    pairChat: (bot) => request<Chat>(auth, "chats/pair", { with: bot }),
    async markRead(id, seq) {
      const r = await request(auth, `chats/${id}/read`, { seq });
      return r.ok ? ok(null) : r;
    },
  };
}
export async function upload(
  auth: Credentials,
  name: string,
  mime: string,
  bytes: ArrayBuffer,
): Promise<Result<Attachment>> {
  const r = await request<Attachment>(auth, "blobs", bytes, undefined, "POST", mime);
  if (!r.ok) return r;
  return /^[a-f0-9]{64}$/.test(r.value?.sha256)
    ? ok({ name, mime, size: bytes.byteLength, sha256: r.value.sha256 })
    : malformed();
}
