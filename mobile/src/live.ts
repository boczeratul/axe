import type { AxeDataHub } from "@axe-os/data-hub";
import { parseFrame } from "../../desktop/src/shared/frames";
import { native, type Credentials } from "./native";

export type Connection = "Connecting" | "Live" | "Reconnecting" | "Revoked";
export class Live {
  private socket?: object;
  private retry?: ReturnType<typeof setTimeout>;
  private heartbeat?: ReturnType<typeof setInterval>;
  private after?: number;
  private attempts = 0;
  private revoked = false;
  constructor(
    private auth: Credentials,
    private hub: AxeDataHub,
    private report: (state: Connection) => void,
  ) {}
  pause() {
    clearTimeout(this.retry);
    clearInterval(this.heartbeat);
    const old = this.socket;
    this.socket = undefined;
    if (old) void native.closeSocket(this.auth.id).catch(() => {});
    this.hub.setConnected(false);
  }
  start() {
    if (this.revoked || this.socket) return;
    clearTimeout(this.retry);
    const ws = (this.socket = {});
    let heard = Date.now();
    const lost = (code: number) => {
      if (ws !== this.socket) return;
      this.pause();
      if (code === 4004) {
        this.revoked = true;
        this.report("Revoked");
        return;
      }
      this.report("Reconnecting");
      this.retry = setTimeout(() => this.start(), code === 4000 ? 0 : Math.min(15000, 500 * 2 ** this.attempts++));
    };
    const message = (data: string) => {
      if (this.socket !== ws) return;
      heard = Date.now();
      const f = parseFrame(data);
      if (!f) return;
      // refs.batch has no topic mapping. Refresh only subscribed entries,
      // using the hub's debounce and request batching across all panes.
      if (
        (f.type === "topics_changed" &&
          f.topics.some((t) => /^(\*|tasks|bots?|docs|blobs|goals|services|tunnels)(:|$)/.test(t))) ||
        [
          "message",
          "message_updated",
          "message_deleted",
          "chat_changed",
          "chat_removed",
          "context_state_changed",
        ].includes(f.type)
      )
        this.hub.touch("refs", { force: true });
      switch (f.type) {
        case "hello":
          this.hub.setPrincipal(f.principal);
          // A replay can still be in flight. Never skip it by adopting hello.last on reconnect.
          this.after ??= f.last;
          break;
        case "ready":
          this.after = Math.max(this.after ?? 0, f.last);
          this.attempts = 0;
          this.hub.setConnected(true);
          this.hub.applyEvent({ type: "resync" });
          this.report("Live");
          break;
        case "message":
          this.after = Math.max(this.after ?? 0, f.message.id);
          this.hub.applyEvent(f);
          break;
        case "message_updated":
        case "message_deleted":
        case "chat_changed":
        case "chat_removed":
        case "thread_created":
        case "read_cursor_updated":
        case "context_state_changed":
        case "topics_changed":
          this.hub.applyEvent(f);
      }
    };
    const id = this.auth.id;
    void (async () => {
      await native.openSocket(id, this.after);
      while (this.socket === ws) {
        const frame = await native.receive(id);
        if (frame.text === undefined) return lost(Number(frame.code));
        message(frame.text);
      }
    })().catch(() => lost(0));
    this.heartbeat = setInterval(() => {
      if (Date.now() - heard >= 45000) return lost(0);
      void native.ping(id).catch(() => lost(0));
    }, 15000);
  }
}
