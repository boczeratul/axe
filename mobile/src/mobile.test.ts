import { afterEach, describe, expect, it, vi } from "vitest";
import type { Chat, ChatMessage } from "@axe-os/api-types";
import { AxeDataHub } from "@axe-os/data-hub";
import { pairingLink } from "../../desktop/src/shared/profiles";
import { Live } from "./live";
import { transport } from "./transport";
import { blank, chatLink, draftId, layout, panes, railSplit, threadSplit, submit, type Target } from "./model";

import { native } from "./native";
vi.mock("./native", () => ({
  native: {
    request: async (_: string, path: string, method: string, data?: Uint8Array) => {
      const res = await fetch(path, { method, body: data ? new TextDecoder().decode(data) : undefined });
      return { status: res.status, body: await res.text() };
    },
    openSocket: vi.fn(async () => {}),
    closeSocket: vi.fn(async () => {}),
    receive: vi.fn(),
    ping: vi.fn(async () => {}),
  },
}));
const auth = { server: "https://axe.example.com", id: "fixture" };
const parent = { id: 1, title: "Trail", kind: "direct", members: [], unread: 0 } as unknown as Chat;
const thread = { ...parent, id: 2, kind: "thread", parent_chat_id: 1, root_message_id: 4 };
const root = { chat_id: 1, id: 4, text: "Route", sender: "owner", at: "2026-01-01", kind: "text" } as ChatMessage;
const target: Target = { kind: "reply", parent, root };
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("HTTP", () => {
  it("reads blob names and MIME types from the refs response", async () => {
    const sha256 = "a".repeat(64);
    const ref = "blob:" + sha256;
    const metadata = { name: "路線.md", content_type: "text/markdown; charset=utf-8", size: 1545 };
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ refs: [{ ref, found: true, ...metadata }] }))
      .mockResolvedValueOnce(Response.json({ refs: [{ ref, found: false }] })));
    const api = transport(auth);
    expect(await api.getBlobMeta!(sha256)).toEqual({ ok: true, value: { sha256, ...metadata } });
    expect(await api.getBlobMeta!(sha256)).toMatchObject({ ok: false, status: 404 });
  });

  it("sends the same search, task, history and log parameters as Desktop", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ items: [] }))
      .mockResolvedValueOnce(Response.json({ tasks: [{ state: "done" }, { state: "pending" }] }))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ text: "All clear" }))
      .mockResolvedValueOnce(Response.json({ items: [] }));
    vi.stubGlobal("fetch", fetch);
    const api = transport(auth);
    await api.searchResources!({ kinds: ["doc", "task"], q: "a+b", limit: 40 });
    expect(await api.listTasks!({ state: "done", owner: "bot:cedar" })).toEqual({
      ok: true,
      value: [{ state: "done" }],
    });
    await api.getStats!("history", { stepDays: 1, heatmapDays: 14, tz: "Etc/UTC" });
    expect(await api.getServiceLog!("a/b", 100)).toMatchObject({ value: { text: "All clear" } });
    expect(await api.listRuns!({ live: true, limit: 100 })).toMatchObject({ ok: false, status: 502 });
    expect(fetch.mock.calls.map(([path]) => path)).toEqual([
      "search?kinds=doc%2Ctask&q=a%2Bb&limit=40",
      "tasks?fields=list&owner=bot%3Acedar&all=1&state=done",
      "stats/history?tz=Etc%2FUTC&step_days=1&heatmap_days=14",
      "services/a%2Fb/logs?lines=100",
      "runs?live=1&limit=100",
    ]);
  });
  it("validates lists, preserves query cursors and distinguishes a bad key", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ chats: [parent], next: "b" }))
      .mockResolvedValueOnce(Response.json({ messages: [root] }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetch);
    const api = transport(auth);
    expect(await api.pageChats({ q: "a b", cursor: "a+1", archived: true })).toMatchObject({
      ok: true,
      value: { next: "b" },
    });
    expect(fetch.mock.calls[0][0]).toContain("q=a%20b&cursor=a%2B1&archived=true");
    expect(await api.listMessages(2, {})).toMatchObject({ ok: false, status: 502 });
    expect(await api.listChats()).toMatchObject({ ok: false, status: 401 });
  });
  it("leaves a reply local until submit and uses the same key across a lost response", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json(thread))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(Response.json(thread))
      .mockResolvedValueOnce(Response.json({ ...root, id: 5, chat_id: 2 }));
    vi.stubGlobal("fetch", fetch);
    const hub = new AxeDataHub({ transport: transport(auth) });
    const draft = { ...blank, text: "Map", key: "same" };
    expect(draftId(target)).toBe("reply-4");
    expect(fetch).not.toHaveBeenCalled();
    expect((await submit(hub, target, draft, "other")).ok).toBe(false);
    expect((await submit(hub, target, draft, "another")).ok).toBe(true);
    const sends = fetch.mock.calls.filter(([url]) => url.endsWith("2/messages"));
    expect(sends).toHaveLength(2);
    for (const [, options] of sends)
      expect(JSON.parse(options.body)).toMatchObject({
        client: "axe_ios_app",
        client_version: expect.any(String),
        idempotency_key: "same",
      });
    hub.dispose();
  });
});
it("decodes only valid events, pings, resumes after 4000 and foreground, stops on 4004", async () => {
  vi.useFakeTimers();
  const hub = new AxeDataHub({ transport: transport(auth) });
  const event = vi.spyOn(hub, "applyEvent");
  const status = vi.fn();
  const live = new Live(auth, hub, status);
  let next!: (frame: { text?: string; code?: string }) => void;
  vi.mocked(native.receive).mockImplementation(
    () =>
      new Promise((resolve) => {
        next = resolve;
      }),
  );
  const frame = async (data: object) => {
    next({ text: JSON.stringify(data) });
    await vi.advanceTimersByTimeAsync(0);
  };
  live.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(native.openSocket).toHaveBeenCalledWith(auth.id, undefined);
  await frame({ type: "hello", principal: "owner", protocol: 2, last: 2 });
  await frame({ type: "ready", last: 2 });
  await frame({ type: "message", chat_id: 1, message: root });
  await frame({ type: "message", chat_id: 2, message: { ...root, id: 80 } });
  expect(event).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(15000);
  expect(native.ping).toHaveBeenCalledOnce();
  next({ code: "4000" });
  await vi.advanceTimersByTimeAsync(1);
  expect(native.openSocket).toHaveBeenLastCalledWith(auth.id, 4);
  await frame({ type: "hello", principal: "owner", protocol: 2, last: 88 });
  live.pause();
  live.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(native.openSocket).toHaveBeenLastCalledWith(auth.id, 4);
  next({ code: "4004" });
  await vi.advanceTimersByTimeAsync(90000);
  live.start();
  expect(status).toHaveBeenLastCalledWith("Revoked");
  expect(native.openSocket).toHaveBeenCalledTimes(3);
  hub.dispose();
});
it("keeps draft identity and focused pane through folding, rotation and window resize", () => {
  const drafts = new Map([
    [draftId(target), "reply"],
    [draftId({ kind: "chat", chat: parent }), "main"],
  ]);
  expect([466, 669, 951, 1024].map(layout)).toEqual(["compact", "split", "split", "three"]);
  for (const w of [951, 466, 669, 1024, 375]) {
    expect(panes(w, true, "main").main).toBe(true);
    expect(panes(w, true, "thread").thread).toBe(true);
    expect(panes(w, true, null).main).toBe(w >= 640);
    expect(drafts.get(draftId(target))).toBe("reply");
  }
});
it("accepts pairing and chat links for their intended host", () => {
  expect(pairingLink("axe-desktop://connect?server=example.com&pair=axe_p_" + "a".repeat(43))?.server).toBe(
    "https://example.com",
  );
  for (const href of ["chat:1?thread=2", "/chats/1?thread=2", "axe://thread/2"])
    expect(chatLink(href, auth.server)).toBe(2);
  expect(chatLink("https://other.example/chats/1", auth.server)).toBeUndefined();
});

