import { describe, expect, it } from "vitest";
import { telegramHtml } from "./telegramHtml";

describe("Telegram cards", () => {
  it.each([
    ["b", "strong"],
    ["strong", "strong"],
    ["i", "em"],
    ["em", "em"],
    ["u", "underline"],
    ["ins", "underline"],
    ["s", "del"],
    ["strike", "del"],
    ["del", "del"],
    ["tg-spoiler", "spoiler"],
    ["code", "codespan"],
  ])("renders %s", (tag, type) => {
    const card = telegramHtml(`<${tag}>hello</${tag}>`);
    expect(card.plain).toBe("hello");
    expect(card.tokens).toMatchObject([{ tokens: [{ type }] }]);
  });

  it("nests inline styles and decodes the link destination once", () => {
    const card = telegramHtml(
      '<blockquote><b><i><a href="https://example.org/?a=1&amp;b=2">map</a></i></b></blockquote>',
    );
    const link = { type: "link", href: "https://example.org/?a=1&b=2", tokens: [{ text: "map" }] };
    const bold = { type: "strong", tokens: [{ type: "em", tokens: [link] }] };
    expect(card.tokens).toMatchObject([{ type: "blockquote", tokens: [{ tokens: [bold] }] }]);
    expect(card.plain).toBe("map");
  });

  it("preserves exact preformatted copy text with or without a language", () => {
    const body = "  echo &quot;&lt;repo&gt;&quot;\n\tcmd &amp;&amp; next\n";
    const text = '  echo "<repo>"\n\tcmd && next\n';
    for (const inner of [body, `<code class="language-sh">${body}</code>`]) {
      expect(telegramHtml(`<pre>${inner}</pre>`).tokens).toMatchObject([{ type: "code", text }]);
    }
  });

  it.each([
    ["a < b <repo> **plain** </repo>", "a < b <repo> **plain** </repo>"],
    [
      "&lt;b&gt; &amp;lt; &#65; &#x1F600; &#99999999; &#xD800; &other;",
      "<b> &lt; A 😀 &#99999999; &#xD800; &other;",
    ],
    ["<b>open <i>tail</i> <pre", "open tail <pre"],
    ["<pre>one\ntwo", "one\ntwo"],
    ['<a href="cut', '<a href="cut'],
  ])("retains literal content in %s", (input, plain) => {
    expect(telegramHtml(input).plain).toBe(plain);
  });
});
