import { useRoute } from "expo-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Keyboard } from "react-native";
import type { Fold } from "../columns";
import type { Divider } from "../divider";
import { session } from "../session";
import { beside } from "./layout";

const store = session.canvas;

function close() {
  if (store.showing().picking && store.get().tabs.length) store.pick(false);
  else store.hide();
}

/** Only the conversation that opened Canvas gives up space for it. */
export function useCanvasHost(home: boolean, left: number, room: number, fold: Fold | undefined, editing: number | null) {
  const { key } = useRoute();
  const host = useSyncExternalStore(store.subscribe, store.showing);
  const share = useSyncExternalStore(store.subscribe, () => store.get().width);
  const [drag, resize] = useState<number>();
  const showing = host.route === key || (home && host.route === "home");
  const layout = beside(left, room, fold, drag ?? share);
  const open = showing ? layout : undefined;
  // Taking focus in the picker can blur the editor. Keep its slot until Canvas closes.
  const [writing, setWriting] = useState<number | null>();
  if (showing && writing === undefined) setWriting(editing);
  if (!showing && writing !== undefined) setWriting(undefined);
  const page = showing && !open?.writing;
  useEffect(() => { if (page) Keyboard.dismiss(); }, [page]);

  const viewer: Divider = {
    label: "Canvas width", x: layout.canvas.left, size: layout.canvas.width, max: layout.max, right: true,
    change: (n, keep) => {
      const width = n === null ? undefined : n / room;
      resize(keep ? undefined : width);
      if (keep) store.set({ ...store.get(), width });
    },
  };
  return { layout, open, close, viewer, resizing: drag !== undefined, editor: showing ? writing : editing, toggle: showing ? close : () => store.show(key) };
}
