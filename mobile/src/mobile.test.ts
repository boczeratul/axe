import { afterEach, describe, expect, it, vi } from "vitest";
import type { Chat, ChatMessage } from "@axe-os/api-types";
import { AxeDataHub } from "@axe-os/data-hub";
import { pairingLink } from "../../desktop/src/shared/profiles";
import { Live } from "./live";
import { transport } from "./transport";
import { blank, chatLink, draftId, layout, panes, submit, type Target } from "./model";

const auth = { server: "https://axe.example.com", key: "fixture" };
const parent = { id: 1, title: "Trail", kind: "direct", members: [], unread: 0 } as unknown as Chat;
const thread = { ...parent, id: 2, kind: "thread", parent_chat_id: 1, root_message_id: 4 };
const root = { chat_id: 1, id: 4, text: "Route", sender: "owner", at: "2026-01-01", kind: "text" } as ChatMessage;
const target: Target = { kind: "reply", parent, root };
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("HTTP", () => {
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
class Socket {
  static OPEN = 1;
  static instances: Socket[] = [];
  readyState = 1;
  ping = vi.fn();
  close = vi.fn();
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number }) => void;
  constructor(public url: string) {
    Socket.instances.push(this);
  }
  frame(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
}
it("decodes only valid events, pings, resumes after 4000 and foreground, stops on 4004", () => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  const hub = new AxeDataHub({ transport: transport(auth) });
  const event = vi.spyOn(hub, "applyEvent");
  const status = vi.fn();
  const live = new Live(auth, hub, status);
  live.start();
  const [ws] = Socket.instances;
  expect(ws.url).toBe("wss://axe.example.com/api/chat/ws");
  ws.frame({ type: "hello", principal: "owner", protocol: 2, last: 2 });
  ws.frame({ type: "ready", last: 2 });
  ws.frame({ type: "message", chat_id: 1, message: root });
  ws.frame({ type: "message", chat_id: 2, message: { ...root, id: 80 } });
  expect(event).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(15000);
  expect(ws.ping).toHaveBeenCalledOnce();
  ws.onclose?.({ code: 4000 });
  vi.advanceTimersByTime(1);
  const second = Socket.instances[1];
  expect(second.url).toContain("?after=4");
  second.frame({ type: "hello", principal: "owner", protocol: 2, last: 88 });
  live.pause();
  live.start();
  expect(Socket.instances[2].url).toContain("?after=4");
  Socket.instances[2].onclose?.({ code: 4004 });
  vi.advanceTimersByTime(90000);
  live.start();
  expect(status).toHaveBeenLastCalledWith("Revoked");
  expect(Socket.instances).toHaveLength(3);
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
