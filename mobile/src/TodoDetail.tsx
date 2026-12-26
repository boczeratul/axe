import { Markdown } from "./Markdown";
import { useEffect, useState } from "react";
import { ActivityIndicator, Keyboard, Linking, Pressable, ScrollView, View } from "react-native";
import { flagsOf, isReadOnly, refsOf, type Chat, type ChatMessage } from "@axe-os/api-types";
import * as Clipboard from "expo-clipboard";
import { openTelegram, telegramAsk } from "./telegram";
import { Composer } from "./Composer";
import { Message } from "./Message";
import { RefDock } from "./RefDock";
import { referenceViews } from "./references";
import { useSession, useView } from "./session";

import { closed, version, type Todo } from "./todos";
import { ago } from "./railModel";
import { Bar, Hint, Icon, Label, styles as s, useColors } from "./ui";
import type { Inbox } from "./TodoList";

type Props = { inbox: Inbox; row: Todo; now: number; chats: Chat[]; removed: boolean };

export function TodoDetail(props: Props) {
  const { row } = props;
  return row.chat && row.message ? (
    <Original {...props} chatId={row.chat} id={row.message} />
  ) : (
    <Detail {...props} />
  );
}

function Original({ chatId, id, ...props }: Props & { chatId: number; id: number }) {
  const { hub } = useSession();
  const page = useView({ kind: "chat.messages", chatId, limit: 50 });
  const [missing, setMissing] = useState(false);
  const m = page.messages.find((m) => m.id === id);
  useEffect(() => {
    if (page.status !== "ready" || m) return;
    let active = true;
    void hub.action({ type: "loadMessagesUntil", chatId, targetId: id }).then((r) => {
      if (active) setMissing(!r.ok || !r.value.found);
    });
    return () => {
      active = false;
    };
  }, [hub, chatId, id, page.status, m]);
  const original = m?.sender === "bot:" + props.row.bot && m.chat_id === chatId ? m : undefined;
  return <Detail {...props} original={original} loading={!m && !missing && page.status !== "error"} />;
}

