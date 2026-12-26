import { AxeDataHub, TOPIC_PACE_MS, type HubEvent } from "@axe-os/data-hub";
import type { Board } from "../../web/lib/api";
import { request, transport, type Credentials } from "./transport";
import type { Decision } from "./todos";

type Boards = Record<string, { status: "loading" | "ready" | "error"; lines: Decision[] }>;

// Board topics carry numeric bot IDs, but bots.list only exposes names.
// Coalesce bursts and refresh the active set with at most four reads in flight.
export class MobileHub extends AxeDataHub {
  private names: string[] = [];
  private boards: Boards = {};
  private listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private running = false;
  private dirty = false;
  private next = 0;
  constructor(private auth: Credentials) {
    super({ transport: transport(auth) });
  }
  boardSnapshot = () => this.boards;
  subscribeBoards = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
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
    for (const fn of this.listeners) fn();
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
          const r = await request<Board>(this.auth, "bots/" + encodeURIComponent(bot) + "/board");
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
      for (const fn of this.listeners) fn();
    }
    if (this.dirty) this.invalidate();
  }
}
