import { metrics as k } from "./tokens";
import { Attachment } from "./canvas/FilePane";
import { memo, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { marked, type Token } from "marked";
import { setStringAsync } from "expo-clipboard";
import { Icon, Label, styles as s, useColors } from "./ui";

export const Markdown = memo(function Markdown({
  text,
  follow,
  heading,
}: {
  text: string;
  heading?: (name: string, y: number) => void;
  follow: import("./canvas/links").Follow;
}) {
  const c = useColors();
  function inline(tokens: Token[]): ReactNode {
    return tokens.map((t, i) => {
      const children = "tokens" in t && t.tokens ? inline(t.tokens ?? []) : "text" in t ? t.text : t.raw;
      switch (t.type) {
        case "text":
          if (typeof children === "string" && children.includes("widget:"))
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
  function blocks(tokens: Token[]): ReactNode {
    return tokens.map((t, i) => {
      switch (t.type) {
        case "space":
          return null;
        case "code":
          return (
            <View key={i} style={{ backgroundColor: c.code, borderRadius: k.radiusSm, paddingLeft: 10 }}>
              <View style={s.row}>
                <Label style={[s.small, s.flex]}>{t.lang || "Code"}</Label>
                <Icon name="doc.on.doc" label="Copy code" onPress={() => setStringAsync(t.text)} />
              </View>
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
            <View key={i} style={{ paddingLeft: 10, borderLeftWidth: 2, borderColor: c.sub }}>
              {blocks(t.tokens ?? [])}
            </View>
          );
        case "list":
          return (
            <View key={i} style={{ gap: 4 }}>
              {t.items.map((item: { tokens: Token[] }, index: number) => (
                <View key={index} style={{ flexDirection: "row" }}>
                  <Label>{t.ordered ? String(Number(t.start) + index) + ". " : "• "}</Label>
                  <View style={s.flex}>{blocks(item.tokens)}</View>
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
            <Label key={i} style={{ alignSelf: "flex-start", fontSize: k.textBody, lineHeight: k.lhBody }}>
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
            <Label key={i} style={{ alignSelf: "flex-start", fontSize: k.textBody, lineHeight: k.lhBody }}>
              {"tokens" in t && t.tokens ? inline(t.tokens ?? []) : "text" in t ? t.text : t.raw}
            </Label>
          );
      }
    });
  }
  try {
    return <View style={{ gap: 8 }}>{blocks(marked.lexer(text))}</View>;
  } catch {
    return <Label>{text}</Label>;
  }
});
