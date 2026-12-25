import { metrics as k } from "./tokens";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, FlatList, Pressable, useWindowDimensions, View } from "react-native";
import { botsOf, flagsOf, isReadOnly, type Chat, type ChatMessage } from "@axe-os/api-types";
import { useSession, useView } from "./session";
import { draftId, type Target } from "./model";
import { Hint, Icon, Label, styles as s, useColors, problem } from "./ui";
import { Message, useMessage } from "./Message";
import { Composer } from "./Composer";
import { state, title } from "./Rail";

type Props = {
  target: Target;
  active: boolean;
  onFocus: () => void;
  onBlur: () => void;
  onThread?: (root: ChatMessage) => void;
  created?: (chat: Chat) => void;
  follow: import("./canvas/links").Follow;
  showRoot?: (id: number) => void;
  jump?: { id: number };
};
export function Conversation(props: Props) {
  const { target, showRoot, follow } = props;
  const { hub } = useSession();
  const chat = target.kind === "chat" ? target.chat : null;
  const parentId = chat?.parent_chat_id ?? (target.kind !== "chat" ? target.parent.id : 0);
  const root = useMessage(
    parentId,
    chat?.root_message_id,
    target.kind === "reply" ? target.root : hub.getMessages(parentId).find((m) => m.id === chat?.root_message_id),
  );
  const c = useColors();
  const large = useWindowDimensions().fontScale >= 1.6;
  const status = chat && state(chat);
  const idle = status === "Idle";
  const readOnly = !!chat && (!!chat.archived_at || isReadOnly(chat));
  const scroll = useRef<FlatList<ChatMessage>>(null);
  const end = useCallback(() => scroll.current?.scrollToOffset({ offset: 0, animated: false }), []);
  const header = root ? (
    <View>
      <Message m={root} readOnly follow={follow} showRoot={showRoot} />
      <View style={[s.row, { gap: 10, padding: 12 }]}>
        <Hint>
          {root.thread?.reply_count ?? 0} {root.thread?.reply_count === 1 ? "reply" : "replies"}
        </Hint>
        <View style={{ height: 1, backgroundColor: c.line, flex: 1 }} />
      </View>
    </View>
  ) : undefined;
  return (
    <View style={s.flex}>
      {chat ? (
        <History {...props} chat={chat} list={scroll} header={header} readOnly={readOnly} />
      ) : (
        <View style={s.flex}>
          <FlatList
            data={[]}
            renderItem={() => null}
            ListHeaderComponent={header}
            ListFooterComponent={
              <Hint style={{ padding: 18, textAlign: "center" }}>
                {target.kind === "new"
                  ? "Send the first message to start a new thread."
                  : "Your first reply will create this thread."}
              </Hint>
            }
          />
        </View>
      )}
      {/* Reserve the same line while idle so the inverted list keeps its anchor. */}
      {!!status && (
        <View
          accessibilityElementsHidden={idle}
          style={[
            s.row,
            { opacity: idle ? 0 : 1, gap: 7, paddingHorizontal: k.space2, minHeight: k.lhBody + k.space1 },
          ]}
        >
          {status === "Working…" ? (
            <ActivityIndicator color={c.warning} size="small" />
          ) : status === "Waiting to start" ? (
            <View
              style={{
                width: k.statusDot,
                height: k.statusDot,
                borderRadius: k.statusDot,
                backgroundColor: c.warning,
              }}
            />
          ) : null}
          {chat && !large && (
            <Hint numberOfLines={1} style={{ fontWeight: "600", flexShrink: 1 }}>
              {botsOf(chat)[0] ?? title(chat)}
            </Hint>
          )}
          <Hint style={{ flexShrink: 1 }}>{status}</Hint>
        </View>
      )}
      {!readOnly && (
        <Composer
          target={target}
          created={props.created}
          sent={end}
          onFocus={props.onFocus}
          onBlur={props.onBlur}
        />
      )}
    </View>
  );
}
type HistoryProps = Props & {
  chat: Chat;
  readOnly: boolean;
  list: React.RefObject<FlatList<ChatMessage> | null>;
  header?: React.ReactElement;
};
function History({ chat, active, readOnly, list, header, onThread, follow, target, jump }: HistoryProps) {
  const { hub, drafts } = useSession();
  const c = useColors();
  const page = useView({ kind: "chat.messages", chatId: chat.id, limit: 50 });
  // Invert the native list so offset zero is always the latest message,
  // even when changing pane widths reflows hundreds of variable-height rows.
  const messages = useMemo(() => [...page.messages].reverse(), [page.messages]);
  const [atEnd, setAtEnd] = useState(true);
  const readingHistory = useRef(false);
  const [highlight, mark] = useState<number>();
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const newest = messages[0]?.id;
  const lastRead = useRef(0);
  const pending = useRef<number | undefined>(undefined);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!active || !foreground || !atEnd || !newest || isReadOnly(chat) || lastRead.current >= newest) return;
    lastRead.current = newest;
    void hub.action({ type: "markRead", chatId: chat.id, seq: newest }).then((r) => {
      if (!r.ok) lastRead.current = 0;
    });
  }, [hub, active, foreground, atEnd, chat, newest]);
  const { byId, answers } = useMemo(() => {
    const byId = new Map<number, ChatMessage>(),
      answers = new Map<number, string>();
    for (const m of messages) {
      byId.set(m.id, m);
      const press = flagsOf(m).press;
      if (press) answers.set(press.message, press.data);
    }
    return { byId, answers };
  }, [messages]);
  const locate = useCallback(
    async (id: number) => {
      const r = await hub.action({ type: "loadMessagesUntil", chatId: chat.id, targetId: id });
      if (!r.ok || !r.value.found) return problem("The original message is unavailable.");
      pending.current = id;
      readingHistory.current = true;
      setAtEnd(false);
      mark(id);
    },
    [hub, chat.id],
  );
  useEffect(() => {
    if (jump) void locate(jump.id);
  }, [jump, locate]);
  useEffect(() => {
    if (!highlight) return;
    const index = messages.findIndex((m) => m.id === highlight);
    if (index < 0) return;
    const frame = requestAnimationFrame(() =>
      list.current?.scrollToIndex({ index, viewPosition: 0.4, animated: false }),
    );
    const timer = setTimeout(() => {
      mark(undefined);
      pending.current = undefined;
    }, 2000);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [highlight, list, messages]);
  function reply(quote: ChatMessage) {
    const id = draftId(target);
    drafts.set(id, { ...drafts.get(id), quote, key: undefined, error: undefined });
  }
  function older() {
    if (page.hasMore && page.status === "ready" && !page.loadingOlder)
      void hub.action({ type: "loadOlderMessages", chatId: chat.id, limit: 50 });
  }

  return (
    <View style={s.flex}>
      <FlatList
        testID={"history-" + chat.id}
        ref={list}
        inverted
        data={messages}
        keyExtractor={(m) => String(m.id)}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        maintainVisibleContentPosition={atEnd ? undefined : { minIndexForVisible: 0 }}
        onContentSizeChange={() => {
          if (atEnd && !pending.current) list.current?.scrollToOffset({ offset: 0, animated: false });
        }}
        contentContainerStyle={{
          paddingTop: k.dockFade,
          paddingBottom: 6,
          flexGrow: 1,
          justifyContent: "flex-end",
        }}
        onScrollBeginDrag={() => {
          readingHistory.current = true;
        }}
        onScroll={(e) => {
          const { contentOffset } = e.nativeEvent;
          if (readingHistory.current) setAtEnd(contentOffset.y < 45);
        }}
        scrollEventThrottle={64}
        onScrollToIndexFailed={({ averageItemLength, index }) => {
          list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
          setTimeout(() => {
            if (pending.current) list.current?.scrollToIndex({ index, viewPosition: 0.4, animated: false });
          }, 150);
        }}
        onEndReached={older}
        onEndReachedThreshold={0.25}
        ListFooterComponent={
          <View>
            {header}
            {page.loadingOlder || page.status === "loading" ? (
              <ActivityIndicator />
            ) : page.hasMore ? (
              <Pressable style={{ minHeight: k.touch }} onPress={older}>
                <Hint style={{ padding: 10, textAlign: "center" }}>Earlier messages</Hint>
              </Pressable>
            ) : null}
            {page.error && (
              <Pressable style={{ minHeight: k.touch }} onPress={() => hub.applyEvent({ type: "resync" })}>
                <Label style={{ color: c.danger, padding: 12 }}>{page.error} · Retry</Label>
              </Pressable>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <Message
            m={item}
            readOnly={readOnly}
            highlight={highlight === item.id}
            quoted={byId.get(item.reply_to ?? 0)}
            answered={answers.get(item.id)}
            onThread={onThread}
            onReply={reply}
            follow={follow}
            jump={locate}
          />
        )}
      />
      {/* The list is inverted, so paddingTop clears this visual bottom edge. */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: k.dockFade,
          experimental_backgroundImage: `linear-gradient(180deg, ${c.overlay}00 0%, ${c.overlay} 100%)`,
        }}
      />
      {!atEnd && (
        <View style={{ position: "absolute", bottom: 8, right: 10, borderRadius: 24, backgroundColor: c.nav }}>
          <Icon
            name="arrow.down"
            label="Latest messages"
            onPress={() => {
              pending.current = undefined;
              readingHistory.current = false;
              setAtEnd(true);
              list.current?.scrollToOffset({ offset: 0 });
            }}
          />
        </View>
      )}
    </View>
  );
}
