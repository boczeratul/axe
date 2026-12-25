import { useEffect, useState } from "react";
import { Alert, FlatList, Pressable, StyleSheet, TextInput, View } from "react-native";
import { botsOf, isReadOnly, isThread, unchatted, type Chat } from "@axe-os/api-types";
import { SymbolView } from "expo-symbols";
import { useSession, useView } from "./session";
import { request } from "./transport";
import { Bar, Hint, Icon, Label, styles as s, useColors, problem } from "./ui";

export function title(chat: Chat) {
  const bots = botsOf(chat);
  return isThread(chat) ? chat.title : isReadOnly(chat) ? bots.join(" ↔ ") : bots[0] || chat.title;
}
export const state = (chat: Chat) =>
  chat.archived_at
    ? "Archived"
    : isReadOnly(chat)
      ? "Read only"
      : chat.status === "working"
        ? "Thinking…"
        : chat.status === "queued"
          ? "Queued"
          : "Idle";
const rank = (a: Chat, b: Chat) =>
  Number(b.unread > 0) - Number(a.unread > 0) || b.updated_at.localeCompare(a.updated_at) || b.id - a.id;
export function Filter({ q, setQ, placeholder }: { q: string; setQ: (q: string) => void; placeholder: string }) {
  const c = useColors();
  return (
    <View style={[s.row, { backgroundColor: c.own, borderRadius: 13, paddingHorizontal: 12, gap: 8, margin: 12 }]}>
      <SymbolView name="magnifyingglass" size={16} tintColor={c.sub} />
      <TextInput
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        style={[s.flex, { minHeight: 42, paddingVertical: 8, color: c.ink, fontSize: 16 }]}
        defaultValue={q}
        placeholder={placeholder}
        placeholderTextColor={c.sub}
        onChangeText={setQ}
      />
    </View>
  );
}
function Tile({ name }: { name: string }) {
  const c = useColors();
  return (
    <View
      style={{
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: c.tint,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Label maxFontSizeMultiplier={1.25} style={{ fontWeight: "600", fontSize: 14, color: c.accent }}>
        {name.slice(0, 2).toUpperCase()}
      </Label>
    </View>
  );
}
function Badge({ count }: { count: number }) {
  const c = useColors();
  return count > 0 ? (
    <Label
      style={{
        backgroundColor: c.accent,
        color: c.bg,
        borderRadius: 12,
        overflow: "hidden",
        paddingHorizontal: 7,
        paddingVertical: 3,
        fontSize: 13,
        fontWeight: "600",
      }}
    >
      {count}
    </Label>
  ) : null;
}
function ThreadRow({ chat, open, selected }: { chat: Chat; open: (chat: Chat) => void; selected?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      testID={"thread-" + chat.id}
      onPress={() => open(chat)}
      style={({ pressed }) => [
        s.row,
        {
          minHeight: 50,
          gap: 10,
          borderRadius: 14,
          paddingHorizontal: 12,
          paddingVertical: 10,
          backgroundColor: selected || pressed ? c.own : "transparent",
        },
      ]}
    >
      <SymbolView name="bubble.left.and.bubble.right" size={18} tintColor={c.sub} />
      <Label numberOfLines={2} style={[s.flex, { fontWeight: chat.unread ? "600" : "400" }]}>
        {chat.title}
      </Label>
      {chat.archived_at ? <Hint>Archived</Hint> : <Badge count={chat.unread} />}
    </Pressable>
  );
}

type Navigation = { open: (chat: Chat) => void; browse: (chat: Chat) => void };
export function Rail({
  chats,
  selected,
  open,
  browse,
  picker,
  controlPlane,
  showCanvas,
  disconnect,
  close,
}: {
  chats: Chat[];
  selected?: Chat;
  picker: () => void;
  controlPlane: () => void;
  showCanvas?: () => void;
  disconnect: () => void;
  close?: () => void;
} & Navigation) {
  const { hub, auth } = useSession();
  const c = useColors();
  const bots = useView({ kind: "bots.list" });
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState<number>();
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
  const needle = q.trim().toLowerCase();
  const matches = (name: string) => name.toLowerCase().includes(needle);
  const data = (archived ? history : chats).filter(
    (chat) =>
      (archived || !chat.archived_at) &&
      (!isThread(chat) || ((archived || needle) && chat.last_message)) &&
      (matches(title(chat)) || matches(chat.title) || botsOf(chat).some(matches)),
  );
  const fresh = archived ? [] : unchatted(bots.bots, chats).filter((bot) => matches(bot.name));
  async function pair(bot: string) {
    const r = await hub.action({ type: "pairChat", bot });
    if (r.ok) open(r.value);
    else problem(r.error);
  }
  return (
    <View style={[s.flex, { backgroundColor: c.nav }]}>
      <Bar>
        <Icon
          name={archived ? "chevron.left" : "archivebox"}
          label={archived ? "Back" : "Archived chats"}
          onPress={() => setArchived(!archived)}
        />
        <Label numberOfLines={1} style={[s.title, s.flex, { textAlign: "center" }]}>
          {archived ? "Archived" : "Chats"}
        </Label>
        <Icon name="square.grid.2x2" label="Open Canvas" onPress={picker} />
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
      <Filter q={q} setQ={setQ} placeholder="Chats, bots and threads" />
      <FlatList
        data={data}
        keyExtractor={(item) => String(item.id)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 24 }}
        renderItem={({ item }) => {
          if (isThread(item)) return <ThreadRow chat={item} open={open} />;
          const threads = chats
            .filter((t) => t.parent_chat_id === item.id && t.last_message && !t.archived_at)
            .sort(rank);
          const total = item.thread_summary?.total ?? threads.length;
          const show = (expanded ?? selected?.parent_chat_id ?? selected?.id) === item.id;
          return (
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line, paddingVertical: 4 }}>
              <View
                style={[
                  s.row,
                  { backgroundColor: selected?.id === item.id ? c.own : "transparent", borderRadius: 16 },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  testID={"chat-" + item.id}
                  onPress={() => open(item)}
                  style={[s.row, s.flex, { gap: 10, padding: 10 }]}
                >
                  <Tile name={title(item)} />
                  <View style={[s.flex, { gap: 4 }]}>
                    <Label style={s.title} numberOfLines={2}>
                      {title(item)}
                    </Label>
                    <Hint>
                      {state(item)}
                      {total ? " · " + total + (total === 1 ? " thread" : " threads") : ""}
                    </Hint>
                  </View>
                  <Badge count={item.unread + (item.thread_summary?.unread ?? 0)} />
                </Pressable>
                {!!total && (
                  <Icon
                    name={show ? "chevron.down" : "chevron.right"}
                    label={"Toggle " + title(item) + " threads"}
                    onPress={() => setExpanded(show ? -1 : item.id)}
                  />
                )}
              </View>
              {show && total > 0 && (
                <View style={{ paddingLeft: 18 }}>
                  {threads.slice(0, 4).map((t) => (
                    <ThreadRow key={t.id} chat={t} selected={selected?.id === t.id} open={open} />
                  ))}
                  <Pressable onPress={() => browse(item)} style={{ padding: 13 }}>
                    <Label style={{ color: c.accent, fontSize: 15 }}>
                      {total === 1 ? "Browse threads" : `All ${total} threads`} · Filter…
                    </Label>
                  </Pressable>
                </View>
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          fresh.length ? undefined : (
            <Hint style={{ padding: 15 }}>
              {needle ? "No results" : archived ? "No archived conversations" : "No chats yet"}
            </Hint>
          )
        }
        ListFooterComponent={
          fresh.length ? (
            <View>
              <Label style={[s.title, { margin: 14 }]}>Bots</Label>
              {fresh.map((bot) => (
                <Pressable key={bot.name} onPress={() => pair(bot.name)} style={[s.row, { gap: 10, padding: 10 }]}>
                  <Tile name={bot.name} />
                  <Label style={s.flex}>{bot.name}</Label>
                  <Hint>Start a chat</Hint>
                </Pressable>
              ))}
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

export function Threads({ parent, open, close }: { parent: Chat; open: (chat: Chat) => void; close: () => void }) {
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const { hub } = useSession();
  const c = useColors();
  const query = { parentChatId: parent.id, q, archived, limit: 40 };
  const page = useView({ kind: "chat.threads", ...query });
  return (
    <View style={[s.flex, { backgroundColor: c.bg }]}>
      <Bar>
        <Icon name="xmark" label="Close threads" onPress={close} />
        <Label numberOfLines={1} style={[s.title, s.flex]}>
          Threads · {title(parent)}
        </Label>
        <Icon
          name={archived ? "archivebox.fill" : "archivebox"}
          color={archived ? c.accent : c.ink}
          label="Include archived"
          onPress={() => setArchived(!archived)}
        />
      </Bar>
      <Filter q={q} setQ={setQ} placeholder="Filter threads" />
      {archived && <Hint style={{ marginHorizontal: 18 }}>Including archived threads</Hint>}
      <FlatList
        keyboardShouldPersistTaps="handled"
        data={page.chats.filter((t) => t.last_message).sort(rank)}
        keyExtractor={(t) => String(t.id)}
        renderItem={({ item }) => <ThreadRow chat={item} open={open} />}
        ListEmptyComponent={
          <Hint style={{ padding: 18 }}>
            {page.error ?? (page.status === "loading" ? "Loading…" : "No threads")}
          </Hint>
        }
        onEndReached={() => {
          if (page.next && !page.loadingMore) void hub.action({ type: "loadMoreThreads", ...query });
        }}
      />
    </View>
  );
}
