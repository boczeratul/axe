import { TodoList, TodoButton, type Inbox } from "./TodoList";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEffect, useState } from "react";
import { Alert, FlatList, Pressable, ActivityIndicator, TextInput, useWindowDimensions, View } from "react-native";
import { isReadOnly, isThread, type Chat } from "@axe-os/api-types";
import { SymbolView } from "expo-symbols";
import { useSession, useView } from "./session";
import { request } from "./transport";
import { Bar, Hint, Icon, Label, styles as s, useColors, problem } from "./ui";

import { metrics as m } from "./tokens";
import { activity, ago, botInitials, sections, subtitle, title } from "./railModel";
export { title };
export const state = (chat: Chat) =>
  chat.archived_at ? "Archived" : isReadOnly(chat) ? "Read-only" : subtitle(chat, 0);
function useMinute() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
export function Filter({
  q,
  setQ,
  placeholder,
  inset = m.space12px,
}: {
  q: string;
  setQ: (q: string) => void;
  placeholder: string;
  inset?: number;
}) {
  const c = useColors();
  return (
    <View
      testID="filter-box"
      style={[
        s.row,
        {
          backgroundColor: c.surface,
          borderWidth: 1,
          borderColor: c.line,
          borderRadius: m.radiusSm,
          paddingHorizontal: 12,
          gap: 8,
          marginVertical: m.space12px,
          marginHorizontal: inset,
        },
      ]}
    >
      <SymbolView name="magnifyingglass" size={m.canvasActionIcon} tintColor={c.sub} />
      <TextInput
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        style={[s.flex, { minHeight: 44, paddingVertical: 8, color: c.ink, fontSize: m.textBody }]}
        defaultValue={q}
        placeholder={placeholder}
        placeholderTextColor={c.sub}
        onChangeText={setQ}
      />
    </View>
  );
}
function Tile({ name, active, working }: { name: string; active?: boolean; working?: boolean }) {
  const c = useColors();
  return (
    <View
      accessibilityElementsHidden
      style={{
        width: m.monogramSize,
        height: m.monogramSize,
        borderRadius: m.monogramRadius,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: active ? c.own : c.tile,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Label
        maxFontSizeMultiplier={1.25}
        style={{ fontWeight: "600", fontSize: m.monogramFont, color: active ? c.ink : c.secondary }}
      >
        {botInitials(name)}
      </Label>
      {working && (
        <View
          style={{
            position: "absolute",
            right: -2,
            bottom: -2,
            width: m.monogramPip,
            height: m.monogramPip,
            borderRadius: m.monogramPip,
            backgroundColor: c.warning,
          }}
        />
      )}
    </View>
  );
}
function raised(c: ReturnType<typeof useColors>) {
  return {
    experimental_backgroundImage: c.selectionGradient,
    boxShadow: c.selectionHighlight + ", " + c.selectionShadow,
  };
}

function Section({ name, count }: { name: string; count: number }) {
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={name + ", " + count}
      style={[s.row, { paddingHorizontal: 10, paddingTop: 14, paddingBottom: 4 }]}
    >
      <Hint style={[s.flex, { fontWeight: "500" }]}>{name}</Hint>
      <Hint style={{ fontVariant: ["tabular-nums"] }}>{count}</Hint>
    </View>
  );
}
function Badge({ count }: { count: number }) {
  const c = useColors();
  return count > 0 ? (
    <Label
      accessibilityLabel={count + " unread"}
      style={{
        minWidth: m.unreadSize,
        textAlign: "center",
        backgroundColor: c.tint,
        color: c.info,
        borderRadius: m.radiusLg,
        overflow: "hidden",
        paddingHorizontal: 4,
        paddingVertical: 2,
        fontSize: m.textCaption,
        fontWeight: "600",
      }}
    >
      {count}
    </Label>
  ) : null;
}
// Keep the same wrap points for the timestamp and unread badge while working.
function Working({ active }: { active: boolean }) {
  const c = useColors();
  return (
    <View style={{ width: 20, height: 20 }}>
      {active && <ActivityIndicator accessibilityLabel="Working" color={c.warning} />}
    </View>
  );
}
function ThreadRow({
  chat,
  open,
  selected,
  now,
}: {
  chat: Chat;
  open: (chat: Chat) => void;
  selected?: boolean;
  now: number;
}) {
  const c = useColors();
  const large = useWindowDimensions().fontScale >= 1.6;
  const unread = isReadOnly(chat) ? 0 : chat.unread;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      testID={"thread-" + chat.id}
      onPress={() => open(chat)}
      style={({ pressed }) => [
        s.row,
        {
          minHeight: 45,
          gap: 8,
          flexWrap: "wrap",
          borderRadius: m.radiusSm,
          paddingHorizontal: 12,
          paddingVertical: m.rowInset,
          backgroundColor: pressed ? c.selected : "transparent",
          ...(selected && raised(c)),
        },
      ]}
    >
      <View
        style={{
          width: m.unreadDot,
          height: m.unreadDot,
          borderRadius: m.unreadDot,
          backgroundColor: unread ? c.info : "transparent",
        }}
      />
      <Label
        numberOfLines={2}
        style={[
          s.flex,
          {
            ...(large && { flexBasis: "80%", flexGrow: 1 }),
            color: unread || selected ? c.ink : c.secondary,
            fontSize: m.textBody,
            fontWeight: unread || selected ? "600" : "400",
          },
        ]}
      >
        {title(chat)}
      </Label>
      <Working active={chat.status === "working"} />
      {chat.archived_at ? <Hint>Archived</Hint> : <Badge count={unread} />}
      <Hint>{ago(chat.updated_at, now)}</Hint>
    </Pressable>
  );
}
type Navigation = { open: (chat: Chat) => void; browse: (chat: Chat) => void };
// Only expanded rows subscribe. The summary may omit older threads.
function InlineThreads({
  parent,
  fallback,
  total,
  selected,
  retained,
  open,
  browse,
  now,
}: Navigation & {
  parent: Chat;
  fallback: Chat[];
  total: number;
  selected?: Chat;
  retained?: Chat;
  now: number;
}) {
  const c = useColors();
  const page = useView({ kind: "chat.threads", parentChatId: parent.id, limit: 12 });
  const byId = new Map([...fallback, ...page.chats].map((t) => [t.id, t]));
  const threads = [...byId.values()].filter((t) => !t.archived_at && t.last_message).sort(activity(retained?.id));
  return (
    <View style={{ marginLeft: 12, borderLeftWidth: 1, borderColor: c.line }}>
      {threads.slice(0, 4).map((t) => (
        <ThreadRow key={t.id} chat={t} selected={selected?.id === t.id} open={open} now={now} />
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={() => browse(parent)}
        style={[s.row, { minHeight: 44, paddingHorizontal: 12, gap: 8 }]}
      >
        <SymbolView name="magnifyingglass" size={m.inlineIcon} tintColor={c.sub} />
        <Hint style={s.flex}>
          All {total} {total === 1 ? "thread" : "threads"} · Filter…
        </Hint>
      </Pressable>
    </View>
  );
}
export function Rail({
  inbox,
  chats,
  selected,
  retained,
  open,
  browse,
  picker,
  controlPlane,
  showCanvas,
  disconnect,
  close,
}: {
  inbox: Inbox;
  chats: Chat[];
  selected?: Chat;
  retained?: Chat;
  picker?: () => void;
  controlPlane: () => void;
  showCanvas?: () => void;
  disconnect: () => void;
  close?: () => void;
} & Navigation) {
  const { hub, auth } = useSession();
  const large = useWindowDimensions().fontScale >= 1.6;
  const c = useColors();
  const bots = useView({ kind: "bots.list" });
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const now = useMinute();
  const [search, setSearch] = useState(false);
  const [archived, setArchived] = useState(false);
  const [history, setHistory] = useState<Chat[]>([]);
  useEffect(() => {
    if (!archived) return;
    const ac = new AbortController();
    void request<{ chats: Chat[] }>(auth, "chats?archived=1", undefined, ac.signal).then((r) => {
      if (ac.signal.aborted) return;
      if (r.ok) setHistory(r.value.chats.filter((c) => c.archived_at));
      else problem(r.error);
    });
    return () => ac.abort();
  }, [archived, auth, chats]);
  const { rows, count } = sections(
    archived ? history : chats,
    bots.bots,
    q,
    archived,
    retained?.parent_chat_id ?? undefined,
  );
  const children = new Map<number, Chat[]>();
  for (const t of chats)
    if (t.parent_chat_id && t.last_message && !t.archived_at) {
      const list = children.get(t.parent_chat_id) ?? [];
      list.push(t);
      children.set(t.parent_chat_id, list);
    }
  async function pair(bot: string) {
    const r = await hub.action({ type: "pairChat", bot });
    if (r.ok) open(r.value);
    else problem(r.error);
  }
  const { bottom } = useSafeAreaInsets();
  if (inbox.visible) return <TodoList inbox={inbox} now={now} chats={chats} />;
  return (
    <View style={[s.flex, { backgroundColor: c.nav }]}>
      <Bar>
        <Icon
          name={archived ? "chevron.left" : "archivebox"}
          label={archived ? "Back" : "Archived chats"}
          onPress={() => setArchived(!archived)}
        />
        <Icon
          name="magnifyingglass"
          label="Search chats"
          onPress={() => {
            if (search) setQ("");
            setSearch(!search);
          }}
        />
        <View style={s.flex} />
        {picker && <Icon name="square.grid.2x2" label="Open Canvas" onPress={picker} />}
        <Icon
          name="ellipsis.circle"
          label="Connection"
          onPress={() =>
            Alert.alert("Connected to Axe", auth.server, [
              { text: "Control Plane", onPress: controlPlane },
              ...(showCanvas ? [{ text: "Canvas", onPress: showCanvas }] : []),
              { text: "Cancel" },
              { text: "Disconnect", style: "destructive", onPress: disconnect },
            ])
          }
        />
        {close && <Icon name="xmark" label="Close list" onPress={close} />}
      </Bar>
      {!archived && <TodoButton {...inbox} />}
      {search && <Filter q={q} setQ={setQ} placeholder="Chats, bots and threads" />}
      <View style={{ paddingHorizontal: m.space1 }}>
        <Section name={archived ? "Archived" : "Chats"} count={count} />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) =>
          r.kind === "chat" ? "c" + r.chat.id : r.kind === "bot" ? "b" + r.bot.name : "header"
        }
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: bottom + 12 }}
        renderItem={({ item: row }) => {
          if (row.kind === "header") return <Section name="Read-only" count={row.count} />;
          if (row.kind === "bot")
            return (
              <Pressable
                accessibilityRole="button"
                onPress={() => pair(row.bot.name)}
                style={[
                  s.row,
                  {
                    minHeight: m.chatRailPrimaryHeight,
                    margin: 1,
                    paddingHorizontal: 10,
                    paddingVertical: m.rowInset,
                    gap: 10,
                  },
                ]}
              >
                <Tile name={row.bot.name} working={!!row.bot.live_run} />
                <View style={[s.flex, { gap: 2 }]}>
                  <Label numberOfLines={1} style={{ fontWeight: "500", color: c.secondary, fontSize: m.textBody }}>
                    {row.bot.name}
                  </Label>
                  <Hint>Start a chat</Hint>
                </View>
                <Hint>New</Hint>
              </Pressable>
            );
          const item = row.chat;
          const active = selected?.id === item.id;
          if (isThread(item)) return <ThreadRow chat={item} selected={active} open={open} now={now} />;
          const threads = children.get(item.id) ?? [];
          const total = Math.max(item.thread_summary?.total ?? 0, threads.length);
          const show = expanded[item.id] ?? (selected?.parent_chat_id ?? selected?.id) === item.id;
          const ro = isReadOnly(item);
          const unread = ro ? 0 : item.unread + (show ? 0 : (item.thread_summary?.unread ?? 0));
          const working = item.status === "working" || !!item.thread_summary?.working;
          const ancestor = selected?.parent_chat_id === item.id;
          return (
            <View>
              <View
                style={[
                  s.row,
                  {
                    ...(active && raised(c)),
                    borderWidth: 1,
                    borderColor: "transparent",
                    borderRadius: m.chatRailRadius,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={ro ? title(item) + ", Read-only, " + ago(item.updated_at, now) : undefined}
                  testID={"chat-" + item.id}
                  onPress={() => open(item)}
                  style={({ pressed }) => [
                    s.row,
                    s.flex,
                    {
                      minHeight: m.chatRailPrimaryHeight,
                      flexWrap: "wrap",
                      gap: 10,
                      paddingHorizontal: 10,
                      paddingVertical: m.rowInset,
                      opacity: pressed ? 0.6 : 1,
                    },
                  ]}
                >
                  {ro ? (
                    <SymbolView name="eye" size={m.inlineIcon} tintColor={c.sub} />
                  ) : (
                    <Tile name={title(item)} active={active || ancestor} working={working} />
                  )}
                  <View style={[s.flex, { gap: 2 }, large && { flexBasis: "70%" }]}>
                    <Label
                      numberOfLines={2}
                      style={{
                        fontSize: m.textBody,
                        fontWeight: active || ancestor || unread ? "600" : "500",
                        color: active || ancestor || unread ? c.ink : c.secondary,
                      }}
                    >
                      {title(item)}
                    </Label>
                    {!ro && <Hint style={{ fontSize: m.textControl }}>{subtitle(item, total)}</Hint>}
                  </View>
                  {!ro && <Working active={working} />}
                  <View style={large ? [s.row, { gap: m.space1, flexWrap: "wrap" }] : { alignItems: "flex-end" }}>
                    <Badge count={unread} />
                    <Hint>{ago(item.updated_at, now)}</Hint>
                  </View>
                </Pressable>
                {!ro && total > 0 && (
                  <Icon
                    name={show ? "chevron.down" : "chevron.right"}
                    label={(show ? "Collapse" : "Expand") + " threads for " + title(item)}
                    onPress={() => setExpanded({ ...expanded, [item.id]: !show })}
                  />
                )}
              </View>
              {!ro && show && total > 0 && (
                <InlineThreads
                  parent={item}
                  fallback={threads}
                  total={total}
                  selected={selected}
                  retained={retained}
                  open={open}
                  browse={browse}
                  now={now}
                />
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          <Hint style={{ padding: 15 }}>
            {q.trim() ? "No results" : archived ? "No archived conversations" : "No chats yet"}
          </Hint>
        }
      />
    </View>
  );
}

export function Threads({
  parent,
  selected,
  retained,
  open,
  close,
  compact,
  create,
}: {
  parent: Chat;
  selected?: Chat;
  retained?: Chat;
  open: (chat: Chat) => void;
  close?: () => void;
  compact: boolean;
  create: () => void;
}) {
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const { hub } = useSession();
  const c = useColors();
  const now = useMinute();
  const query = { parentChatId: parent.id, q, archived, limit: 50 };
  const page = useView({ kind: "chat.threads", ...query });
  const count = Math.max(parent.thread_summary?.total ?? 0, page.chats.length);
  return (
    <View style={[s.flex, { backgroundColor: c.nav }]}>
      {/* The centered symbols already have leading space inside their 44 pt targets. */}
      <Bar leftInset={close ? (compact ? 0 : 2) : m.space2}>
        {close && <Icon name={compact ? "chevron.left" : "xmark"} label="Close threads" onPress={close} />}
        <Label testID="thread-title" numberOfLines={1} style={[s.title, s.flex]}>
          Threads
        </Label>
        {!parent.archived_at && !isReadOnly(parent) && <Icon name="plus" label="New thread" onPress={create} />}
        <Icon
          name={archived ? "archivebox.fill" : "archivebox"}
          color={archived ? c.accent : c.ink}
          label="Include archived"
          onPress={() => setArchived(!archived)}
        />
      </Bar>
      <View style={[s.row, { paddingHorizontal: m.space2, paddingTop: 12, gap: 10 }]}>
        <View testID="thread-avatar">
          <Tile name={title(parent)} />
        </View>
        <View style={s.flex}>
          <Label style={s.title} numberOfLines={2}>
            {title(parent)}
          </Label>
          <Hint>
            {count} {count === 1 ? "thread" : "threads"}
          </Hint>
        </View>
      </View>
      <Filter inset={m.space2} q={q} setQ={setQ} placeholder={"Filter " + title(parent) + " threads…"} />
      {archived && <Hint style={{ marginHorizontal: 18 }}>Including archived threads</Hint>}
      <FlatList
        testID="thread-list"
        contentContainerStyle={{ paddingHorizontal: m.space2, paddingVertical: 6 }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        data={page.chats.filter((t) => t.last_message).sort(activity(retained?.id))}
        keyExtractor={(t) => String(t.id)}
        renderItem={({ item }) => (
          <ThreadRow chat={item} selected={selected?.id === item.id} open={open} now={now} />
        )}
        ListEmptyComponent={
          <Hint style={{ padding: 18 }}>
            {page.error ?? (page.status === "loading" ? "Loading threads…" : "No threads")}
          </Hint>
        }
        onEndReached={() => {
          if (page.next && !page.loadingMore) void hub.action({ type: "loadMoreThreads", ...query });
        }}
      />
    </View>
  );
}
