import { metrics as k } from "./tokens";
import { Attachment } from "./canvas/FilePane";
import { telegramHtml } from "./telegramHtml";
import { memo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { refWords } from "../../desktop/src/shared/refs";
import { chipText, type References } from "./references";
import { marked, type Token } from "marked";
import { setStringAsync } from "expo-clipboard";
import { Label, styles as s, useColors } from "./ui";

function Spoiler({ children }: { children: ReactNode }) {
  const [visible, reveal] = useState(false);
  const c = useColors();
  return visible ? (
    <Text>{children}</Text>
  ) : (
    <Text
      accessibilityRole="button"
      accessibilityLabel="Reveal spoiler"
      onPress={() => reveal(true)}
      style={{ backgroundColor: c.sub, color: c.sub }}
    >
      ██████
    </Text>
  );
}

export const Markdown = memo(function Markdown({
  text,
  telegram,
  follow,
  heading,
  views,
}: {
  text: string;
  telegram?: boolean;
  views?: References;
  heading?: (name: string, y: number) => void;
  follow: import("./canvas/links").Follow;
}) {
  const c = useColors();
  const known = new Set(views?.keys());
  function inline(tokens: Token[], inLink = false): ReactNode {
    return tokens.map((t, i) => {
      const children =
        "tokens" in t && t.tokens
          ? inline(t.tokens ?? [], inLink || t.type === "link" || t.type === "image")
          : "text" in t
            ? t.text
            : t.raw;
      switch (t.type) {
        case "text":
          if (!telegram && !inLink && typeof children === "string" && children.includes(":")) {
            const hits = refWords(children, known);
            const parts: ReactNode[] = [];
            let start = 0;
            for (const { ref, start: at, end } of hits) {
              const v = views!.get(ref)!;
              const missing = v.status === "missing";
              parts.push(
                children.slice(start, at),
                <Text
                  key={at}
                  accessibilityRole={missing ? "text" : "link"}
                  onPress={missing ? undefined : () => follow(ref)}
                  onLongPress={missing ? undefined : () => follow(ref, true)}
                  style={{ color: missing ? c.sub : c.info, backgroundColor: c.tint, fontWeight: "500" }}
                >
                  {" "}
                  {chipText(v)}{" "}
                </Text>,
              );
              start = end;
            }
            if (hits.length)
              return (
                <Text key={i}>
                  {parts}
                  {children.slice(start)}
                </Text>
              );
          }
          if (!telegram && !inLink && typeof children === "string" && children.includes("widget:"))
            return (
              <Text key={i}>
                {children.split(/(\bwidget:[a-z0-9][a-z0-9._-]{0,63}\b)/g).map((part, index) =>
                  index % 2 ? (
                    <Text
                      key={index}
                      accessibilityRole="link"
                      accessibilityLabel={part}
                      onPress={() => follow(part)}
                      onLongPress={() => follow(part, true)}
                      style={{ color: c.accent, backgroundColor: c.tint }}
                    >
                      {" "}
                      {part}{" "}
                    </Text>
                  ) : (
                    part
                  ),
                )}
              </Text>
            );
          return <Text key={i}>{children}</Text>;
        case "strong":
          return (
            <Text key={i} style={{ fontWeight: "600" }}>
              {children}
            </Text>
          );
        case "em":
          return (
            <Text key={i} style={{ fontStyle: "italic" }}>
              {children}
            </Text>
          );
        case "underline":
          return (
            <Text key={i} style={{ textDecorationLine: "underline" }}>
              {children}
            </Text>
          );
        case "spoiler":
          return <Spoiler key={i}>{children}</Spoiler>;
        case "del":
          return (
            <Text key={i} style={{ textDecorationLine: "line-through" }}>
              {children}
            </Text>
          );
        case "codespan":
          return (
            <Text key={i} style={{ fontFamily: "Menlo", fontSize: k.codeFontSize, backgroundColor: c.own }}>
              {t.text}
            </Text>
          );
        case "link":
        case "image":
          return (
            <Text
              key={i}
              accessibilityRole="link"
              style={{ color: c.accent, textDecorationLine: "underline" }}
              onLongPress={() => follow(t.href, true)}
              onPress={() => follow(t.href)}
            >
              {children || t.href}
            </Text>
          );
        case "br":
          return "\n";
        default:
          return <Text key={i}>{children}</Text>;
      }
    });
  }
  function blocks(tokens: Token[], color: string = c.ink): ReactNode {
    return tokens.map((t, i) => {
      switch (t.type) {
        case "space":
          return null;
        case "table": {
          const columns = t.header.length;
          return (
            <ScrollView key={i} horizontal style={{ flexGrow: 0 }}>
              <View style={{ flexGrow: 1, minWidth: columns * 80 }}>
                {[t.header, ...t.rows].map((row: { tokens: Token[] }[], r: number) => (
                  <View
                    key={r}
                    style={[
                      s.row,
                      { alignItems: "flex-start" },
                      r === 0
                        ? { backgroundColor: c.tile, borderRadius: k.radiusSm }
                        : r < t.rows.length && { borderBottomWidth: 1, borderColor: c.line },
                    ]}
                  >
                    {row.map((cell, j) => (
                      <Label
                        key={j}
                        accessibilityRole={r === 0 ? "header" : undefined}
                        style={{
                          flex: 1,
                          padding: k.space1,
                          color: c.secondary,
                          fontSize: r === 0 ? k.textCaption : k.textLabel,
                          fontWeight: r === 0 ? "500" : "400",
                          textAlign: t.align[j] ?? "left",
                        }}
                      >
                        {inline(cell.tokens)}
                      </Label>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>
          );
        }
        case "code":
          return (
            <View key={i} style={{ backgroundColor: c.code, borderRadius: k.radiusSm, paddingLeft: 10 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Copy code"
                onPress={() => setStringAsync(t.text)}
                style={{
                  alignSelf: "flex-end",
                  minWidth: k.touch,
                  minHeight: k.touch,
                  justifyContent: "center",
                }}
              >
                <Label
                  style={{
                    fontSize: k.textLabel,
                    color: c.secondary,
                    backgroundColor: c.own,
                    borderRadius: k.radiusSm,
                    overflow: "hidden",
                    paddingHorizontal: k.space2,
                    paddingVertical: 6,
                  }}
                >
                  Copy
                </Label>
              </Pressable>
              {/* ScrollView defaults to flexGrow: 1, which inflates vertically measured Markdown rows. */}
              <ScrollView
                horizontal
                style={{ flexGrow: 0 }}
                contentContainerStyle={{ paddingBottom: 12, paddingRight: 12 }}
              >
                <Label selectable style={{ fontFamily: "Menlo", fontSize: k.codeFontSize }}>
                  {t.text}
                </Label>
              </ScrollView>
            </View>
          );
        case "blockquote":
          return (
            <View key={i} style={{ paddingLeft: k.space2, borderLeftWidth: 2, borderColor: c.line }}>
              {blocks(t.tokens ?? [], c.secondary)}
            </View>
          );
        case "list":
          return (
            <View key={i} style={{ gap: 4 }}>
              {t.items.map((item: { tokens: Token[] }, index: number) => (
                <View key={index} style={{ flexDirection: "row" }}>
                  <Label>{t.ordered ? String(Number(t.start) + index) + ". " : "• "}</Label>
                  {/* A zero flex basis hides the text width from shrink-wrapped bubbles.
                      Measure the content first, then wrap it beside the marker. */}
                  <View style={{ flexShrink: 1 }}>{blocks(item.tokens)}</View>
                </View>
              ))}
            </View>
          );
        case "paragraph":
          if (t.tokens?.some((token: Token) => token.type === "image"))
            return (
              <View key={i}>
                {t.tokens.map((token: Token, n: number) =>
                  token.type === "image" ? (
                    <Attachment key={n} name={token.text || "Image"} href={token.href} follow={follow} />
                  ) : (
                    <Label key={n}>{inline([token])}</Label>
                  ),
                )}
              </View>
            );
          return (
            <Label
              key={i}
              style={{ color, alignSelf: "flex-start", fontSize: k.textBody, lineHeight: k.lhBody }}
            >
              {inline(t.tokens ?? [])}
            </Label>
          );
        case "heading":
          return (
            <Label
              key={i}
              onLayout={(e) => heading?.(t.text, e.nativeEvent.layout.y)}
              style={{ fontSize: t.depth < 3 ? k.textH2 : k.textH3, fontWeight: "600" }}
            >
              {inline(t.tokens ?? [])}
            </Label>
          );
        case "hr":
          return <View key={i} style={{ height: 1, backgroundColor: c.line }} />;
        default:
          return (
            <Label
              key={i}
              style={{ color, alignSelf: "flex-start", fontSize: k.textBody, lineHeight: k.lhBody }}
            >
              {"tokens" in t && t.tokens ? inline(t.tokens ?? []) : "text" in t ? t.text : t.raw}
            </Label>
          );
      }
    });
  }
  try {
    return (
      <View style={{ gap: 8 }}>{blocks(telegram ? telegramHtml(text).tokens : marked.lexer(text))}</View>
    );
  } catch {
    return <Label>{text}</Label>;
  }
});
