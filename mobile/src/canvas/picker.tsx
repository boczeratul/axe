import { CMDK_WORDS, cmdkWebItem, widgetOf } from "@axe-os/client-core";
import { actionIcons, controlHeight, headerIcons, kindIcons } from "@axe-os/tokens";
import { useState } from "react";
import { FlatList, Keyboard, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { nativeWeb } from "../../modules/axe-web";
import { itemOf } from "../links";
import { resultTarget, useSearch } from "../search";
import { GUTTER, useTheme } from "../theme";
import { Glyph } from "../ui/glyphs";
import { Round } from "../ui/parts";
import { T } from "../ui/text";

/** Start with the widget catalogue. Typing searches the same sources as Search. */
export function Picker({ choose, close }: { choose: (target: string) => void; close: () => void }) {
  const [q, type] = useState("");
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  const { results, says, loading, more } = useSearch(q, q.trim() ? null : "widget", true);
  const rows = results.flatMap((i) => {
    const target = resultTarget(i);
    return target && itemOf(target) ? [{ i, target }] : [];
  });
  if (!q.trim()) {
    if (nativeWeb) rows.push({ i: cmdkWebItem({ url: "/", display: "Control Plane" }), target: "/" });
    rows.push({ i: cmdkWebItem({ url: "axe.routines", display: "Routines" }), target: "axe.routines" });
  }
  const direct = q.trim();
  const exact = direct && itemOf(direct) && !rows.some((r) => r.target === direct);
  const open = (target: string) => {
    Keyboard.dismiss();
    choose(target);
  };
  return (
    <>
      <View style={s.bar}>
        <T weight="700" size="title" accessibilityRole="header" style={s.fill}>New tab</T>
        <Round icon={headerIcons.close} label="Close picker" onPress={close} />
      </View>
      <View style={[s.search, { backgroundColor: theme.surface1 }]}>
        <Glyph icon={actionIcons.search} size={20} />
        <TextInput accessibilityLabel="Search Canvas" placeholder="Search widgets, tasks, docs…" placeholderTextColor={theme.textTertiary}
          style={[s.input, { color: theme.textPrimary }]} value={q} onChangeText={type} autoCapitalize="none" autoCorrect={false}
          returnKeyType="search" onSubmitEditing={() => { if (exact) open(direct); else if (rows[0]) open(rows[0].target); }} />
        {!!q && <Round icon={headerIcons.close} label="Clear text" onPress={() => type("")} />}
      </View>
      <FlatList
        data={rows} keyExtractor={({ i, target }) => i.id + target} onEndReached={more} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: bottom + 16 }}
        ListHeaderComponent={exact ? <Pressable accessibilityRole="button" style={s.row} onPress={() => open(direct)}><T numberOfLines={2}>{direct}</T></Pressable> : undefined}
        ListEmptyComponent={exact ? undefined : <T style={s.note} color="textSecondary">{says.join("\n") || (loading ? CMDK_WORDS.loading : "No items found.")}</T>}
        renderItem={({ item: { i, target } }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={i.label} onPress={() => open(target)} style={({ pressed }) => [s.row, pressed && s.pressed]}>
            <Glyph icon={i.kind === "overview" ? widgetOf(i.overview!)!.icon : kindIcons[i.kind]} size={20} />
            <View style={s.fill}>
              <T numberOfLines={2} size="row">{i.label}</T>
              {!!i.meta && <T numberOfLines={1} color="textTertiary" size="small">{i.meta}</T>}
            </View>
          </Pressable>
        )}
      />
    </>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  bar: { flexDirection: "row", alignItems: "center", paddingHorizontal: GUTTER, paddingVertical: 10 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 16, paddingRight: 4, borderRadius: 24, marginHorizontal: GUTTER, marginBottom: 10 },
  input: { flex: 1, fontSize: 17, paddingVertical: 10, minHeight: 48 },
  row: { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 56, paddingHorizontal: GUTTER, paddingVertical: 8 },
  note: { padding: GUTTER },
});
