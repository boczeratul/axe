import * as SecureStore from "expo-secure-store";
import { edit, empty, place, restore, without, type Filters, type Layout } from "./state";

const key = "axe.canvas";
const keep = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

/** One layout per connection. Only the route showing it and its picker are transient. */
export class CanvasStore {
  private server = "";
  private layout = empty;
  private host = { route: "", picking: false };
  private removed = new Set<string>();
  private pending = Promise.resolve();
  private listeners = new Set<() => void>();
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  get = () => this.layout;
  showing = () => this.host;
  private notify() {
    for (const fn of this.listeners) fn();
  }

  async load(server: string) {
    this.server = server;
    this.removed.clear();
    this.host = { route: "", picking: false };
    const raw = await SecureStore.getItemAsync(key).catch(() => null);
    if (this.server !== server) return;
    this.layout = restore(raw, server);
    this.notify();
  }

  async clear() {
    this.server = "";
    this.layout = empty;
    this.removed.clear();
    this.hide();
    await this.pending;
    await SecureStore.deleteItemAsync(key);
  }

  show(route: string, target?: string, newTab = false) {
    if (!this.server) return;
    this.host = { route, picking: false };
    if (target) this.set(place(this.layout, target, newTab));
    else this.notify();
  }
  hide = () => {
    this.host = { route: "", picking: false };
    this.notify();
  };
  pick = (picking: boolean) => {
    this.host = { ...this.host, picking };
    this.notify();
  };

  filters = (id: string, patch: Filters) => {
    const tab = this.layout.tabs[this.layout.active];
    if (!tab?.panes.some((p) => p.id === id)) return;
    this.set(edit(this.layout, { panes: tab.panes.map((p) => p.id === id ? { ...p, filters: { ...p.filters, ...patch } } : p) }));
  };

  /** Keep the explanation on screen. A republished widget can come back before dismissal. */
  missing(target: string, gone: boolean) {
    if (this.removed.has(target) === gone) return;
    if (gone) this.removed.add(target);
    else this.removed.delete(target);
    this.set(this.layout);
  }

  set(layout: Layout) {
    if (!this.server) return;
    this.layout = layout;
    this.notify();
    this.pending = this.pending.then(async () => {
      if (!this.server || this.layout !== layout) return;
      const saved = without(layout, (p) => this.removed.has(p.target));
      await SecureStore.setItemAsync(key, JSON.stringify({ ...saved, server: this.server }), keep);
    }).catch(() => { /* Keep working in memory when storage is unavailable. */ });
  }
}
