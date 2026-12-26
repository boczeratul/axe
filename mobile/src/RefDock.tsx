import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { SymbolView, type SFSymbol } from "expo-symbols";
import type { RefView } from "../../packages/ui/src/components/ref-view";
import type { Follow } from "./canvas/links";
import { chipText, stateText } from "./references";
import { Hint, Label, styles as s, useColors } from "./ui";
import { metrics as k } from "./tokens";

const symbols: Record<string, SFSymbol> = {
  task: "checkmark.circle",
  chat: "bubble.left",
  bot: "person",
  doc: "doc.text",
  blob: "paperclip",
  widget: "square.grid.2x2",
  goal: "target",
  routine: "clock",
  service: "gearshape",
  tunnel: "network",
};

function Reference({ view: v, follow, chip }: { view: RefView; follow: Follow; chip: boolean }) {
  const c = useColors();
  const missing = v.status === "missing";
  const tone = v.tone;
  const color = !tone || tone === "muted" ? c.sub : tone === "success" ? c.live : c[tone];
  const state = stateText(v);
  const meta = missing
    ? v.description
    : [v.kind !== "task" && v.description, ...v.meta].filter(Boolean).join(" · ") || v.ref;
  return (
    <Pressable
      testID={v.ref}
      accessibilityRole={missing ? "text" : "link"}
      accessibilityState={{ disabled: missing }}
      accessibilityLabel={[v.title, state, meta].filter(Boolean).join(", ")}
      disabled={missing}
      onPress={() => follow(v.ref)}
      onLongPress={() => follow(v.ref, true)}
      style={({ pressed }) => [
        s.row,
        {
          minHeight: k.touch,
          minWidth: k.touch,
          maxWidth: "100%",
          gap: 6,
          borderRadius: chip ? k.radiusLg : k.radiusSm,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: c.line,
          borderStyle: missing ? "dashed" : "solid",
          backgroundColor: pressed ? c.selected : c.tile,
          paddingHorizontal: 10,
          paddingVertical: 8,
        },
      ]}
    >
      {tone && !missing ? (
        <View
          style={{ width: k.statusDot, height: k.statusDot, borderRadius: k.statusDot, backgroundColor: color }}
        />
      ) : (
        <SymbolView
          name={missing ? "questionmark.circle" : (symbols[v.kind] ?? "link")}
          size={k.inlineIcon}
          tintColor={c.sub}
        />
      )}
      {chip ? (
        <Label numberOfLines={1} style={{ flexShrink: 1, fontSize: k.textLabel, color: missing ? c.sub : c.ink }}>
          {chipText(v)}
        </Label>
      ) : (
        <View style={[s.flex, { gap: 3 }]}>
          <View style={[s.row, { gap: 5 }]}>
            <Label
              numberOfLines={1}
              style={[s.flex, { fontSize: k.textLabel, fontWeight: "600", color: missing ? c.sub : c.ink }]}
            >
              {v.title}
            </Label>
            {!!state && (
              <Hint numberOfLines={1} style={{ color, maxWidth: "48%", fontWeight: "500" }}>
                {state}
              </Hint>
            )}
          </View>
          <Hint numberOfLines={1}>{meta}</Hint>
        </View>
      )}
    </Pressable>
  );
}

export function RefDock({ views, follow }: { views: RefView[]; follow: Follow }) {
  const [all, setAll] = useState(false);
  const c = useColors();
  const chips = views.length > 2;
  const toggle = views.length > 5;
  if (!views.length) return null;
  return (
    <View style={{ gap: 5, ...(chips ? { flexDirection: "row", flexWrap: "wrap" } : {}) }}>
      {views.slice(0, toggle && !all ? 4 : views.length).map((v) => (
        <Reference key={v.ref} view={v} follow={follow} chip={chips} />
      ))}
      {toggle && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: all }}
          style={s.pill}
          onPress={() => setAll(!all)}
        >
          <Label style={{ color: c.info, fontSize: k.textControl }}>
            {all ? "Show less" : `+${views.length - 4} more`}
          </Label>
        </Pressable>
      )}
    </View>
  );
}
