import * as SecureStore from "expo-secure-store";
import type { Credentials } from "../native";
import { empty, forStorage, restore, type CanvasState } from "./state";

export class CanvasStore {
  private state = empty;
  private listeners = new Set<() => void>();
  private pending = Promise.resolve();
  private disposed = false;
  private name: string;
  constructor(private auth: Credentials) {
    this.name = auth.id + ".canvas";
  }
  async load() {
    this.state = restore(await SecureStore.getItemAsync(this.name), this.auth.server);
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  get = () => this.state;
  set = (state: CanvasState) => {
    if (this.disposed || state === this.state) return;
    this.state = state;
    for (const fn of this.listeners) fn();
    this.pending = this.pending
      .then(async () => {
        if (!this.disposed && state === this.state)
          await SecureStore.setItemAsync(
            this.name,
            JSON.stringify({ ...forStorage(state), server: this.auth.server }),
            {
              keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
            },
          );
      })
      .catch(() => {});
  };
  async clear() {
    this.disposed = true;
    await this.pending;
    await SecureStore.deleteItemAsync(this.name);
  }
}
