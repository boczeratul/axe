import * as SecureStore from "expo-secure-store";
import type { Receipt } from "./todos";

const key = "axe.todos";
let pending = Promise.resolve();
let generation = 0;

export async function forgetAnswers() {
  generation++;
  await pending;
  await SecureStore.deleteItemAsync(key);
}

/** Answers belong to one login. A slow save cannot overtake a later one. */
export class Answers {
  private readonly generation = generation;
  private active = true;
  private ready = false;
  private receipts: Record<string, Receipt> = {};
  private listeners = new Set<() => void>();
  shared: Record<string, string> = {};
  constructor(private server: string, private principal: string) {}
  async load() {
    await pending;
    if (!this.active) return;
    const raw = await SecureStore.getItemAsync(key).catch(() => null);
    if (!this.active) return;
    if (raw) {
      try {
        const old = JSON.parse(raw);
        if (old.server === this.server && old.principal === this.principal) {
          this.shared = { ...old.shared, ...this.shared };
          this.receipts = { ...old.receipts, ...this.receipts };
          for (const listener of this.listeners) listener();
        }
      } catch { /* An unreadable record cannot establish an answer. */ }
    }
    this.ready = true;
    if (Object.keys(this.receipts).length || Object.keys(this.shared).length) this.save();
  }
  close() { this.active = false; }
  answers = () => this.receipts;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  rememberShared(id: string, source: string) {
    if (this.shared[id] === source) return;
    this.shared[id] = source;
    this.save();
  }
  record(id: string, receipt: Receipt) {
    this.receipts = { ...this.receipts, [id]: { at: new Date().toISOString(), ...receipt } };
    for (const listener of this.listeners) listener();
    this.save();
  }
  private save() {
    if (!this.ready || !this.active || this.generation !== generation) return;
    const { server, principal, shared, receipts } = this;
    const raw = JSON.stringify({ server, principal, shared, receipts });
    pending = pending.then(() => SecureStore.setItemAsync(key, raw, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY })).catch(() => {});
  }
}
