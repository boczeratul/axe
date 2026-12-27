import { useState, type MutableRefObject } from "react";
import { ActivityIndicator, FlatList, Pressable, View, StyleSheet } from "react-native";
import { SymbolView } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Chat } from "@axe-os/api-types";
import type { Follow } from "./canvas/links";
import { useSession, useView } from "./session";
import { referenceViews } from "./references";
import { RefDock } from "./RefDock";
import { Bar, Hint, Icon, Label, styles as s, useColors } from "./ui";
import { ago } from "./railModel";
import { badge, group, type Todo } from "./todos";
import type { useTodos } from "./useTodos";

import { TodoDetail } from "./TodoDetail";
export type Inbox = {
  detail?: Todo;
  select: (item?: Todo) => void;
  data: ReturnType<typeof useTodos>;
  visible: boolean;
  show: (on: boolean) => void;
  visit: (row: Todo) => void;
  follow: Follow;
  offset: MutableRefObject<number>;
};
export function TodoButton({ data, show }: Inbox) {
  const c = useColors(),
    count = data.count;
  const label = ["待辦事項", count || "", data.missing.length ? "Incomplete" : data.loading ? "Loading" : ""]
    .filter(Boolean)
    .join(", ");
  return (
    <Pressable
      testID="todos"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => show(true)}
      style={({ pressed }) => [
        s.row,
        {
          minHeight: 48,
          paddingHorizontal: 14,
          gap: 10,
          backgroundColor: pressed ? c.selected : c.nav,
          borderBottomWidth: 0.5,
          borderColor: c.line,
        },
      ]}
    >
      <View style={{ width: 20, height: 20, justifyContent: "center", alignItems: "center" }}>
        {data.missing.length ? (
          <SymbolView name="exclamationmark.triangle" size={16} tintColor={c.warning} />
        ) : data.loading ? (
          <ActivityIndicator color={c.accent} />
        ) : (
          <SymbolView name="checklist" size={20} tintColor={c.accent} />
        )}
      </View>
      <Label numberOfLines={1} style={[s.flex, s.title]}>
        待辦事項
      </Label>
      {!!count && (
        <Label
          style={{
            fontWeight: "600",
            borderRadius: 14,
            paddingHorizontal: 9,
            paddingVertical: 2,
            overflow: "hidden",
            backgroundColor: c.tint,
            color: c.info,
          }}
        >
          {badge(count)}
        </Label>
      )}
      <SymbolView name="chevron.right" size={13} tintColor={c.sub} />
    </Pressable>
  );
}
export function TodoList({ inbox, now, chats }: { inbox: Inbox; now: number; chats: Chat[] }) {
  const c = useColors(),
    { bottom } = useSafeAreaInsets();
  const { data, follow, detail, select, offset } = inbox;
  const [initial] = useState(offset.current);

  const refs = [...new Set(data.rows.flatMap((r) => r.refs))];
  const views = referenceViews(useView({ kind: "refs.batch", refs }).refs);
  const { drafts } = useSession();
  const current = data.all.find((r) => r.key === detail?.key);
  return (
    <View style={s.flex}>
      <View style={s.flex} accessibilityElementsHidden={!!detail} pointerEvents={detail ? "none" : "auto"}>
        <Bar>
          <Icon name="chevron.left" label="Back to Chats" onPress={() => inbox.show(false)} />
          <Label style={[s.title, s.flex]}>待辦事項</Label>
        </Bar>
        <FlatList
          data={data.rows}
          keyExtractor={(r) => r.key}
          contentContainerStyle={{ paddingBottom: bottom + 12 }}
          contentOffset={{ x: 0, y: initial }}
          scrollEventThrottle={16}
          onScroll={(e) => {
            offset.current = Math.max(0, e.nativeEvent.contentOffset.y);
          }}
          refreshing={data.loading && !!data.rows.length}
          onRefresh={data.refresh}
          ListHeaderComponent={
            <>
              {!!data.missing.length && (
                <Pressable
                  accessibilityRole="button"
                  testID="todo-error"
                  onPress={data.refresh}
                  style={{ minHeight: 48, padding: 14 }}
                >
                  <Label style={{ color: c.danger }}>Unavailable · {data.missing.join(", ")}</Label>
                  <Label style={{ color: c.accent }}>Retry</Label>
                </Pressable>
              )}
              {data.loading && <ActivityIndicator style={{ margin: 18 }} />}
            </>
          }
          ListEmptyComponent={
            data.empty ? (
              <View style={{ alignItems: "center", gap: 12, padding: 36 }}>
                <SymbolView name="checkmark.circle" tintColor={c.live} size={32} />
                <Label>Nothing waiting</Label>
              </View>
            ) : undefined
          }
          renderItem={({ item: r }) => {
            const thread = chats.find((t) => t.id === r.chat && t.parent_chat_id);
            const context = [thread?.title, r.task && "#" + r.task + (r.title ? " " + r.title : ""), r.kind]
              .filter(Boolean)
              .join(" · ");
            return (
              <View
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderBottomWidth: 0.5,
                  borderColor: c.line,
                  gap: 6,
                }}
              >
                <Pressable
                  testID={"todo-" + r.key}
                  accessibilityRole="button"
                  onPress={() => select(r)}
                  style={({ pressed }) => ({ minHeight: 44, gap: 5, opacity: pressed ? 0.6 : 1 })}
                >
                  <View style={s.row}>
                    <Label style={[s.flex, s.title, { color: c.accent }]}>{r.bot || "Owner"}</Label>
                    <Hint>{ago(r.at, now)}</Hint>
                  </View>
                  <Label numberOfLines={3}>{r.question}</Label>

                  <Hint numberOfLines={2}>{context}</Hint>
                </Pressable>
                <RefDock views={r.refs.flatMap((ref) => views.get(ref) ?? [])} follow={follow} />
              </View>
            );
          }}
        />
      </View>
      {detail && (
        <View style={StyleSheet.absoluteFill}>
          <TodoDetail
            key={detail.key}
            row={current ?? group([detail], drafts.answers()).all[0]}
            removed={!current && !data.loading && !data.missing.length}
            inbox={inbox}
            chats={chats}
            now={now}
          />
        </View>
      )}
    </View>
  );
}
