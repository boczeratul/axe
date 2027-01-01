import { useIsFocused } from "expo-router";
import { useContext, useEffect, useState, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector, useCompetingGestures } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { columns, DEFAULT, MIN, page, type Column, type Split } from "./columns";
import { Handle, useDivider, type Divider } from "./divider";
import { Home } from "./home";
import { useAttended } from "./hooks";
import { Division, EditorFocus, Pane } from "./pane";
import { session } from "./session";
import { store } from "./store";

/** Keep lists and editors mounted once seen. In particular a resize never changes the route. */
function Slot({ column, children }: { column?: Column; children: ReactNode }) {
  const [seen, setSeen] = useState(false);
  if (column && !seen) setSeen(true);
  if (!seen && !column) return null;
  return (
    <Pane.Provider value={column}>
      <View style={[s.slot, column ?? s.hidden]}>{children}</View>
    </Pane.Provider>
  );
}

function preference(name: keyof Split) {
  const n = Number(store.read("width." + name));
  return Number.isFinite(n) && n > 0 && (name === "list" || n < 1) ? n : DEFAULT[name];
}

export function Panes({ id, parent, conversation }: {
  id: number;
  parent: number | null;
  conversation: (which: "parent" | "editing" | "selected", visible: boolean) => ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const fold = useContext(Division);
  const focused = useIsFocused();
  const attended = useAttended() && focused;
  const [editing, setEditing] = useState(false);
  const [hover, setHover] = useState<keyof Split>();
  const [drag, setDrag] = useState<Partial<Split>>({});
  const [saved, setSaved] = useState(() => ({ list: preference("list"), thread: preference("thread") }));
  useEffect(() => {
    if (focused) setSaved({ list: preference("list"), thread: preference("thread") });
  }, [focused]);
  const { list, chat, replies, listMax, threadMax } = columns(left, width - left - right, !!parent, { ...saved, ...drag }, fold);
  // When the chat's box owns the keyboard as the window narrows, leave it in sight.
  const main = replies || (parent && editing) ? chat : undefined;
  const selected = replies ?? (main ? undefined : chat);
  const viewing = main && parent ? parent : 0;
  const current = selected ? id : 0;
  useEffect(() => {
    if (!attended) return;
    session.hub.setViewing([viewing, current].filter(Boolean));
    return () => session.hub.setViewing([]);
  }, [attended, viewing, current]);

  const change = (name: keyof Split, size: number | null, save: boolean) => {
    const value = size === null ? DEFAULT[name] : name === "thread" ? size / (threadMax + MIN) : size;
    setDrag(save || size === null ? {} : { [name]: value });
    if (save) {
      store.write("width." + name, String(value));
      setSaved({ ...saved, [name]: value });
    }
  };
  const bots: Divider = { label: "Bots list width", x: chat.left, size: list?.width ?? 0, max: listMax, change: (n, keep) => change("list", n, keep) };
  const thread: Divider = { label: "Thread width", x: replies?.left ?? 0, size: replies?.width ?? 0, max: threadMax, right: true, change: (n, keep) => change("thread", n, keep) };
  const gestures = useCompetingGestures(useDivider(bots), useDivider(thread));
  const over = (x: number, d: Divider) => d.max && Math.abs(x - d.x) <= 22;
  return (
    <GestureDetector gesture={gestures}>
      <View
        style={[s.fill, fold && fold.width > fold.height && page(width, height, fold)]}
        onPointerMove={({ nativeEvent: { pointerType, pageX } }) => {
          if (pointerType === "mouse") setHover(over(pageX, bots) ? "list" : over(pageX, thread) ? "thread" : undefined);
        }}
        onPointerLeave={() => setHover(undefined)}
      >
        <Slot column={list}><Home selected={parent ?? id} visible={!!list} /></Slot>
        <Slot column={main}>
          <EditorFocus.Provider value={setEditing}>{conversation(replies ? "parent" : "editing", !!main && attended)}</EditorFocus.Provider>
        </Slot>
        <Slot column={selected}>{conversation("selected", !!selected && attended)}</Slot>
        <Handle divider={bots} active={!!drag.list || hover === "list"} />
        <Handle divider={thread} active={!!drag.thread || hover === "thread"} />
      </View>
    </GestureDetector>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  slot: { position: "absolute", top: 0, bottom: 0, overflow: "hidden" },
  hidden: { display: "none" },
});
