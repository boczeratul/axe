import { useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { isReadOnly, type Chat } from "@axe-os/api-types";
import type { ChatMessagesSnapshot, ChatsSummarySnapshot } from "@axe-os/data-hub";
import { LiveUpdates, useSession, useView } from "./session";
import { todos, availability, group } from "./todos";

// Subscribe once per window, independent of row visibility and scroll position.
function useRecent(chats: Chat[]) {
  const { hub } = useSession();
  const ids = chats
    .filter((c) => c.last_message && !c.archived_at && !isReadOnly(c))
    .sort((a, b) => b.last_message! - a.last_message!)
    .slice(0, 24)
    .map((c) => c.id)
    .sort()
    .join(",");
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
        pages = subs.map((s) => s.snapshot);
        return () => subs.forEach((s) => s.unsubscribe());
      },
    };
  }, [hub, ids]);
  return useSyncExternalStore(store.subscribe, store.get);
}

export function useTodos(summary: ChatsSummarySnapshot) {
  const { hub, auth, drafts } = useSession();
  const live = useContext(LiveUpdates);
  const bots = useView({ kind: "bots.list" });
  const tasks = useView({ kind: "tasks.list", state: "escalated" });
  const oldest = tasks.tasks.map((t) => t.created_at).sort()[0];
  const since = oldest && Date.parse(oldest) < Date.now() - 30 * 86400000 ? oldest : "30d";
  const asks = useView({ kind: "asks.list", since });
  const pages = useRecent(summary.chats);
  const key = JSON.stringify(
    bots.bots
      .filter((b) => !b.archived && b.state === "active")
      .map((b) => b.name)
      .sort(),
  );
  const names = useMemo(() => JSON.parse(key) as string[], [key]);
  useEffect(() => (live ? hub.watchBoards(names) : undefined), [hub, names, live]);
  const boards = useSyncExternalStore(hub.subscribeBoards, hub.boardSnapshot);
  const rows = useMemo(
    () =>
      todos(
        names.flatMap((n) => boards[n]?.lines ?? []),
        tasks.tasks,
        asks.asks,
        pages.flatMap((p) => p.messages.slice(-50)),
        summary.chats,
        auth.server,
      ),
    [names, boards, tasks, asks, pages, summary.chats, auth.server],
  );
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
  return {
    ...group(rows, receipts),
    ...availability(sources, rows.length),
    refresh: () => hub.applyEvent({ type: "resync" }),
  };
}
