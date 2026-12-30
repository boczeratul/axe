import {
  nodesFrom,
  runtimesFrom,
  type TaskSummary,
  botsFrom,
  resolvedFrom,
  type Chat,
  type ChatMessage,
  type Result,
  type ChatPage,
  type Attachment,
} from "@axe-os/api-types";
import { serviceLogFrom, type AxeTransport } from "@axe-os/data-hub";
import { isChat, isMessage } from "@axe-os/client-core";
import { version } from "../package.json";

import { native, type Credentials } from "./native";
export type { Credentials } from "./native";
const client = { client: "axe_ios_app", client_version: version };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (status: number, error: string): Result<never> => ({ ok: false, status, error });
export const malformed = () => fail(502, "The server returned an invalid response.");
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
  if (signal?.aborted) return fail(0, "Cancelled");
  try {
    const data = mime
      ? new Uint8Array(body as ArrayBuffer)
      : body === undefined
        ? undefined
        : new TextEncoder().encode(JSON.stringify(body));
    const response = await native.request(auth.id, path, method, data, mime);
    if (signal?.aborted) return fail(0, "Cancelled");
    if (response.status < 200 || response.status >= 300) {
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
      return ok(JSON.parse(response.body) as T);
    } catch {
      return malformed();
    }
  } catch {
    return fail(0, "Cannot reach the server. Check the address and your connection.");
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
  async function list<T>(path: string, q: object = {}, signal?: AbortSignal): Promise<Result<T[]>> {
    const r = await request<T[]>(auth, path + "?" + query(q), undefined, signal);
    return r.ok && !Array.isArray(r.value) ? malformed() : r;
  }
  const read = async (q: object, signal?: AbortSignal): Promise<Result<ChatPage>> => {
    const r = await request<ChatPage>(auth, "chats?" + query(q), undefined, signal);
    if (!r.ok) return r;
    if (!Array.isArray(r.value?.chats) || !r.value.chats.every(isChat)) return malformed();
    return ok({ chats: r.value.chats, next: typeof r.value.next === "string" ? r.value.next : null });
  };
  return {
    searchResources: (q, signal) => request(auth, "search?" + query(q), undefined, signal),
    async listDocs(prefix, signal) {
      const r = await request<import("@axe-os/api-types").DocEntry[]>(
        auth,
        "docs?" + query({ prefix }),
        undefined,
        signal,
      );
      if (!r.ok) return r;
      return Array.isArray(r.value)
        ? ok(r.value.filter((d) => typeof d?.path === "string" && typeof d.version === "string"))
        : malformed();
    },
    async listTasks({ state, ...filters } = {}, signal) {
      const params = { fields: "list", ...filters, ...(state === "active" ? {} : { all: 1, state }) };
      const r = await request<TaskSummary[] | { tasks: TaskSummary[] }>(
        auth,
        "tasks?" + query(params),
        undefined,
        signal,
      );
      if (!r.ok) return r;
      const tasks = Array.isArray(r.value) ? r.value : r.value?.tasks;
      if (!Array.isArray(tasks)) return malformed();
      return ok(state && state !== "active" ? tasks.filter((t) => t.state === state) : tasks);
    },
    listRuns: (q, signal) => list("runs", { ...q, live: q?.live ? 1 : undefined }, signal),
    listBotRuns: (q, signal) => list("bot-runs", { ...q, live: q?.live ? 1 : undefined }, signal),
    listAsks: (q, signal) => list("asks", { ...q, unrated: q?.unrated ? 1 : undefined }, signal),
    listGoals: (q, signal) => list("goals", q, signal),
    listRoutines: (q, signal) => list("routines", q, signal),
    listServices: (q, signal) => list("services", q, signal),
    async getServiceLog(name, lines, signal) {
      const r = await request(
        auth,
        "services/" + encodeURIComponent(name) + "/logs?" + query({ lines }),
        undefined,
        signal,
      );
      return r.ok ? ok(serviceLogFrom(r.value)) : r;
    },
    async listNodes(signal) {
      const r = await request(auth, "nodes", undefined, signal);
      return r.ok ? ok(nodesFrom(r.value)) : r;
    },
    async getRuntimes(q, signal) {
      const r = await request(auth, "runtimes?" + query(q ?? {}), undefined, signal);
      return r.ok ? ok(runtimesFrom(r.value)) : r;
    },
    getNodeMetrics: (q, signal) =>
      request(auth, "node/metrics?" + query({ range: "1h", ...q }), undefined, signal),
    getStats: (metric, { stepDays, heatmapDays, ...q } = {}, signal) =>
      request(
        auth,
        "stats/" + metric + "?" + query({ ...q, step_days: stepDays, heatmap_days: heatmapDays }),
        undefined,
        signal,
      ),
    getDoc: (path, version, signal) => request(auth, "docs/file?" + query({ path, version }), undefined, signal),
    getDocLog: (path, signal) => request(auth, "docs/log?" + query({ path }), undefined, signal),
    async getDocComments(path, version, signal) {
      const r = await request<import("@axe-os/api-types").DocCommentList>(
        auth,
        "docs/comments?" + query({ path, version }),
        undefined,
        signal,
      );
      if (!r.ok) return r;
      if (Array.isArray(r.value)) return ok({ comments: r.value, version });
      return Array.isArray(r.value?.comments) ? r : malformed();
    },
    async getBlobMeta(sha256, signal) {
      const r = await request(auth, "refs?ids=" + encodeURIComponent("blob:" + sha256), undefined, signal);
      if (!r.ok) return r;
      const ref = resolvedFrom(r.value)[0];
      if (!ref || ref.status === "missing") return fail(404, "File not found.");
      return ok({
        sha256,
        name: typeof ref.title === "string" ? ref.title : undefined,
        content_type: typeof ref.mime === "string" ? ref.mime : undefined,
        size: typeof ref.size === "number" ? ref.size : undefined,
      });
    },
    getTask: (id, signal) => request(auth, "tasks/" + id, undefined, signal),
    getTaskEvents: (id, signal) => request(auth, "tasks/" + id + "/events", undefined, signal),
    listTaskRuns: (id, signal) => request(auth, "runs?task=" + id + "&limit=200", undefined, signal),
    getRunLog: ({ source, runId }, q, signal) => request(auth, (source === "task" ? "runs/" : "bot-runs/") + runId + "/log?" + query(q ?? {}), undefined, signal),
    getRunMeta: ({ source, runId }, signal) => request(auth, (source === "task" ? "runs/" : "bot-runs/") + runId + "/meta", undefined, signal),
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
