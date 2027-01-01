import { actionIcons, kindIcons } from "@axe-os/tokens";
import { openSearch } from "./search";
import { Round } from "./ui/parts";
import { useIsFocused, useNavigation } from "expo-router";
import { useNavigationState } from "expo-router/react-navigation";
import { useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { BackHandler, I18nManager, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector, useCompetingGestures, usePanGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CanvasButton } from "./canvas/actions";
import { Canvas } from "./canvas/canvas";
import { useCanvasHost } from "./canvas/host";
import { back, previousChat } from "./back";
import { columns, DEFAULT, MIN, page, statusControls, STATUS_SIZE, type Column, type Split } from "./columns";
import { Handle, useDivider, type Divider } from "./divider";
import { Home } from "./home";
import { Dot } from "./ui/glyphs";
import { useAttended, useView } from "./hooks";
import { Choose, Division, EditorFocus, Pane, SideSearch, ToggleThreads, useRTLStatusBar, type Choice } from "./pane";
import { session } from "./session";
import { ThreadList } from "./thread-list";
import { store } from "./store";

/** Keep lists and editors mounted once seen. In particular a resize never changes the route. */
function Slot({ column, children }: { column?: Column; children: ReactNode }) {
  const rtlStrip = useRTLStatusBar();
  const [seen, setSeen] = useState(false);
  if (column && !seen) setSeen(true);
  if (!seen && !column) return null;
  return (
    <Pane.Provider value={column}>
      <View style={[s.slot, column && rtlStrip ? { end: column.left, width: column.width } : column ?? s.hidden]}>{children}</View>
    </Pane.Provider>
  );
}

function preference(name: keyof Split) {
  const n = Number(store.read("width." + name));
  return Number.isFinite(n) && n > 0 && (name === "list" || n < 1) ? n : DEFAULT[name];
}

/** Each wide choice replaces the previous one. Back visits just its parent, then the list. */
function useSelection(parent: number | null, inPlace: boolean, focused: boolean, dismiss?: () => void) {
  // Replace all the params together: a jump, a new bot or a draft root belongs to one choice.
  const navigation = useNavigation();
  const previous = useNavigationState((stack) => previousChat(stack, parent));
  const local = !!dismiss || (inPlace && !previous);
  const choose = useCallback((params?: Choice) => {
    navigation.dispatch({ type: "REPLACE_PARAMS", payload: { params: params ? { ...params, inline: "1" } : {} } });
  }, [navigation]);
  const leave = useCallback(() => {
    if (dismiss) dismiss();
    else if (local) choose(parent ? { id: String(parent) } : undefined);
    else back();
  }, [local, choose, parent, dismiss]);

  // A choice made in place has no stack entry for Android Back or the iOS edge swipe.
  useEffect(() => {
    if (!focused || !local) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [focused, local, leave]);
  useEffect(() => {
    if (Platform.OS === "ios") navigation.setOptions({ gestureEnabled: !local });
  }, [local, navigation]);
  const edge = usePanGesture({
    enabled: local && Platform.OS === "ios",
    disableReanimated: true,
    hitSlop: { left: 0, width: 24 },
    activeOffsetX: 12,
    failOffsetY: [-12, 12],
    onDeactivate: ({ canceled, translationX, velocityX }) => {
      if (!canceled && (translationX > 80 || velocityX > 600)) leave();
    },
  });
  return { choose, leave, edge };
}

function ThreadsButton({ id, showing, toggle }: { id: number; showing: boolean; toggle: () => void }) {
  const summary = useView({ kind: "chats.summary" });
  const unread = summary?.chats.find((chat) => chat.id === id)?.thread_summary?.unread ?? 0;
  return (
    <View>
      <Round size={STATUS_SIZE} icon={actionIcons.thread} label={unread ? `Threads, ${unread} unread` : "Threads"}
        expanded={showing} onPress={toggle} />
      {unread > 0 && <View pointerEvents="none" style={{ position: "absolute", top: 6, right: 6 }}><Dot color="accentBlue" size={7} /></View>}
    </View>
  );
}

export function Panes({ id, parent, home, inline, conversation }: {
  home: boolean;
  inline: boolean;
  id: number | null;
  parent: number | null;
  conversation: (above: boolean, visible: boolean, onBack?: () => void, picked?: number) => ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const { left, right, bottom } = useSafeAreaInsets();
  const fold = useContext(Division);
  const focused = useIsFocused();
  const attended = useAttended() && focused;
  // One list and at most one pick above the route. Resizing only moves their slots.
  const [browse, setBrowse] = useState<"list" | number>();
  const showing = browse === "list";
  const picked = typeof browse === "number" ? browse : undefined;
  const dismiss = useCallback(() => {
    Keyboard.dismiss();
    setBrowse((value) => typeof value === "number" ? "list" : undefined);
  }, []);
  const [editing, setEditing] = useState<number | null>(null);
  const [hover, setHover] = useState<keyof Split>();
  const [drag, setDrag] = useState<Partial<Split>>({});
  const [saved, setSaved] = useState(() => ({ list: preference("list"), thread: preference("thread") }));
  useEffect(() => {
    if (focused) setSaved({ list: preference("list"), thread: preference("thread") });
  }, [focused]);
  const room = width - left - right;
  const { open, close, viewer, resizing, editor, toggle } = useCanvasHost(home, left, room, fold, editing);
  const toggleThreads = useCallback(() => {
    Keyboard.dismiss();
    if (open && !open.writing) {
      session.canvas.hide();
      setBrowse("list");
      return;
    }
    setBrowse((value) => value === "list" ? undefined : "list");
  }, [open]);
  const layout = columns(left, room, !!parent || !!browse, { ...saved, ...drag }, fold);
  const { list, chat, replies, listMax, threadMax } = open ? { ...layout, list: undefined, replies: undefined, listMax: 0, threadMax: 0 } : layout;
  const rail = open ? (id === null ? open.writing : undefined) : list ?? (id === null ? chat : undefined);
  // A chat always occupies the same slot, even when it becomes the parent.
  const chatId = parent ?? id;
  const controls = statusControls(fold, width, height - bottom, right, !!chatId);
  const target = open ? open.writing : replies ?? chat;
  const primary = browse ? !!replies : !parent || !!replies || editor === parent;
  const main = id !== null && primary ? (open ? open.writing : chat) : undefined;
  const side = parent && (browse ? picked === id : !primary || replies) ? target : undefined;
  const viewing = main ? chatId ?? 0 : 0;
  const current = side ? id ?? 0 : target ? picked ?? 0 : 0;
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

  // On folding, an inline thread still belongs to this page. New chats use the phone stack.
  const split = !!list || (id !== null && width - left - right >= 2 * MIN) || (!!parent && inline);
  const inPlace = id !== null && (home || (!!parent && (inline || !!replies)));
  const { choose: select, leave, edge } = useSelection(parent, inPlace, focused, open && !open.writing ? close : browse ? dismiss : open ? close : undefined);
  const choose = useCallback((params: Choice) => {
    setBrowse(undefined);
    select(params);
  }, [select]);
  const gestures = useCompetingGestures(useDivider(bots), useDivider(thread), useDivider(viewer), edge);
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
        <CanvasButton.Provider value={controls || open ? undefined : toggle}>
          <Choose.Provider value={split || browse ? choose : undefined}>
            <Slot column={rail}><SideSearch.Provider value={!!controls}><Home selected={list ? id ?? 0 : undefined} visible={!!rail} /></SideSearch.Provider></Slot>
            {/* A thread opened with the keyboard already up misses the show event. */}
            <SideSearch.Provider value={!!controls || !!rail}>
              <ToggleThreads.Provider value={toggleThreads}>
                <KeyboardAvoidingView behavior="padding" style={s.fill} pointerEvents="box-none">
                  <View style={s.fill} pointerEvents="box-none">
                    <Slot column={main}>
                      <EditorFocus.Provider value={(on) => setEditing(on ? chatId : null)}>
                        {id !== null && conversation(!!parent, !!main && attended, browse ? undefined : open || !parent ? leave : replies ? undefined : Keyboard.dismiss)}
                      </EditorFocus.Provider>
                    </Slot>
                    <Slot column={side}>{!!parent && conversation(false, !!side && attended, leave)}</Slot>
                    {picked && picked !== id && <Slot column={target}>{conversation(false, !!target && attended, leave, picked)}</Slot>}
                  </View>
                </KeyboardAvoidingView>
              </ToggleThreads.Provider>
              {browse && chatId && <Slot column={showing ? target : undefined}><ThreadList id={chatId} onBack={leave} onPick={(thread) => { Keyboard.dismiss(); setBrowse(thread); }} /></Slot>}
            </SideSearch.Provider>
          </Choose.Provider>
        </CanvasButton.Provider>
        {open && attended && (
          <Pane.Provider value={open.canvas}>
            <Canvas column={open.canvas} back={close} />
          </Pane.Provider>
        )}
        <Handle divider={viewer} active={resizing} />
        {controls && focused && (
          <View style={[{ position: "absolute", gap: 8, top: controls.top }, I18nManager.isRTL ? { start: controls.right } : { end: controls.right }]}>
            {!!chatId && <ThreadsButton id={chatId} showing={showing && !!target} toggle={toggleThreads} />}
            <Round size={STATUS_SIZE} icon={kindIcons.widget} label="Canvas" onPress={toggle} />
            <Round size={STATUS_SIZE} icon={actionIcons.search} label="Search chats and widgets" onPress={openSearch} />
          </View>
        )}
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
