import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { isReadOnly, type Chat } from "@axe-os/api-types";
import type { ChatMessagesSnapshot } from "@axe-os/data-hub";
import { useAttended, useSession, useView } from "./hooks";
import { session } from "./session";
import { Answers } from "./answers";
import { todos, availability, group, sameQuestion, source, version, type Todo, type Card } from "./todos";

import { usePathname } from "expo-router";
import { readCards } from "./TodoHub";

// Subscribe once per window, independent of row visibility and scroll position.
function useRecent(chats: Chat[], linked: Todo[], live: boolean) {
  const { hub } = session;
  const recent = chats
    .filter((c) => c.last_message && !c.archived_at && !isReadOnly(c))
    .sort((a, b) => b.last_message! - a.last_message!)
    .slice(0, 24)
    .map((c) => c.id);
  const targets = new Map<number, number>();
  for (const r of linked)
    if (r.chat && r.message) targets.set(r.chat, Math.min(targets.get(r.chat) ?? Infinity, r.message));
  const ids = [...new Set([...recent, ...targets.keys()])].sort().join(",");
  const store = useMemo(() => {
    const specs = ids
      ? ids.split(",").map((id) => ({ kind: "chat.messages" as const, chatId: Number(id), limit: 50 }))
      : [];
    let pages: ChatMessagesSnapshot[] = specs.map((spec) => hub.snapshot(spec));
    return {
      get: () => pages,
      subscribe: (notify: () => void) => {
        const subs = specs.map((spec, i) =>
          hub.subscribe(spec, (page) => {
            pages = pages.slice();
            pages[i] = page;
            notify();
          }),
        );
        if (!live) subs.forEach((s) => s.setPaused(true));
        pages = subs.map((s) => s.snapshot);
        return () => subs.forEach((s) => s.unsubscribe());
      },
    };
  }, [hub, ids, live]);
  const pages = useSyncExternalStore(store.subscribe, store.get);
  // Fetch through the oldest linked question once per ready chat. Include
  // intervening replies, but don't turn unrelated old buttons into new todos.
  const needed = JSON.stringify(
    pages.flatMap((p) => {
      const id = targets.get(p.chatId);
      return id && p.status === "ready" && p.messages.length && p.messages[0].id > id ? [[p.chatId, id]] : [];
    }),
  );
  useEffect(() => {
    for (const [chatId, targetId] of JSON.parse(needed))
      void hub.action({ type: "loadMessagesUntil", chatId, targetId, limit: 200 });
  }, [hub, needed]);
  return pages;
}

export function useQuestions(server: string, principal: string) {
  const { hub } = session;
  const { conn } = useSession();
  const path = usePathname();
  const live = useAttended() && !!server && conn.status === "connected" &&
    (path === "/" || path === "/todos" || path === "/question" || path.startsWith("/chat/"));
  const drafts = useMemo(() => new Answers(server, principal), [server, principal]);
  useEffect(() => {
    if (server) void drafts.load();
    return () => drafts.close();
  }, [drafts, server]);
  const summary = useView({ kind: "chats.summary" }, live) ?? hub.snapshot({ kind: "chats.summary" });
  const bots = useView({ kind: "bots.list" }, live) ?? hub.snapshot({ kind: "bots.list" });
  const escalated = { kind: "tasks.list", state: "escalated" } as const;
  const tasks = useView(escalated, live) ?? hub.snapshot(escalated);
  const oldest = tasks.tasks.map((t) => t.created_at).sort()[0];
  const since = oldest && Date.parse(oldest) < Date.now() - 30 * 86400000 ? oldest : "30d";
  const query = { kind: "asks.list", since } as const;
  const asks = useView(query, live) ?? hub.snapshot(query);

  const key = JSON.stringify(
    bots.bots
      .filter((b) => !b.archived && b.state === "active")
      .map((b) => b.name)
      .sort(),
  );
  const names = useMemo(() => JSON.parse(key) as string[], [key]);
  useEffect(() => (live ? hub.watchBoards(names) : undefined), [hub, names, live]);
  const boards = useSyncExternalStore(hub.subscribeBoards, hub.boardSnapshot);
  const lines = useMemo(() => names.flatMap((n) => boards[n]?.lines ?? []), [names, boards]);
  const linked = useMemo(
    () => todos(lines, tasks.tasks, asks.asks, [], summary.chats, server),
    [lines, tasks, asks, summary.chats, server],
  );
  const pages = useRecent(summary.chats, linked, live);
  const [cards, setCards] = useState<Card[]>([]);
  const cardIds = JSON.stringify(linked.filter((r) => r.telegram).map(({ bot, telegram }) => ({ bot, telegram })));
  useEffect(() => {
    if (!live || cardIds === "[]" || Object.values(boards).some((b) => b.status === "loading")) return;
    const ac = new AbortController();
    void readCards(hub.serverLink, JSON.parse(cardIds), ac.signal).then((result) => {
      if (!ac.signal.aborted) setCards(result);
    });
    return () => ac.abort();
  }, [hub, live, boards, cardIds]);
  const shared = drafts.shared;
  const rows = useMemo(() => {
    const ids = new Set(linked.map((r) => r.message));
    const messages = pages.flatMap((p) =>
      p.messages.filter((m, i) => i >= p.messages.length - 50 || ids.has(m.id) || m.sender === "owner"),
    );
    return todos(lines, tasks.tasks, asks.asks, messages, summary.chats, server, cards, shared);
  }, [linked, pages, lines, tasks, asks, summary.chats, server, cards, shared]);
  const sources: Record<string, { status: string }> = {
    Chats: summary,
    Bots: bots,
    Escalations: tasks,
    Questions: asks,
  };
  if (!live) sources.Connection = { status: "error" };
  for (const n of names) sources[n + " board"] = boards[n] ?? { status: "loading" };
  for (const p of pages) sources["Chat " + p.chatId] = p;
  const receipts = useSyncExternalStore(drafts.subscribe, drafts.answers);
  const grouped = useMemo(() => group(rows, receipts), [rows, receipts]);
  useEffect(() => {
    for (const r of grouped.all) {
      if (r.shared) drafts.rememberShared(r.key, source(r)!);
      if (r.board && r.answer && (!receipts[r.key] || !sameQuestion(r, receipts[r.key])))
        drafts.record(r.key, {
          version: version(r),
          text: r.answer,
          choice: r.choice,
          at: r.answeredAt ?? new Date().toISOString(),
        });
    }
  }, [drafts, grouped.all, receipts]);
  return {
    ...grouped, drafts, chats: summary.chats, pages,
    ...availability(sources, grouped.count),
    refresh: () => hub.applyEvent({ type: "resync" }),
  };
}

export const Questions = createContext<ReturnType<typeof useQuestions> | null>(null);
export const useTodos = () => useContext(Questions);
