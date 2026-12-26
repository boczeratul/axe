import { metrics as k } from "../tokens";
import { Pressable, ScrollView, View, type ViewProps } from "react-native";
import { Label, Hint, useColors, styles as s } from "../ui";
import type { Follow, Resource } from "./links";
import type { Selection } from "./state";
export type Viewer<K extends Resource["kind"]> = {
  focused?:boolean; paneId?:string;
  resource: Resource & { kind: K };
  view: Selection;
  change: (patch: Selection) => void;
  follow: Follow;
};
export function Action({
  title,
  onPress,
  selected = false,
  id,
}: {
  title: string;
  onPress: () => void;
  selected?: boolean;
  id?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      testID={id ?? title}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        minHeight: 44,
        justifyContent: "center",
        paddingHorizontal: k.space1,
        flexShrink: 1,
        minWidth: 44,
        alignItems: "center",
      }}
    >
      <Label style={{ fontWeight: "600", color: selected ? c.ink : c.accent, fontSize: k.textControl }}>
        {title}
      </Label>
    </Pressable>
  );
}
export function Options({
  items,
  value,
  select,
}: {
  items: string[];
  value: string;
  select: (s: string) => void;
}) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.nav }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ alignItems: "center", paddingHorizontal: 4 }}
      >
        {items.map((x) => (
          <View key={x} style={{ borderBottomWidth: 2, borderColor: x === value ? c.accent : "transparent" }}>
            <Action title={x} selected={x === value} onPress={() => select(x)} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
export function Card({ children }: ViewProps) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.bot, borderRadius: k.radiusMd, padding: k.space12px, gap: k.space1 }}>
      {children}
    </View>
  );
}
export function Notice({ text }: { text?: string | null }) {
  return (
    <View style={[s.flex, { padding: 18, justifyContent: "center", alignItems: "center" }]}>
      <Hint accessibilityLiveRegion="polite">{text || "Loading…"}</Hint>
    </View>
  );
}
export const body = { padding: k.space2, gap: k.space12px, paddingBottom: 42 };