function Detail({
  row,
  inbox,
  now,
  chats,
  removed,
  original,
  loading,
}: Props & { original?: ChatMessage; loading?: boolean }) {
  const { drafts } = useSession();
  const c = useColors();
  const { telegram, bot, chat, key, card } = row;
  const target = chats.find((x) => x.id === chat);
  const refs = row.refs.filter((r) => !original || !refsOf(original).includes(r));
  const views = referenceViews(useView({ kind: "refs.batch", refs }).refs);
  const record = (text: string, data?: string) =>
    drafts.record(key, {
      version: version(row),
      text: row.answer ? row.answer + "\n" + text : text,
      choice: data ?? row.choice,
    });
  const back = () => {
    Keyboard.dismiss();
    inbox.select(undefined);
  };
  const destination = target?.kind === "direct" || !chat ? "Direct chat" : target?.title || "Chat #" + chat;
  const writable = bot && bot !== "human" && (!target || !isReadOnly(target));
  return (
    <View style={[s.flex, { backgroundColor: c.bg }]}>
      <Bar>
        <Icon name="chevron.left" label="Back to list" onPress={back} />
        <Label style={[s.title, s.flex]} numberOfLines={1}>
          {bot}
        </Label>
        <Hint style={{ marginRight: 12 }}>{ago(row.at, now)}</Hint>
      </Bar>
      <ScrollView
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingVertical: 12, gap: 12 }}
      >
        <View style={{ paddingHorizontal: 16, gap: 8 }}>
          {(removed || (row.closed && !row.answer)) && (
            <Label style={{ color: c.warning }}>No longer waiting · {removed ? "removed" : "closed"}</Label>
          )}
          {(!original || row.question !== original.text) && <Label>{row.question}</Label>}
          {!!row.details && <Label>{row.details}</Label>}
          <RefDock views={refs.flatMap((r) => views.get(r) ?? [])} follow={inbox.follow} />
          {!!telegram && (
            <>
              {card?.id === telegram && (
                <>
                  <Markdown telegram text={card.text} follow={inbox.follow} />
                  {Array.isArray(card.flags?.buttons) &&
                    card.flags.buttons.map(([label], i) => <Hint key={i}>• {label}</Hint>)}
                </>
              )}
            </>
          )}
          {loading && <ActivityIndicator />}
        </View>
        {original && (
          <Message
            key={original.id + "-" + flagsOf(original).edited_at}
            m={original}
            readOnly={!writable || removed}
            follow={inbox.follow}
            closed={closed(original)}
            answered={row.choice}
            choiceKey={key}
            onChoice={(data, label) => record(label, data)}
          />
        )}
        <View style={{ paddingHorizontal: 16, gap: 8 }}>
          {!!telegram && <TelegramButton key={key} row={row} />}
          {!telegram && !loading && (chat || writable) && (
            <Pressable
              testID="original"
              accessibilityRole="button"
              onPress={() => inbox.visit({ ...row, message: original?.id })}
              style={({ pressed }) => [
                s.row,
                {
                  minHeight: 48,
                  borderRadius: 12,
                  backgroundColor: pressed ? c.selected : c.tint,
                  paddingHorizontal: 14,
                },
              ]}
            >
              <Label style={{ color: c.info, fontWeight: "600" }}>
                {original ? "Go to original message" : "Open conversation"} ›
              </Label>
            </Pressable>
          )}
          {!!row.answer && (
            <View style={{ backgroundColor: c.nav, borderRadius: 12, padding: 14, gap: 5 }}>
              <Label style={{ color: c.live, fontWeight: "600" }}>Answered</Label>
              <Label>{row.answer}</Label>
              {!removed && <Hint>Waiting for {bot} to handle it</Hint>}
            </View>
          )}
        </View>
      </ScrollView>
      <Hint style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
        {loading
          ? "Finding original…"
          : writable
            ? `Reply to ${bot} · ${destination}${original ? " · #" + original.id : " · with quote"}`
            : "No writable destination"}
      </Hint>
      {!!writable && !loading && (
        <Composer
          target={{
            kind: "todo",
            key,
            bot,
            chatId: chat,
            message: original?.id,
            context: row.details ?? row.question,
          }}
          sent={(text) => {
            Keyboard.dismiss();
            record(text);
          }}
          onFocus={() => {}}
          onBlur={() => {}}
        />
      )}
    </View>
  );
}

function TelegramButton({ row }: { row: Todo }) {
  const c = useColors();
  const { bots } = useView({ kind: "bots.list" });
  const ask = telegramAsk(row, bots.find((b) => b.name === row.bot)?.telegram?.username);
  const [notice, setNotice] = useState("");
  if (!ask) return null;
  async function open() {
    if (!ask) return;
    // iOS cannot report whether the receiving client kept the draft.
    const copied = await Clipboard.setStringAsync(ask.draft, { ios: { localOnly: true } }).catch(() => false);
    const status = copied ? "Question copied. Paste it if the draft is empty." : "Couldn’t copy the question.";
    setNotice(status);
    try {
      await openTelegram(ask, Linking);
    } catch {
      setNotice("Couldn’t open Telegram. " + status);
    }
  }
  return (
    <>
      <Pressable
        testID="ask-telegram"
        accessibilityRole="button"
        accessibilityLabel="Ask in Telegram"
        onPress={open}
        style={({ pressed }) => [
          s.row,
          {
            minHeight: 48,
            borderRadius: 12,
            backgroundColor: pressed ? c.selected : c.tint,
            paddingHorizontal: 14,
          },
        ]}
      >
        <Label style={{ color: c.info, fontWeight: "600" }}>Ask in Telegram ↗</Label>
      </Pressable>
      <Hint>{notice || "Copies the question as a backup. You choose when to send."}</Hint>
    </>
  );
}
