import { expect, it } from "vitest";
import type { Chat, ChatMessage, TaskSummary, Ask } from "@axe-os/api-types";
import { availability, badge, todos, group, version, type Decision } from "./todos";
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
it("does not assume a shared task number identifies the original question", () => {
  const rows = list([{ ...line, task: 8, ref: "task:8" }], [card], [task]);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    title: "Trail",
    chat: 1,
    question: "Can we leave?",
    details: "Which path?",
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
it("excludes closed cards and moves pressed cards out of the waiting count", () => {
  for (const key of ["closed", "superseded", "deleted", "answered"]) {
    expect(list([], [{ ...card, flags: { ...(card.flags as object), [key]: true } }])).toEqual([]);
  }
  const rows = list(
    [],
    [card, { ...card, sender: "owner", id: 10, flags: { press: { message: 9, data: "go", label: "Beach" } } }],
  );
  expect(group(rows, {}).count).toBe(0);
  expect(rows[0].answer).toBe("Beach");
});
it("checks prose membership and honors portal threads, exact messages without inferring destinations from shared docs", () => {
  const target = (text: string) => list([{ ...line, text }])[0].chat;
  expect(target("chat 2")).toBe(1);
  expect(target("chat 999")).toBe(1);
  expect(target("chat 3")).toBe(3);
  expect(target(server + "/chats/1?thread=3")).toBe(3);
  expect(target("https://other.test/chats/2")).toBe(1);
  expect(list([{ ...line, text: "chat 3 msg #9" }], [card])).toHaveLength(1);
  expect(list([{ ...line, ref: "doc:map" }], [{ ...card, refs: ["doc:map"], flags: {} }])[0].chat).toBe(1);
});
it("keeps Telegram card IDs separate and preserves separate lines with repeated references to the same card", () => {
  const board = { ...line, ref: "card:9" };
  expect(list([board, { ...board, id: 8 }], [card])).toHaveLength(3);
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

it("keeps an answer across reloads until a line changes, is removed or asked again", () => {
  const rows = list([line, { ...line, id: 8 }]);
  const saved = JSON.parse(JSON.stringify({ b7: { version: version(rows[0]), text: "Meet at noon" } }));
  expect(group(rows, saved)).toMatchObject({
    count: 1,
    rows: [{ key: "b8" }],
    all: [{ key: "b7", answer: "Meet at noon" }, { key: "b8" }],
  });
  expect(group(list([{ ...line, text: "Tomorrow?" }]), saved).count).toBe(1);
  expect(group(list([{ ...line, since: 123 }]), saved).count).toBe(1);
  expect(group([], saved).rows).toEqual([]);
});
it("never resolves a Telegram card through a matching chat number or task", () => {
  const rows = list([{ ...line, ref: "card:9", text: "chat 3 msg #9", task: 8 }], [card]);
  expect(rows).toHaveLength(2);
  expect(rows[0].telegram).toBe(9);
  expect(rows[0].message).toBeUndefined();
});

const linked = { ...line, ref: "chat:3?message=9" };
const reply = {
  ...card,
  id: 11,
  sender: "owner",
  flags: {},
  text: "Beach",
  reply_to: 9,
  at: new Date(200000).toISOString(),
};
it("only counts an explicit owner reply or press on the verified original", () => {
  for (const m of [
    reply,
    { ...reply, reply_to: null, flags: { press: { message: 9, label: "Beach", data: "go" } } },
  ]) {
    expect(group(list([linked], [card, m]), {})).toMatchObject({ rows: [], count: 0 });
  }
  for (const m of [
    { ...reply, sender: "bot:cedar" },
    { ...reply, reply_to: null },
    { ...reply, chat_id: 1 },
  ])
    expect(group(list([linked], [card, m]), {}).count).toBe(1);
});
it("keeps installed receipts and ignores link changes until a newer question", () => {
  const legacy = JSON.stringify([
    "cedar",
    JSON.stringify([120, line.text, null]),
    line.text,
    null,
    null,
    "Decision",
  ]);
  const saved = { b7: { version: legacy, text: "Beach" } };
  expect(group(list([linked], [card]), saved).rows).toEqual([]);
  const receipt = { b7: { ...saved.b7, at: reply.at } };
  expect(group(list([{ ...linked, ref: linked.ref + "&q=2" }], [card]), receipt).count).toBe(0);
  expect(group(list([linked], [{ ...card, at: new Date(210000).toISOString() }]), receipt).count).toBe(1);
  expect(group(list([{ ...linked, text: "Tomorrow?" }], [card, reply]), receipt).count).toBe(1);
});
it("leaves shared chat questions for individual answers, even after one is ticked", () => {
  const second = { ...linked, id: 8, ref: linked.ref + "&q=2", text: "When?" };
  const rows = list([linked, second], [card, reply]);
  expect(rows.map((r) => r.message)).toEqual([9, 9]);
  expect(group(rows, {}).count).toBe(2);
  const b7 = { version: version(rows[0]), text: "Beach" };
  expect(group(rows, { b7 }).rows.map((r) => r.key)).toEqual(["b8"]);
  expect(group(rows, { b7, b8: { version: version(rows[1]), text: "Noon" } }).rows).toEqual([]);
  expect(group(todos([second], [], [], [card, reply], chats, server, [], { b8: "3:message:9" }), {}).count).toBe(
    1,
  );
});
it("checks outgoing Telegram answers and closures without merging shared inline references", () => {
  for (const flags of [{ answered: { label: "Beach" } }, { closed: "done" }]) {
    const tg = { id: 9, bot: "cedar", direction: "out", text: "Trail?", at: card.at, flags };
    const first = { ...line, ref: "card:9" };
    const second = { ...line, id: 8, text: "When? (card:9)" };
    const project = (lines: Decision[], message = tg) =>
      group(todos(lines, [], [], [], chats, server, [message]), {});
    expect(project([first])).toMatchObject({ rows: [], count: 0 });
    expect(project([second]).count).toBe(0);
    expect(project([first, second]).count).toBe(2);
    expect(project([first], { ...tg, direction: "in" }).count).toBe(1);
  }
});
