import { metrics as k } from "./tokens";
import { Preview } from "./Preview";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { attachmentsOf, flagsOf, refsOf, type ChatMessage } from "@axe-os/api-types";
import { randomUUID } from "expo-crypto";
import { setStringAsync } from "expo-clipboard";
import { Attachment } from "./canvas/Attachment";

import { SymbolView } from "expo-symbols";
import { request } from "./transport";
import { RefDock } from "./RefDock";
import { referenceViews, dockRefs, type References } from "./references";
import { useSession, useView } from "./session";
import { Markdown } from "./Markdown";
import { actionSheet, Hint, Label, styles as s, useColors, problem } from "./ui";

export function useMessage(chatId: number, id?: number | null, known?: ChatMessage) {
  const { auth } = useSession();
  const [found, setFound] = useState<ChatMessage>();
  useEffect(() => {
    if (!id || known) return;
    const ac = new AbortController();
    void request<ChatMessage>(auth, `chats/${chatId}/messages/${id}`, undefined, ac.signal).then((r) => {
      if (r.ok && !ac.signal.aborted) setFound(r.value);
    });
    return () => ac.abort();
  }, [auth, chatId, id, known]);
  return known ?? (found?.id === id ? found : undefined);
}

type Props = {
  m: ChatMessage;
  readOnly: boolean;
  quoted?: ChatMessage;
  answered?: string;
  choiceKey?: string;
  onChoice?: (data: string, label: string) => void;
  closed?: boolean;
  onReply?: (m: ChatMessage) => void;
  onThread?: (m: ChatMessage) => void;
  follow: import("./canvas/links").Follow;
  jump?: (id: number) => void;
  showRoot?: (id: number) => void;
  highlight?: boolean;
};
export function Message({
  m,
  readOnly,
  quoted,
  answered,
  choiceKey,
  onChoice,
  closed,
  onReply,
  onThread,
  follow,
  jump,
  showRoot,
  highlight,
}: Props) {
  const { hub } = useSession();
  const c = useColors();
  const row = useRef<React.ElementRef<typeof View>>(null);
  const refs = [...new Set(refsOf(m))];
  const own = m.sender === "owner";
  const f = flagsOf(m);
  const original = useMessage(m.chat_id, m.reply_to, quoted);
  const [choice, choose] = useState<string>();
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const answer = answered ?? choice;
  const thread = m.thread;
  // The read cursor lives on the thread chat. Its root's embedded summary
  // may have been fetched before the thread pane was opened.
  const unread = thread && (hub.getChat(thread.chat_id)?.unread ?? thread.unread);
  const buttons = f.buttons ?? [];
  const edit = async (body: { text: string } | { delete: true }) => {
    const r = await hub.action({ type: "editMessage", chatId: m.chat_id, msgId: m.id, body });
    if (!r.ok) problem(r.error);
  };
  const menu = () => {
    const options: Record<string, () => void> = { Copy: () => setStringAsync(m.text) };
    if (showRoot) options["Show in chat"] = () => showRoot(m.id);
    if (!readOnly && onReply) options.Reply = () => onReply(m);
    if (onThread && (!readOnly || thread?.reply_count))
      options[thread?.reply_count ? "Open thread" : "Reply in thread"] = () => onThread(m);
    if (!readOnly && own) {
      options.Edit = () => Alert.prompt("Edit message", undefined, (text) => edit({ text }), "plain-text", m.text);
      options.Delete = () =>
        Alert.alert("Delete message?", "This will remove it for everyone.", [
          { text: "Cancel" },
          { text: "Delete", style: "destructive", onPress: () => edit({ delete: true }) },
        ]);
    }
    actionSheet(options, options.Delete ? "Delete" : undefined);
  };
  async function press(data: string) {
    if (lock.current || answer || closed) return;
    lock.current = true;
    setPending(true);
    const r = await hub.action({
      type: "pressButton",
      chatId: m.chat_id,
      msgId: m.id,
      data,
      idempotencyKey: onChoice
        ? "todo-" + choiceKey + "-" + m.id + "-" + (f.edited_at ?? "original")
        : randomUUID(),
    });
    setPending(false);
    if (r.ok) {
      const result = flagsOf(r.value).press;
      choose(result?.data ?? data);
      onChoice?.(result?.data ?? data, result?.label ?? buttons.find((b) => b[1] === data)?.[0] ?? data);
    } else {
      lock.current = false;
      problem(r.error);
    }
  }
  const align = own ? "flex-end" : "flex-start";
  return (
    <View
      ref={row}
      testID={highlight ? `highlight-${m.id}` : undefined}
      style={{
        alignItems: align,
        width: "100%",
        maxWidth: k.bubbleMax + k.bubbleGap + k.space12px,
        alignSelf: align,
        paddingVertical: k.space1,
        paddingLeft: own ? k.bubbleGap : k.space12px,
        paddingRight: own ? k.space12px : k.bubbleGap,
        gap: 5,
        backgroundColor: highlight ? c.tint : "transparent",
      }}
    >
      {!f.deleted && !!m.reply_to && (
        <Pressable
          accessibilityRole="button"
          testID={`quote-${m.id}`}
          onPress={() => jump?.(m.reply_to!)}
          style={{ minHeight: 44, justifyContent: "center", maxWidth: "100%" }}
        >
          <View
            style={[
              s.row,
              {
                padding: k.space1,
                gap: 6,
                backgroundColor: c.nav,
                borderWidth: 1,
                borderColor: c.line,
                borderRadius: k.radiusSm,
              },
            ]}
          >
            <SymbolView name="arrowshape.turn.up.left" size={k.inlineIcon} tintColor={c.secondary} />
            <Hint numberOfLines={2} style={{ flexShrink: 1, fontSize: k.textLabel }}>
              {original && (
                <Hint style={{ color: c.secondary, fontSize: k.textLabel, fontWeight: "500" }}>
                  {original.sender === "owner" ? "You" : original.sender.replace(/^bot:/, "")}
                  {"  "}
                </Hint>
              )}
              {original
                ? flagsOf(original).deleted
                  ? "Message deleted"
                  : original.text
                : "Message #" + m.reply_to}
            </Hint>
          </View>
        </Pressable>
      )}
      <Pressable
        accessible={false}
        testID={`bubble-${m.id}`}
        onPress={showRoot ? () => showRoot(m.id) : undefined}
        onLongPress={f.deleted && !showRoot ? undefined : menu}
        style={{
          // Anchor the bubble width before metadata arrives so the body
          // cannot rewrap as a loading card gains its title.
          width: !f.deleted && refs.length ? "100%" : undefined,
          maxWidth: "100%",
          alignSelf: align,
          paddingHorizontal: k.bubbleInset,
          paddingVertical: k.rowInset,
          gap: 4,
          backgroundColor: own ? c.own : c.bot,
          borderRadius: k.messageRadius,
        }}
      >
        <Hint
          accessibilityRole={showRoot ? "button" : undefined}
          accessibilityHint={showRoot ? "Show in chat" : undefined}
          onPress={showRoot ? () => showRoot(m.id) : undefined}
          testID={`time-${m.id}`}
          style={{ fontSize: k.textCaption, fontVariant: ["tabular-nums"] }}
        >
          <Hint style={{ color: c.ink, fontWeight: "600", fontSize: k.textControl }}>
            {own ? "You" : m.sender.replace(/^bot:/, "")}
          </Hint>
          {"  "}
          {new Date(m.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
          {f.edited_at && !f.deleted ? " · edited" : ""}
        </Hint>
        {f.deleted ? (
          <Hint>Message deleted</Hint>
        ) : (
          <>
            <MessageContent
              refs={refs}
              m={m}
              text={f.press?.label ?? m.text}
              row={row}
              color={own ? c.own : c.bot}
              follow={follow}
            />
            {f.form && (
              <Pressable style={[s.pill, { backgroundColor: c.surface }]} onPress={() => follow(f.form!.link)}>
                <Label style={{ color: c.accent }}>
                  {f.form.purpose} · {f.form.state}
                </Label>
              </Pressable>
            )}
            {pending && <Hint>Sending…</Hint>}
            {closed ? (
              <Hint>Closed</Hint>
            ) : onChoice && answer ? (
              <Label>✓ {buttons.find((b) => b[1] === answer)?.[0] ?? answer}</Label>
            ) : (
              buttons.length > 0 && (
                <View style={[s.row, { flexWrap: "wrap", gap: 6 }]}>
                  {buttons.map(([label, data], index) => {
                    const solid = answer ? answer === data : index === 0 && !readOnly;
                    return (
                      <Pressable
                        key={data}
                        accessibilityRole="button"
                        disabled={pending || !!answer || readOnly}
                        onPress={() => press(data)}
                        style={[
                          s.pill,
                          {
                            borderWidth: 1,
                            minHeight: onChoice ? 46 : k.touch,
                            borderColor: solid ? c.ink : c.control,
                            backgroundColor: solid ? c.ink : "transparent",
                          },
                        ]}
                      >
                        <Label style={{ fontSize: k.textControl, fontWeight: "500", color: solid ? c.bg : c.ink }}>
                          {answer === data ? "✓ " : ""}
                          {label}
                        </Label>
                      </Pressable>
                    );
                  })}
                </View>
              )
            )}
          </>
        )}
        {onThread && thread && thread.reply_count > 0 && (
          <Pressable
            testID={"pill-" + thread.chat_id}
            onPress={() => onThread(m)}
            accessibilityRole="button"
            style={[s.row, { alignSelf: "flex-start", minHeight: 44, paddingHorizontal: k.space1, gap: 4 }]}
          >
            <SymbolView name="arrow.turn.down.right" size={k.inlineIcon} tintColor={c.secondary} />
            <Label style={{ fontSize: k.textLabel, color: c.secondary, fontWeight: "500" }}>
              {thread.reply_count} {thread.reply_count === 1 ? "reply" : "replies"}
              {unread ? " · " + unread + " unread" : ""}
            </Label>
          </Pressable>
        )}
      </Pressable>
    </View>
  );
}

type ContentProps = Pick<Props, "m" | "follow"> &
  Pick<React.ComponentProps<typeof Preview>, "text" | "row" | "color">;
function MessageContent({ refs, ...props }: ContentProps & { refs: string[] }) {
  return refs.length ? <ReferencedContent {...props} refs={refs} /> : <Body {...props} />;
}
function ReferencedContent({ refs, ...props }: ContentProps & { refs: string[] }) {
  const batch = useView({ kind: "refs.batch", refs });
  const views = referenceViews(batch.refs);
  const dock = dockRefs(props.text, refs).map((ref) => views.get(ref)!);
  return (
    <>
      <Body {...props} views={views} />
      <RefDock views={dock} follow={props.follow} />
    </>
  );
}
function Body({ m, text, row, color, follow, views }: ContentProps & { views?: References }) {
  return (
    <Preview text={text} id={m.id} row={row} color={color}>
      {!!m.text && <Markdown views={views} text={text} follow={follow} />}
      {attachmentsOf(m).map((file, i) => (
        <Attachment
          key={i}
          href={"/b/" + file.sha256 + "/" + encodeURIComponent(file.name)}
          name={file.name}
          image={file.mime?.startsWith("image/") ?? false}
          follow={follow}
        />
      ))}
    </Preview>
  );
}
