import type { AxeDataHub } from "@axe-os/data-hub";
import { parseFrame } from "../../desktop/src/shared/frames";
import { headers, type Credentials } from "./transport";

export type Connection = "Connecting" | "Live" | "Reconnecting" | "Revoked";
export class Live {
  private socket?: WebSocket;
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
    old?.close();
    this.hub.setConnected(false);
  }
  start() {
    if (this.revoked || this.socket) return;
    clearTimeout(this.retry);
    const { server, key } = this.auth;
    const url =
      server.replace(/^http/, "ws") + "/api/chat/ws" + (this.after === undefined ? "" : "?after=" + this.after);
    const NativeSocket = WebSocket as typeof WebSocket & {
      new (url: string, protocols: null, options: { headers: Record<string, string> }): WebSocket;
    };
    const ws = (this.socket = new NativeSocket(url, null, { headers: headers(key) }));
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
    ws.onclose = (e) => lost(e.code);
    ws.onerror = () => lost(0);
    ws.onmessage = (e) => {
      if (this.socket !== ws) return;
      heard = Date.now();
      const f = parseFrame(e.data);
      if (!f) return;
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
    // RN handles control frames natively without exposing pong events. Bound
    // silent connections too, resuming from the last delivered message.
    this.heartbeat = setInterval(() => {
      if (Date.now() - heard >= 45000) return lost(0);
      if (ws.readyState === WebSocket.OPEN)
        try {
          ws.ping();
        } catch {
          lost(0);
        }
    }, 15000);
  }
}
