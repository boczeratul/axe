import { actionIcons, kindIcons } from "@axe-os/tokens";
import { router } from "expo-router";
import { ActivityIndicator, Pressable, View } from "react-native";
import { useTodos } from "./useTodos";
import { GUTTER, useTheme } from "./theme";
import { badge } from "./todos";
import { T } from "./ui/text";
import { Glyph } from "./ui/glyphs";

export function TodoRow() {
  const inbox = useTodos();
  const theme = useTheme();
  if (!inbox) return null;
  const { count, loading, missing } = inbox;
  return (
    <Pressable testID="todos" accessibilityRole="button" accessibilityLabel={`待辦事項, ${count}${missing.length ? ", partial" : ""}`}
      onPress={() => router.push("/todos")}
      style={({ pressed }) => ({ marginHorizontal: GUTTER, marginVertical: 6, paddingHorizontal: 14, minHeight: 52,
        flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, backgroundColor: pressed ? theme.surface3 : theme.surface1 })}>
      <Glyph icon={kindIcons.board} color="accentBlue" size={21} />
      <T style={{ flex: 1 }} maxFontSizeMultiplier={2} weight="600">待辦事項</T>
      {loading && <ActivityIndicator size="small" />}
      {!!missing.length && <T color="statusDanger">!</T>}
      <View style={{ backgroundColor: theme.accentBlueBg, minWidth: 26, borderRadius: 14, paddingHorizontal: 7, paddingVertical: 3 }}>
        <T style={{ textAlign: "center" }} size="sub" maxFontSizeMultiplier={1.6} weight="600" color="accentBlue">{badge(count) || "0"}</T>
      </View>
      <Glyph icon={actionIcons.chevronDown} rotate="-90deg" size={16} />
    </Pressable>
  );
}
