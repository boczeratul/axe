import { botsFrom } from "@axe-os/api-types";
import { expect, it, vi } from "vitest";
import { telegramAsk, openTelegram } from "./telegram";
import { group, todos } from "./todos";

function item(ref: string | null) {
  const text = '午餐 "A & B" #2\n第二行' + (ref ? "" : " card:91");
  return todos(
    [{ id: 7, bot: "birch", since: 1, text, ref, task: null }],
    [],
    [],
    [],
    [],
    "https://example.test",
  )[0];
}

it.each(["card:91", null])("quotes the board line for ref %s and keeps it waiting", async (ref) => {
  const row = item(ref);
  const [bot] = botsFrom([{ name: "birch", telegram: { username: "Trail_Bot" } }]);
  const ask = telegramAsk(row, bot.telegram?.username)!;
  expect(ask.draft).toContain("看板項目 #7（Telegram 訊息 #91）");
  expect(ask.draft).toContain("--reply-to 91");
  expect(ask.draft.endsWith(row.question)).toBe(true);
  expect(ask.app).toBe("tg://resolve?domain=Trail_Bot&text=" + encodeURIComponent(ask.draft));
  expect(ask.web).toBe("https://t.me/Trail_Bot?text=" + encodeURIComponent(ask.draft));
  const openURL = vi.fn(async () => true);
  await openTelegram(ask, { canOpenURL: async () => true, openURL });
  expect(openURL.mock.calls).toEqual([[ask.app]]);
  expect(group([row], {}).count).toBe(1);
});

it("falls back to HTTPS when Telegram is missing or fails to launch", async () => {
  const ask = telegramAsk(item(null), "@Trail_Bot")!;
  for (const installed of [false, true]) {
    const openURL = vi.fn(async (url: string) => {
      if (url.startsWith("tg:")) throw new Error();
    });
    await openTelegram(ask, { canOpenURL: async () => installed, openURL });
    expect(openURL.mock.calls).toEqual(installed ? [[ask.app], [ask.web]] : [[ask.web]]);
  }
});

it("requires both a Telegram item and a valid username", () => {
  const row = item(null);
  for (const username of [undefined, "", "   ", "user?text=other", "a/b"]) {
    expect(telegramAsk(row, username)).toBeUndefined();
  }
  expect(telegramAsk({ ...row, telegram: undefined }, "Trail_Bot")).toBeUndefined();
});

it("uses plain Telegram titles and drafts without changing chat or ordinary board text", () => {
  const text = "<b>Route</b> &amp;\n<code>&lt;map&gt;</code>";
  const line = { id: 7, bot: "birch", since: 1, text, task: null };
  const [card, ordinary] = todos(
    [{ ...line, ref: "card:91" }, { ...line, id: 8, ref: null }],
    [], [], [], [], "https://example.test",
  );
  expect(card.question).toBe("Route & <map>");
  expect(telegramAsk(card, "Trail_Bot")?.draft.endsWith("Route & <map>")).toBe(true);
  expect(ordinary.question).toBe(text);
});
