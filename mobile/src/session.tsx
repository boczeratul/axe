import type { Receipt } from "./todos";
import { MobileHub } from "./TodoHub";
import { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import { AxeDataHub, type ViewSpec } from "@axe-os/data-hub";
import * as SecureStore from "expo-secure-store";
import { randomUUID } from "expo-crypto";
import { type Credentials } from "./transport";
import { CanvasStore } from "./canvas/store";
import { blank, draftId, submit, type Draft, type ReplyTarget } from "./model";

// Keep in-flight work above the panes so switching threads cannot lose a
// failed send or accidentally assign its completion to another conversation.
export class Drafts {
  private values: Record<string, Draft> = {};
  private listeners = new Set<() => void>();
  shared: Record<string, string> = {};
  rememberShared(key: string, source: string) {
    if (this.shared[key] === source) return;
    this.shared[key] = source;
    this.flush();
  }
  private receipts: Record<string, Receipt> = {};
  answers = () => this.receipts;
  record(key: string, receipt: Receipt) {
    this.receipts = { ...this.receipts, [key]: { at: new Date().toISOString(), ...receipt } };
    for (const listener of this.listeners) listener();
    this.flush();
  }
  private pending = Promise.resolve();
  private disposed = false;
  private timer?: ReturnType<typeof setTimeout>;
  constructor(private name: string) {}
  async restore() {
    const raw = await SecureStore.getItemAsync(this.name);
    if (raw) {
      const { _answers, _shared, ...values } = JSON.parse(raw);
      this.shared = _shared ?? {};
      this.receipts = _answers ?? {};
      this.values = values;
    }
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  get = (id: string) => this.values[id] ?? blank;
  set(id: string, d: Draft) {
    if (d === blank) delete this.values[id];
    else this.values[id] = d;
    for (const listener of this.listeners) listener();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 250);
  }
  flush() {
    if (this.disposed) return;
    clearTimeout(this.timer);
    const raw = JSON.stringify({ ...this.values, _answers: this.receipts, _shared: this.shared }, (key, v) =>
      key === "busy" ? undefined : v,
    );
    this.pending = this.pending.then(() => SecureStore.setItemAsync(this.name, raw)).catch(() => {});
  }
  async clear() {
    this.disposed = true;
    clearTimeout(this.timer);
    await this.pending;
    await SecureStore.deleteItemAsync(this.name);
  }
  async send(hub: AxeDataHub, target: ReplyTarget) {
    const id = draftId(target);
    const d = this.get(id);
    if (d.busy || (!d.text.trim() && !d.attachments.length)) return;
    const key = d.key ?? randomUUID();
    this.set(id, { ...d, busy: true, key, error: undefined });
    this.flush();
    const result = await submit(hub, target, d, key);
    this.set(id, result.ok ? blank : { ...d, key, error: result.error, busy: false });
    this.flush();
    return result.ok ? result.value : null;
  }
}
export function createSession(auth: Credentials, name: string) {
  return {
    auth,
    canvas: new CanvasStore(auth),
    hub: new MobileHub(auth),
    drafts: new Drafts(name),
  };
}
export type Session = ReturnType<typeof createSession>;
export const LiveUpdates = createContext(false);
export const Context = createContext<Session | null>(null);
export function useSession() {
  return useContext(Context)!;
}

export function useView<S extends ViewSpec>(spec: S) {
  const { hub } = useSession();
  // Reuse the subscription across renders even when the caller uses a literal.
  const encoded = JSON.stringify(spec);
  const store = useMemo(() => {
    const view = JSON.parse(encoded) as S;
    let snapshot = hub.snapshot(view);
    return {
      get: () => snapshot,
      subscribe: (notify: () => void) => {
        const sub = hub.subscribe(view, (next) => {
          snapshot = next;
          notify();
        });
        snapshot = sub.snapshot;
        return sub.unsubscribe;
      },
    };
  }, [encoded, hub]);
  return useSyncExternalStore(store.subscribe, store.get);
}
export function useDraft(target: ReplyTarget) {
  const { drafts } = useSession();
  const id = draftId(target);
  return useSyncExternalStore(drafts.subscribe, () => drafts.get(id));
}
