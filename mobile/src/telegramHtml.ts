import type { Token, Tokens } from "marked";

const entities: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"' };
function decode(text: string) {
  return text.replace(/&(lt|gt|amp|quot|#\d+|#[xX][\da-fA-F]+);/g, (raw, name: string) => {
    if (name[0] !== "#") return entities[name];
    const n = Number(name.slice(1).replace(/^x/i, "0x"));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : raw;
  });
}

const tags = new Map(
  Object.entries({
    b: "strong",
    strong: "strong",
    i: "em",
    em: "em",
    u: "underline",
    ins: "underline",
    s: "del",
    strike: "del",
    del: "del",
    code: "codespan",
    pre: "code",
    a: "link",
    blockquote: "blockquote",
    "tg-spoiler": "spoiler",
  }),
);

// Share the native renderer's token vocabulary without interpreting Markdown
// syntax in Telegram text. Only block containers need paragraph grouping.
function blocks(children: Token[]): Token[] {
  const result: Token[] = [];
  let line: Token[] = [];
  function flush() {
    if (line.length) result.push({ type: "paragraph", raw: "", tokens: line, text: "" });
    line = [];
  }
  for (const child of children) {
    if (child.type === "code" || child.type === "blockquote") {
      flush();
      result.push(child);
    } else line.push(child);
  }
  flush();
  return result;
}

export function telegramHtml(input: string) {
  const root: Token[] = [];
  const stack: { tag: string; node: Tokens.Generic; start: number }[] = [];
  let plain = "";
  let offset = 0;
  function append(node: Token) {
    (stack.at(-1)?.node.tokens ?? root).push(node);
  }
  function literal(raw: string) {
    if (!raw) return;
    const text = decode(raw);
    plain += text;
    append({ type: "text", raw, text });
  }
  function close() {
    const { node, start } = stack.pop()!;
    if (node.type === "code" || node.type === "codespan") {
      node.text = plain.slice(start);
      delete node.tokens;
    } else if (node.type === "blockquote") node.tokens = blocks(node.tokens!);
  }

  // History carries no parse mode. Never consume arbitrary angle brackets,
  // and bound nesting even for damaged or adversarial cards.
  const pattern = /<(\/?)([a-z-]+)(\s[^<>]*)?>/gi;
  for (const match of input.matchAll(pattern)) {
    const [raw, end, name, attrs = ""] = match;
    const tag = name.toLowerCase();
    const type = tags.get(tag);
    if (!type) continue;
    const parent = stack.at(-1);
    const href = attrs.match(/^\s*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))\s*$/i);
    if (end) {
      if (parent?.tag !== tag || attrs.trim()) continue;
    } else {
      if (stack.length >= 32) continue;
      if (
        tag === "a"
          ? !href
          : attrs.trim() &&
            !(tag === "blockquote" && /^expandable$/i.test(attrs.trim())) &&
            !(tag === "code" && /^class\s*=\s*["']language-[^"']+["']$/i.test(attrs.trim()))
      )
        continue;
    }
    literal(input.slice(offset, match.index));
    offset = match.index + raw.length;
    if (end) close();
    else {
      const node: Tokens.Generic = { type, raw, tokens: [] };
      if (href) node.href = decode(href[1] ?? href[2] ?? href[3]);
      append(node);
      stack.push({ tag, node, start: plain.length });
    }
  }
  literal(input.slice(offset));
  while (stack.length) close();
  return { tokens: blocks(root), plain };
}
