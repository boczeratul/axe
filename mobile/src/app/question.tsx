import { flagsOf, isReadOnly, refsOf } from "@axe-os/api-types";
import { displayThreadTitle, sendKeyFor, type SendKey } from "@axe-os/client-core";
import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Linking, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { back } from "../back";
import { act, useSession, useSignedIn, useView } from "../hooks";
import { follow } from "../links";
import { session } from "../session";
import { openTelegram, telegramAsk } from "../telegram";
import { telegramHtml } from "../telegramHtml";
import { GUTTER } from "../theme";
import { openNewChat } from "../threads";
import { closed, version, type Todo } from "../todos";
import { Composer } from "../ui/composer";
import { Markdown } from "../ui/markdown";
import { Message } from "../ui/message";
import { Header, Soft } from "../ui/parts";
import { T } from "../ui/text";
import { useTodos } from "../useTodos";
import { newKey } from "../writing";

type Inbox = NonNullable<ReturnType<typeof useTodos>>;

export default function Question() {
  const { item } = useLocalSearchParams<{ item: string }>();
  const inbox = useTodos();
  const row = inbox?.all.find((r) => r.key === item);
  const kept = useRef<Todo | undefined>(undefined);
  if (row) kept.current = row;
  if (!useSignedIn(back) || !inbox) return null;
  return kept.current ? <Detail key={item} inbox={inbox} row={kept.current} removed={!row} /> :
    <SafeAreaView><Header title="Question unavailable" onBack={back} /></SafeAreaView>;
}

function Detail({ inbox, row, removed }: { inbox: Inbox; row: Todo; removed: boolean }) {
  const { conn, server } = useSession();
  const { bot, chat, key, message, card } = row;
  const target = inbox.chats.find((c) => c.id === chat);
  const page = inbox.pages.find((p) => p.chatId === chat);
  const original = page?.messages.find((m) => m.id === message && m.chat_id === chat && m.sender === "bot:" + bot);
  const [searched, setSearched] = useState<number>();
  useEffect(() => {
    if (!chat || !message || original || page?.status !== "ready") return;
    let active = true;
    void act({ type: "loadMessagesUntil", chatId: chat, targetId: message }).then(() => {
      if (active) setSearched(message);
    });
    return () => { active = false; };
  }, [chat, message, original, page?.status]);
  const loading = message && !original && searched !== message && page?.status !== "error";
  const direct = !target || target.kind === "direct";
  const writable = bot && bot !== "human" && (!target || (!target.archived_at && !isReadOnly(target, conn.principal)));
  const refs = [...new Set([...row.refs, ...(original ? refsOf(original) : [])])];
  const views = useView(refs.length ? { kind: "refs.batch", refs } : null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const retry = useRef<SendKey | null>(null);
  const box = "todo." + key;
  const record = (text: string, choice?: string) => {
    inbox.drafts.record(key, { version: version(row), text: row.answer ? row.answer + "\n" + text : text, choice: choice ?? row.choice });
  };
  const send = async () => {
    const draft = session.writing.draft(box);
    if (!draft.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      let id = chat;
      if (!id) {
        const paired = await act({ type: "pairChat", bot });
        if (!paired.ok) return setError(paired.error);
        if (session.getState().server !== server) return;
        id = paired.value.id;
      }
      const text = original ? draft.trim() : "> " + (row.details ?? row.question).replace(/\s+/g, " ").trim().slice(0, 140) + "\n\n" + draft.trim();
      const send = sendKeyFor(retry.current, text, original?.id, String(id), newKey);
      retry.current = send;
      const result = await act({ type: "sendMessage", chatId: id, text, attachments: [], replyTo: original?.id, idempotencyKey: send.key });
      if (session.getState().server !== server) return;
      if (!result.ok) return setError(result.error);
      retry.current = null;
      if (session.writing.draft(box) === draft) session.writing.setDraft(box, "");
      Keyboard.dismiss();
      record(draft);
    } finally {
      setSending(false);
    }
  };
  const visit = () => {
    if (!chat) return openNewChat(bot);
    router.push({ pathname: "/chat/[id]", params: { id: chat, ...(target?.parent_chat_id && { parent: target.parent_chat_id }),
      ...(original && { at: original.id, jump: Date.now() }) } });
  };
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, width: "100%", maxWidth: 720, alignSelf: "center" }}>
        <Header title={bot} subtitle={row.kind} onBack={back} />
        <ScrollView keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, padding: GUTTER }}>
          {(removed || row.closed) && <T color="textTertiary">No longer waiting</T>}
          {row.question !== original?.text && <Markdown text={row.question} />}
          {row.details && <Markdown text={row.details} />}
          {refs.filter((r) => !original || !refsOf(original).includes(r)).map((ref) =>
            <Soft key={ref} label={ref} onPress={() => void follow(ref)} />)}
          {card && <T selectable>{telegramHtml(card.text).plain}</T>}
          {card?.flags?.buttons?.map(([label], i) => <T key={i} color="textSecondary">• {label}</T>)}
          {original && <Message m={original} me={conn.principal} refs={views?.refs} onHold={visit}
            onReact={(m, react) => void act({ type: "editMessage", chatId: m.chat_id, msgId: m.id, body: { react } })}
            locked={!writable || removed || closed(original) || !!row.choice}
            onChoice={(data) => record(flagsOf(original).buttons?.find((b) => b[1] === data)?.[0] ?? data, data)} />}
          {!!row.telegram && <Telegram row={row} />}
          {!loading && !!(chat || writable) && <Soft testID="original" label={original ? "Go to original message" : "Open conversation"} onPress={visit} />}
          {!!row.answer && <View style={{ gap: 6 }}><T color="accentBlue" weight="600">Answered</T><T selectable>{row.answer}</T></View>}
        </ScrollView>
        {!!error && <View style={{ paddingHorizontal: GUTTER }}><T color="statusDanger">{error}</T><Soft label="Retry" onPress={send} /></View>}
        <T size="sub" color="textSecondary" style={{ marginHorizontal: GUTTER, marginVertical: 8 }}>
          {loading ? "Finding original…" : writable ? `Reply to ${bot} · ${direct ? "Direct chat" : displayThreadTitle(target)} · ${original ? "#" + original.id : "with quote"}` : "No writable destination"}
        </T>
        {!!writable && !loading && <Composer chat={box} me={conn.principal} label="Answer" sending={sending} onSend={send} />}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Telegram({ row }: { row: Todo }) {
  const detail = useView({ kind: "bot.detail", bot: row.bot });
  const channel = detail?.detail?.channels.find((c) => c.kind === "telegram" && c.state !== "disabled");
  const ask = telegramAsk(row, channel?.username ?? undefined);
  const [note, setNote] = useState("");
  if (!ask) return null;
  return <>
    <Soft label="Ask in Telegram" onPress={async () => {
      const copied = await Clipboard.setStringAsync(ask.draft, { ios: { localOnly: true } }).catch(() => false);
      setNote(copied ? "Question copied. Paste it if the draft is empty." : "Couldn’t copy the question.");
      await openTelegram(ask, Linking).catch(() => setNote("Couldn’t open Telegram."));
    }} />
    <T size="sub" color="textSecondary">{note || "Copies the question as a backup. You choose when to send."}</T>
  </>;
}
