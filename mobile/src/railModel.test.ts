import { expect, it } from "vitest";
import type { Chat, BotSummary } from "@axe-os/api-types";
import { sections, botInitials, subtitle, threadsButton, title } from "./railModel";

function chat(id: number, principals = ["owner", "bot:cedar"], patch: Partial<Chat> = {}): Chat {
  return {
    id,
    kind: "direct",
    members: principals.map((principal) => ({ principal })),
    title: "Trail",
    updated_at: "2026-01-01",
    unread: 0,
    ...patch,
  } as Chat;
}
const pair = ["bot:maple", "bot:pine"];
it.each([
  [0, undefined],
  [1, "1"],
  [12, "12"],
  [99, "99"],
  [100, "99+"],
] as const)("shows only the thread unread count (%i) and speaks the full number", (unread, badge) => {
  const patch = { unread: 7, thread_summary: { total: 1, unread, working: 0 } };
  expect(threadsButton(chat(1, undefined, patch))).toEqual({
    label: unread ? `Threads, ${unread} unread` : "Threads",
    badge,
  });
  expect(threadsButton(chat(2, pair, patch))).toEqual({ label: "Threads" });
});

it("ranks unread including thread rollups, fresh bots, then counted bot pairs by recency and id", () => {
  const { rows, count } = sections(
    [
      chat(9),
      chat(2, pair, { unread: 8 }),
      chat(3, pair),
      chat(1, undefined, { unread: 1 }),
      chat(4, undefined, { thread_summary: { total: 1, unread: 2, working: 0 } }),
      chat(5, pair, { updated_at: "2026-01-02" }),
      chat(8, undefined, { updated_at: "2026-01-03" }),
    ],
    [{ name: "cedar" }, { name: "oak" }] as BotSummary[],
  );
  expect(count).toBe(5);
  expect(rows.map((r) => (r.kind === "chat" ? r.chat.id : r.kind === "bot" ? r.bot.name : r))).toEqual([
    4,
    1,
    8,
    9,
    "oak",
    { kind: "header", count: 3 },
    5,
    3,
    2,
  ]);
});
it("omits empty headers, archived chats, threads and non-pairs", () => {
  expect(
    sections(
      [chat(1, ["bot:pine"]), chat(2, pair, { kind: "thread" }), chat(3, pair, { archived_at: "yesterday" })],
      [],
    ),
  ).toEqual({ rows: [], count: 0 });
  expect(sections([chat(1, pair), chat(2)], [], "cedar").rows.map((r) => r.kind)).toEqual(["chat"]);
});
it("keeps a just-read thread's parent ranked until navigation", () => {
  const chats = [chat(1), chat(2)];
  expect(sections(chats, [], "", false, 1).rows[0]).toMatchObject({ chat: { id: 1 } });
  expect(sections(chats, []).rows[0]).toMatchObject({ chat: { id: 2 } });
  expect(subtitle(chat(1, undefined, { status: "working" }), 2)).toBe("Working… · 2 threads");
  expect(botInitials("bot:🌲-trail")).toBe("🌲T");
});

it("cleans auto-derived Markdown titles and falls back to the thread id", () => {
  expect(title(chat(10, pair, { kind: "thread", title: "> ## **Bridge** [survey](doc:map)" }))).toBe(
    "Bridge survey",
  );
  expect(title(chat(10, pair, { kind: "thread", title: "" }))).toBe("Thread #10");
});
