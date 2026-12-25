import { useEffect, useState } from "react";
import { Alert, Image, Pressable, View } from "react-native";
import { attachmentsOf, flagsOf, refsOf, type Attachment, type ChatMessage } from "@axe-os/api-types";
import { randomUUID } from "expo-crypto";
import { setStringAsync } from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { SymbolView } from "expo-symbols";
import { headers, request } from "./transport";
import { useSession } from "./session";
import { Markdown } from "./Markdown";
import { actionSheet, Hint, Label, styles as s, useColors, problem } from "./ui";

function AttachmentView({ file }: { file: Attachment }) {
  const { auth } = useSession();
  const c = useColors();
  const source = { uri: auth.server + "/api/blobs/" + file.sha256, headers: headers(auth.key) };
  async function view() {
    try {
      const destination = new File(
        Paths.cache,
        file.sha256 + "-" + file.name.replace(/[^a-z0-9._-]/gi, "_").slice(-100),
      );
      const local = await File.downloadFileAsync(source.uri, destination, {
        headers: source.headers,
        idempotent: true,
      });
      if (await File.canPreview(local)) await File.preview(local);
      else await shareAsync(local.uri);
    } catch {
      problem("Could not open the attachment.");
    }
  }
  return (
    <Pressable onPress={view} accessibilityLabel={"Open " + file.name}>
      {file.mime?.startsWith("image/") && (
        <Image
          source={source}
          resizeMode="cover"
          style={{ width: 204, maxWidth: "100%", height: 150, borderRadius: 10 }}
        />
      )}
      <Label numberOfLines={2} style={{ color: c.accent, paddingVertical: 6 }}>
        ↗ {file.name}
      </Label>
    </Pressable>
  );
}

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
  onReply?: (m: ChatMessage) => void;
  onThread?: (m: ChatMessage) => void;
  follow: (url: string) => void;
  jump?: (id: number) => void;
  highlight?: boolean;
};
export function Message({ m, readOnly, quoted, answered, onReply, onThread, follow, jump, highlight }: Props) {
  const { hub } = useSession();
  const c = useColors();
  const own = m.sender === "owner";
  const f = flagsOf(m);
  const original = useMessage(m.chat_id, m.reply_to, quoted);
  const [choice, choose] = useState<string>();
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
    setPending(true);
    const r = await hub.action({
      type: "pressButton",
      chatId: m.chat_id,
      msgId: m.id,
      data,
      idempotencyKey: randomUUID(),
    });
    setPending(false);
    if (r.ok) choose(data);
    else problem(r.error);
  }
  const align = own ? "flex-end" : "flex-start";
  return (
    <View
      style={{
        alignItems: align,
        paddingVertical: 6,
        paddingHorizontal: 12,
        gap: 5,
        backgroundColor: highlight ? c.tint : "transparent",
      }}
    >
      <Pressable
        accessible={false}
        onLongPress={f.deleted ? undefined : menu}
        style={{
          maxWidth: "94%",
          paddingHorizontal: 13,
          paddingVertical: 10,
          gap: 6,
          backgroundColor: own ? c.own : c.bot,
          borderRadius: 17,
        }}
      >
        {f.deleted ? (
          <Hint>Message deleted</Hint>
        ) : (
          <>
            {!!m.reply_to && (
              <Pressable
                onPress={() => jump?.(m.reply_to!)}
                style={{ borderLeftColor: c.accent, borderLeftWidth: 3, paddingLeft: 9 }}
              >
                <Hint numberOfLines={2}>
                  {original
                    ? flagsOf(original).deleted
                      ? "Message deleted"
                      : original.text
                    : "Message #" + m.reply_to}
                </Hint>
              </Pressable>
            )}
            {!!m.text && <Markdown text={f.press?.label ?? m.text} follow={follow} />}
            {attachmentsOf(m).map((file, i) => (
              <AttachmentView key={i} file={file} />
            ))}
            {refsOf(m).map((ref) => (
              <Pressable key={ref} onPress={() => follow(ref)}>
                <Label style={{ color: c.accent }}>{ref}</Label>
              </Pressable>
            ))}
            {f.form && (
              <Pressable onPress={() => follow(f.form!.link)}>
                <Label style={{ color: c.accent }}>
                  {f.form.purpose} · {f.form.state}
                </Label>
              </Pressable>
            )}
            {buttons.length > 0 && (
              <View style={[s.row, { flexWrap: "wrap", gap: 6 }]}>
                {buttons.map(([label, data]) => (
                  <Pressable
                    key={data}
                    disabled={pending || !!answer || readOnly}
                    onPress={() => press(data)}
                    style={[
                      s.pill,
                      { backgroundColor: answer === data ? c.accent : answer || readOnly ? c.own : c.tint },
                    ]}
                  >
                    <Label style={{ fontSize: 15, color: answer === data ? c.bg : c.ink }}>
                      {answer === data ? "✓ " : ""}
                      {label}
                    </Label>
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}
        <Hint style={{ fontSize: 12 }}>
          {own ? "" : m.sender.replace(/^bot:/, "") + "  "}
          {new Date(m.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
          {f.edited_at && !f.deleted ? " · edited" : ""}
        </Hint>
      </Pressable>
      {onThread && thread && thread.reply_count > 0 && (
        <Pressable
          testID={"pill-" + thread.chat_id}
          onPress={() => onThread(m)}
          style={[s.row, s.pill, { alignSelf: align, backgroundColor: c.tint, gap: 6 }]}
        >
          <SymbolView name="bubble.left.and.bubble.right" size={16} tintColor={c.accent} />
          <Label style={{ fontSize: 14, color: c.accent, fontWeight: "600" }}>
            {thread.reply_count} {thread.reply_count === 1 ? "reply" : "replies"}
            {unread ? " · " + unread + " unread" : ""} ›
          </Label>
        </Pressable>
      )}
    </View>
  );
}
