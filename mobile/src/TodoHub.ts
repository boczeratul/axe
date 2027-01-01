import { AxeDataHub, TOPIC_PACE_MS, type HubEvent } from "@axe-os/data-hub";
import type { Board } from "../../web/lib/api";
import type { ServerLink } from "@axe-os/client-core";
import type { Card, Decision, Todo } from "./todos";

type Boards = Record<string, { status: "loading" | "ready" | "error"; lines: Decision[] }>;

// Board topics carry numeric bot IDs, but bots.list only exposes names.
// Coalesce bursts and refresh the active set with at most four reads in flight.
export class MobileHub extends AxeDataHub {
  private names: string[] = [];
  private boards: Boards = {};
  private boardListeners = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private running = false;
  private dirty = false;
  private next = 0;
  constructor(readonly serverLink: ServerLink) {
    super({ transport: serverLink, connected: false });
  }
  override reset() {
    super.reset();
    this.names = [];
    this.boards = {};
    clearTimeout(this.timer);
    this.timer = undefined;
    this.dirty = false;
  }
  boardSnapshot = () => this.boards;
  subscribeBoards = (fn: () => void) => {
    this.boardListeners.add(fn);
    return () => {
      this.boardListeners.delete(fn);
    };
  };
  watchBoards(names: string[]) {
    this.names = names;
    this.invalidate();
    return () => {
      this.names = [];
      clearTimeout(this.timer);
      this.timer = undefined;
    };
  }
  override applyEvent(event: HubEvent) {
    super.applyEvent(event);
    if (
      event.type === "resync" ||
      (event.type === "topics_changed" && event.topics.some((t) => /^(\*|bots?|bot:\d+)$/.test(t)))
    )
      this.invalidate();
  }
  private invalidate() {
    if (!this.names.length) return;
    this.dirty = true;
    if (this.running || this.timer) return;
    this.boards = Object.fromEntries(
      this.names.map((n) => [n, { status: "loading", lines: this.boards[n]?.lines ?? [] }]),
    );
    for (const fn of this.boardListeners) fn();
    this.timer = setTimeout(() => void this.readBoards(), Math.max(0, this.next - Date.now()));
  }
  private async readBoards() {
    this.timer = undefined;
    this.next = Date.now() + TOPIC_PACE_MS;
    this.running = true;
    this.dirty = false;
    const names = this.names;
    const result: Boards = {};
    for (let i = 0; i < names.length && names === this.names; i += 4) {
      await Promise.all(
        names.slice(i, i + 4).map(async (bot) => {
          const r = await this.serverLink.request<Board>("GET", "/api/bots/" + encodeURIComponent(bot) + "/board");
          const sections = r.ok ? r.value?.sections : null;
          const decide = Array.isArray(sections) ? sections.find((s) => s?.key === "decide") : null;
          if (
            !r.ok ||
            !sections ||
            decide === null ||
            (r.value.decide > 0 && !decide) ||
            (decide &&
              (!Array.isArray(decide.lines) ||
                decide.lines.some((l) => !l || typeof l.text !== "string" || !Number.isFinite(l.since))))
          ) {
            result[bot] = { status: "error", lines: [] };
            return;
          }
          result[bot] = {
            status: "ready",
            lines: (decide?.lines ?? [])
              .filter((l) => l.kind === "item" && l.state === "open")
              .map((l) => ({ ...l, bot })),
          };
        }),
      );
    }
    this.running = false;
    if (names === this.names) {
      this.boards = result;
      for (const fn of this.boardListeners) fn();
    }
    if (this.dirty) this.invalidate();
  }
}

// A single history window can cover nearby IDs, even if other bots
// occupy some of the intervening slots. Never send a request per row.
export async function readCards(link: ServerLink, rows: Pick<Todo, "bot" | "telegram">[], signal: AbortSignal) {
  const cards: Card[] = [];
  const bots = new Set(rows.filter((r) => r.telegram).map((r) => r.bot));
  for (const bot of bots) {
    const ids = rows.filter((r) => r.bot === bot && r.telegram).map((r) => r.telegram!);
    while (ids.length && !signal.aborted) {
      const end = Math.max(...ids);
      const start = Math.min(...ids.filter((id) => end - id < 100));
      const r = await link.request<Card[]>(
        "GET",
        `/api/bots/${encodeURIComponent(bot)}/tg/history?before=${end + 1}&limit=${end - start + 1}`,
        undefined,
        signal,
      );
      if (r.ok && Array.isArray(r.value)) {
        for (const m of r.value) {
          if (ids.includes(m?.id) && m.direction === "out" && typeof m.text === "string")
            cards.push({ ...m, bot });
        }
      }
      for (let i = ids.length - 1; i >= 0; i--) if (ids[i] >= start) ids.splice(i, 1);
    }
  }
  return cards;
}