it("keeps both panes usable when restoring the split at another width", () => {
  expect(threadSplit(800, 0.5).left).toBe(400);
  expect(threadSplit(800, 0.6).left).toBe(480);
  expect(threadSplit(680, 0.6).left).toBe(360);
  expect(threadSplit(680, 0.4).left).toBe(320);
  expect(threadSplit(640, 0.9).left).toBe(320);
  expect(threadSplit(800, NaN).left).toBe(400);
});

it("routes todo replies to the exact thread, or quotes context without a reply id", async () => {
  const action = vi.fn().mockResolvedValue({ ok: true, value: root });
  const hub = { action } as unknown as AxeDataHub;
  const target = { kind: "todo" as const, key: "b3", bot: "cedar", chatId: 2, context: "Trail\nmeeting" };
  const draft = { ...blank, text: "Yes" };
  await submit(hub, { ...target, message: 8 }, draft, "first");
  expect(action).toHaveBeenCalledWith(
    expect.objectContaining({ type: "sendMessage", chatId: 2, replyTo: 8, text: "Yes" }),
  );
  await submit(hub, target, draft, "next");
  expect(action).toHaveBeenLastCalledWith(
    expect.objectContaining({ chatId: 2, replyTo: undefined, text: "> Trail meeting\n\nYes" }),
  );
  expect(draftId(target)).not.toBe(draftId({ ...target, key: "b4" }));
});

it("projects the device rail preference without replacing it on rotation or opening another pane", () => {
  const saved = 419.8;
  expect(railSplit(1376, 1376, "threads", saved)).toEqual({ min: 220, x: 420, max: 420 });
  expect(railSplit(1032, 1032, "threads", saved).x).toBe(392);
  expect(railSplit(1032, 1020, "canvas", saved).x).toBe(340);
  expect(railSplit(1032, 1032, "none", saved).x).toBe(420);
  expect(railSplit(1376, 1376, "threads", saved).x).toBe(420);
  expect(railSplit(1000, 500, "none", saved).x).toBe(180);
  expect(railSplit(1000, 1000, "none", 10).x).toBe(220);
  for (const reset of [0, -1, undefined, NaN, Infinity, "300"]) {
    expect(railSplit(1000, 1000, "threads", reset).x).toBe(248);
  }
});
