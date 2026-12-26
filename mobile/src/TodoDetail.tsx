import { useEffect, useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, ScrollView, View } from "react-native";
import { flagsOf, isReadOnly, refsOf, type Chat, type ChatMessage } from "@axe-os/api-types";
import { Composer } from "./Composer";
import { Message } from "./Message";
import { RefDock } from "./RefDock";
import { referenceViews } from "./references";
import { useSession, useView } from "./session";
import { request } from "./transport";
import { closed, version, type Todo } from "./todos";
import { ago } from "./railModel";
import { Bar, Hint, Icon, Label, styles as s, useColors } from "./ui";
import type { Inbox } from "./TodoList";

type Card = {
  id: number;
  direction: string;
  text: string;
  flags?: { buttons?: string[][]; answered?: { label?: string }; closed?: string };
};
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
  const { hub, drafts } = useSession();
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
  const replies = page.messages.filter(
    (x) => x.sender === "owner" && (x.reply_to === id || flagsOf(x).press?.message === id),
  );
  const press = replies.find((x) => flagsOf(x).press?.message === id);
  const result = replies.at(-1);
  const revision = version(props.row);
  const { key, at, answer, changed } = props.row;
  useEffect(() => {
    if (!original || changed || answer || !result || Date.parse(result.at) < Date.parse(at)) return;
    drafts.record(key, {
      version: revision,
      text: flagsOf(result).press?.label || result.text || "Attachment",
      choice: press && flagsOf(press).press?.data,
    });
  }, [drafts, key, revision, result, press, original, at, answer, changed]);
  return (
    <Detail
      {...props}
      original={original}
      choice={press && flagsOf(press).press?.data}
      loading={!m && !missing && page.status !== "error"}
    />
  );
}

function Detail({
  row,
  inbox,
  now,
  chats,
  removed,
  original,
  choice,
  loading,
}: Props & { original?: ChatMessage; choice?: string; loading?: boolean }) {
  const { auth, drafts } = useSession();
  const c = useColors();
  const [card, setCard] = useState<Card>();
  const { telegram, bot, chat, key, changed } = row;
  const target = chats.find((x) => x.id === chat);
  const refs = row.refs.filter((r) => !original || !refsOf(original).includes(r));
  const views = referenceViews(useView({ kind: "refs.batch", refs }).refs);
  const record = (text: string, data?: string) =>
    drafts.record(key, {
      version: version(row),
      text: row.answer ? row.answer + "\n" + text : text,
      choice: data ?? row.choice ?? choice,
    });
  const board = inbox.data.loading;
  const revision = version(row);
  useEffect(() => {
    if (!telegram || board) return;
    const ac = new AbortController();
    void request<Card[]>(
      auth,
      `bots/${encodeURIComponent(bot)}/tg/history?before=${telegram + 1}&limit=1`,
      undefined,
      ac.signal,
    ).then((r) => {
      if (ac.signal.aborted || !r.ok || !Array.isArray(r.value)) return;
      const m = r.value[0];
      if (m?.id === telegram && m.direction === "out" && typeof m.text === "string") {
        setCard(m);
        if (!changed && (m.flags?.answered || m.flags?.closed))
          drafts.record(key, { version: revision, text: m.flags.answered?.label || "Closed on Telegram" });
      }
    });
    return () => ac.abort();
  }, [auth, telegram, bot, board, drafts, key, revision, changed]);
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
          {removed && <Label style={{ color: c.warning }}>No longer waiting · removed</Label>}
          {(!original || row.question !== original.text) && <Label>{row.question}</Label>}
          {!!row.details && <Label>{row.details}</Label>}
          <RefDock views={refs.flatMap((r) => views.get(r) ?? [])} follow={inbox.follow} />
          {!!telegram && (
            <>
              <Hint>Original on Telegram</Hint>
              {card?.id === telegram && (
                <>
                  <Label>{card.text}</Label>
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
            answered={choice ?? row.choice}
            onChoice={(data, label) => record(label, data)}
          />
        )}
        <View style={{ paddingHorizontal: 16, gap: 8 }}>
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
