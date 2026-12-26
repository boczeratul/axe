import { expect, it } from "vitest";
import type { Chat, ChatMessage, TaskSummary, Ask } from "@axe-os/api-types";
import { availability, badge, todos, type Decision } from "./todos";
const server = "https://example.test";
const chat = (id: number, bot: string, kind = "direct") =>
  ({ id, kind, members: [{ principal: "owner" }, { principal: "bot:" + bot }] }) as Chat;
const chats = [chat(1, "cedar"), chat(2, "birch"), chat(3, "cedar", "thread")];
const line: Decision = { id: 7, bot: "cedar", ref: null, task: null, text: "Which path?", since: 120 };
const card = {
  sender: "bot:cedar",
  id: 9,
  chat_id: 3,
  text: "Choose a trail",
  refs: ["task:8"],
  flags: { buttons: [["Beach", "go"]] },
  at: new Date(180000).toISOString(),
} as ChatMessage;
const task = { id: 8, title: "Trail", owner: "bot:cedar", state: "escalated", updated_at: card.at } as TaskSummary;
const ask = { kind: "escalation", task: 8, question: "Can we leave?", at: card.at } as Ask;
function list(lines: Decision[], messages: ChatMessage[] = [], tasks: TaskSummary[] = []) {
  return todos(lines, tasks, [ask], messages, chats, server);
}
it("merges a board, escalation and exact thread card and keeps all context", () => {
  const rows = list([{ ...line, task: 8, ref: "task:8" }], [card], [task]);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    title: "Trail",
    chat: 3,
    message: 9,
    details: "Can we leave?\nWhich path?",
    refs: ["task:8"],
  });
});
it("keeps ambiguous cards and ignores unrated notices and non-escalations", () => {
  expect(list([], [card, { ...card, id: 10 }], [task])).toHaveLength(3);
  expect(todos([], [{ ...task, state: "pending" }], [{ ...ask, kind: "card" }], [], chats, server)).toEqual([]);
});
it("orders oldest first and caps the visible count", () => {
  expect(list([line, { ...line, id: 6, since: 60 }]).map((r) => r.key)).toEqual(["b6", "b7"]);
  expect([0, 1, 99, 100].map(badge)).toEqual(["", "1", "99", "99+"]);
});
it("ignores closed, superseded, deleted and pressed cards", () => {
  for (const key of ["closed", "superseded", "deleted", "answered"]) {
    expect(list([], [{ ...card, flags: { ...(card.flags as object), [key]: true } }])).toEqual([]);
  }
  expect(list([], [card, { ...card, id: 10, flags: { press: { message: 9, data: "go" } } }])).toEqual([]);
});
it("checks prose membership and honors portal threads, exact messages and unique related refs", () => {
  const target = (text: string) => list([{ ...line, text }])[0].chat;
  expect(target("chat 2")).toBe(1);
  expect(target("chat 999")).toBe(1);
  expect(target("chat 3")).toBe(3);
  expect(target(server + "/chats/1?thread=3")).toBe(3);
  expect(target("https://other.test/chats/2")).toBe(1);
  expect(list([{ ...line, text: "chat 3 msg #9" }], [card])).toHaveLength(1);
  expect(list([{ ...line, ref: "doc:map" }], [{ ...card, refs: ["doc:map"], flags: {} }])[0].chat).toBe(3);
});
it("keeps Telegram card IDs separate and combines repeated references to the same card", () => {
  const board = { ...line, ref: "card:9" };
  expect(list([board, { ...board, id: 8 }], [card])).toHaveLength(2);
});
it("never reports an empty result with incomplete sources", () => {
  const ok = { status: "ready" };
  expect(availability({ a: ok, b: { status: "error" } }, 0)).toEqual({
    missing: ["b"],
    empty: false,
    loading: false,
  });
  expect(availability({ a: ok, b: { status: "loading" } }, 0).empty).toBe(false);
  expect(availability({ a: ok }, 0).empty).toBe(true);
});
