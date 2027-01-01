import { actionIcons, kindIcons } from "@axe-os/tokens";
import { openSearch } from "./search";
import { Round } from "./ui/parts";
import { useIsFocused, useNavigation } from "expo-router";
import { useNavigationState } from "expo-router/react-navigation";
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { BackHandler, I18nManager, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler";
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
import { chatFrame, useReducedMotion, usePaneLayer } from "./thread-motion";
import { useTheme } from "./theme";
import { ThreadList } from "./thread-list";
import { store } from "./store";

/** Keep lists and editors mounted once seen. In particular a resize never changes the route. */
function Slot({ column, children, inactive, layer, resize, aboveList }: {
  column?: Column;
  children: ReactNode;
  inactive?: boolean;
  layer?: ReturnType<typeof usePaneLayer>;
  resize?: ReturnType<typeof useAnimatedStyle<ReturnType<typeof chatFrame>>>;
  aboveList?: boolean;
}) {
  const theme = useTheme();
  const [seen, setSeen] = useState(false);
  if (column && !seen) setSeen(true);
  if (!seen && !column) return null;
  const position = column && { start: column.left, width: column.width };
  return (
    <Pane.Provider value={column}>
      <Animated.View
        pointerEvents={inactive ? "none" : "auto"}
        accessibilityElementsHidden={inactive}
        importantForAccessibility={inactive ? "no-hide-descendants" : "auto"}
        style={[s.slot, column ? resize ?? position : s.hidden, aboveList && s.front]}
      >
        <Animated.View style={[s.fill, { backgroundColor: theme.bg }, column && layer?.style]}>
          {children}
        </Animated.View>
      </Animated.View>
    </Pane.Provider>
  );
}

function preference(name: keyof Split) {
  const n = Number(store.read("width." + name));
  return Number.isFinite(n) && n > 0 && (name === "list" || n < 1) ? n : DEFAULT[name];
}

/** Each wide choice replaces the previous one. Reuse a parent already on the stack. */
function useSelection(parent: number | null, inPlace: boolean, focused: boolean, dismiss?: (toChat: () => void) => void) {
  // Replace all the params together: a jump, a new bot or a draft root belongs to one choice.
  const navigation = useNavigation();
  const previous = useNavigationState((stack) => previousChat(stack, parent));
  const local = !!dismiss || (inPlace && !previous);
  const choose = useCallback((params?: Choice) => {
    navigation.dispatch({ type: "REPLACE_PARAMS", payload: { params: params ? { ...params, inline: "1" } : {} } });
  }, [navigation]);
  const toChat = useCallback(() => {
    if (previous || !inPlace) back();
    else choose(parent ? { id: String(parent) } : undefined);
  }, [previous, inPlace, choose, parent]);
  const leave = useCallback(() => {
    Keyboard.dismiss();
    if (dismiss) dismiss(toChat);
    else toChat();
  }, [toChat, dismiss]);

  // A choice made in place has no stack entry for Android Back or the iOS edge swipe.
  useEffect(() => {
    if (!focused || !local) return;
    // On a cold link the router installs its own handler later in this commit.
    let active = true;
    let sub: ReturnType<typeof BackHandler.addEventListener> | undefined;
    void Promise.resolve().then(() => {
      if (active) sub = BackHandler.addEventListener("hardwareBackPress", () => {
        leave();
        return true;
      });
    });
    return () => { active = false; sub?.remove(); };
  }, [focused, local, leave]);
  useEffect(() => {
    if (Platform.OS === "ios") navigation.setOptions({ gestureEnabled: !local });
  }, [local, navigation]);
  const edge = usePanGesture({
    enabled: local && Platform.OS === "ios",
    disableReanimated: true,
    hitSlop: I18nManager.isRTL ? { right: 0, width: 24 } : { left: 0, width: 24 },
    activeOffsetX: I18nManager.isRTL ? -12 : 12,
    failOffsetY: [-12, 12],
    onDeactivate: ({ canceled, translationX, velocityX }) => {
      const direction = I18nManager.isRTL ? -1 : 1;
      if (!canceled && (direction * translationX > 80 || direction * velocityX > 600)) leave();
    },
  });
  const exit = useCallback(() => {
    Keyboard.dismiss();
    // Unfolding can put a pushed parent and its thread on the same page.
    const stack = navigation.getState();
    if (stack?.routes[stack.index].name === "index") choose();
    else if (previous && stack?.routes[stack.index - 1].name === "index") {
      navigation.dispatch({ type: "REPLACE_PARAMS", source: previous, payload: { params: {} } });
      back();
    } else if (previous) navigation.dispatch({ type: "POP", payload: { count: 2 } });
    else back();
  }, [navigation, previous, choose]);
  return { choose, toChat, leave, edge, exit };
}

function ThreadsButton({ id, showing, toggle }: { id: number; showing: boolean; toggle: () => void }) {
  const summary = useView({ kind: "chats.summary" });
  const unread = summary?.chats.find((chat) => chat.id === id)?.thread_summary?.unread ?? 0;
  // Recognize each tap natively, even while React is mounting a long list.
  // Round still handles accessibility activation and keyboard input.
  const tap = useTapGesture({ disableReanimated: true, onActivate: toggle });
  return (
    <View>
      <Round size={STATUS_SIZE} icon={actionIcons.thread} label={unread ? `Threads, ${unread} unread` : "Threads"}
        expanded={showing} onPress={toggle} />
      {unread > 0 && <View pointerEvents="none" style={{ position: "absolute", top: 6, right: 6 }}><Dot color="accentBlue" size={7} /></View>}
      <GestureDetector gesture={tap}>
        <View accessible={false} style={StyleSheet.absoluteFill} />
      </GestureDetector>
    </View>
  );
}

export function Panes(props: {
  home: boolean;
  inline: boolean;
  id: number | null;
  parent: number | null;
  conversation: (above: boolean, visible: boolean, onBack?: () => void, picked?: number, chatBack?: (() => void) | null) => ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const { left, right, bottom } = useSafeAreaInsets();
  const fold = useContext(Division);
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const theme = useTheme();
  // The status strip stays outside the page. Keep the outgoing conversation
  // only for painting, including its thread, until the slide finishes.
  const { home, inline } = props;
  const geometryKey = JSON.stringify([width, height, left, right, fold, focused]);
  const cover = usePaneLayer(props.id !== null ? true : undefined, geometryKey, reduced, width);
  const last = useRef(props);
  useLayoutEffect(() => {
    if (props.id !== null || !cover.value) last.current = props;
  }, [props, cover.value]);
  const leaving = home && props.id === null && !!cover.value;
  const { id, parent, conversation } = leaving ? last.current : props;
  const attended = useAttended() && focused && !leaving;
  // One list and at most one pick above the route. Resizing only moves their slots.
  const [browse, setBrowse] = useState<"list" | number>();
  useEffect(() => {
    if (id === null) setBrowse(undefined);
  }, [id]);
  const showing = browse === "list";
  const picked = typeof browse === "number" ? browse : undefined;
  const [editing, setEditing] = useState<number | null>(null);
  const [hover, setHover] = useState<keyof Split>();
  const [drag, setDrag] = useState<Partial<Split>>({});
  const [saved, setSaved] = useState(() => ({ list: preference("list"), thread: preference("thread") }));
  useEffect(() => {
    if (focused) setSaved({ list: preference("list"), thread: preference("thread") });
  }, [focused]);
  const room = width - left - right;
  const chatId = parent ?? id;
  const rtlStrip = useRTLStatusBar();
  const origin = rtlStrip ? right : left;
  const { layout: canvasLayout, open, close, viewer: handle, resizing, editor, toggle: toggleHost } = useCanvasHost(home, origin, room, fold, editing);
  const { canvas, writing } = canvasLayout;
  const viewer = rtlStrip ? { ...handle, x: width - handle.x, right: false } : handle;
  const single = columns(origin, room, false, { ...saved, ...drag }, fold);
  const pair = columns(origin, room, true, { ...saved, ...drag }, fold);
  // Only visibility drives timing. Tabs, picker state and canvas content
  // don't participate. Geometry changes and leaving for Home settle in place.
  // An item can target this route before the sheet above it dismisses.
  const panel = usePaneLayer(open && focused ? true : undefined,
    JSON.stringify([width, height, left, right, fold, canvasLayout, leaving]), reduced, canvas.width);
  const { progress: reveal } = panel;
  const fullPage = !!open && !open.writing;
  const wide = !open && !!pair.replies;
  // Opening from the rail/header covers an existing column. A link from
  // a thread or an active keyboard still needs its original writing slot.
  const [overThreads, setOverThreads] = useState(false);
  const toggle = () => {
    if (!open) setOverThreads(!!pair.replies && !!(parent || browse) && (!Keyboard.isVisible() || editor === parent));
    toggleHost();
  };
  if (!panel.value && overThreads) setOverThreads(false);
  const overlay = overThreads && !!writing && !!open;
  const expanded = wide ? !!parent || !!browse : !overlay && showing;
  const routeThread = pair.replies && parent && !browse ? "route" : undefined;
  // Keep the original params (including a draft root) while its route is leaving.
  const lastThread = useRef<typeof conversation | undefined>(undefined);
  useLayoutEffect(() => {
    if (parent) lastThread.current = conversation;
  }, [parent, conversation]);
  const geometry = JSON.stringify([width, height, left, right, fold, saved, drag, !!open, open?.writing, chatId, focused]);
  const distance = open?.writing?.width ?? (pair.replies ?? pair.chat).width;
  const sheet = usePaneLayer(browse || routeThread !== undefined ? true : undefined, geometry, reduced, distance);
  const detail = usePaneLayer<number | "route">(picked ?? routeThread, geometry, reduced, distance);
  const splitChat = !!parent || !!sheet.value;
  const layout = splitChat ? pair : single;
  const { list, chat, replies, listMax, threadMax } = layout;
  const beside = open && writing;
  const homeRail = list ?? (home || id === null ? single.chat : undefined);
  const rail = id === null && beside ? beside : homeRail;
  const controls = statusControls(fold, width, height - bottom, right);
  const target = (!overlay && beside) || replies || chat;
  const primary = overlay || (browse ? !beside && !!replies : !parent || (!beside && !!replies) || editor === parent);
  const main = id !== null && primary ? beside ?? chat : undefined;
  const side = !overlay && parent && (browse ? picked === id : !primary || (!beside && replies)) ? target : undefined;
  const chatSlot = main ?? (replies && panel.moving ? chat : !parent && sheet.moving ? target : undefined);
  const slide = wide && !reduced && sheet.moving;
  const { progress } = sheet;
  // Keep one native writer for start and width across all transitions. The
  // underlying split stays mounted while the outgoing page uncovers it.
  const interpolate = !!pair.replies && !reduced;
  // Read shared values directly inside each mapper. A captured function
  // hides its dependencies from Reanimated's input discovery.
  const fixed = reduced ? (beside ? 1 : 0) : undefined;
  const chatSize = useAnimatedStyle(() => {
    const frame = interpolate ? chatFrame(single.chat, pair.chat, progress.value) : { start: chat.left, width: chat.width };
    return writing ? chatFrame({ left: frame.start, width: frame.width }, writing, fixed ?? reveal.value) : frame;
  });
  const listSize = useAnimatedStyle(() => {
    const from = homeRail ?? single.chat;
    if (id === null) return chatFrame(from, writing ?? from, fixed ?? reveal.value);
    const size = list && interpolate ? chatFrame(single.chat, pair.chat, progress.value).start - origin : from.width;
    return { start: from.left, width: list && writing ? size * (1 - (fixed ?? reveal.value)) : size };
  });
  const direction = I18nManager.isRTL ? -1 : 1;
  const listDivider = useAnimatedStyle(() => {
    const x = interpolate ? chatFrame(single.chat, pair.chat, progress.value).start : chat.left;
    const offset = writing ? ((id === null ? writing.left + writing.width : origin) - x) * (fixed ?? reveal.value) : 0;
    return { transform: [{ translateX: direction * (x + offset - chat.left) }] };
  });
  // The current editor (which can be a thread) keeps its slot as the
  // right-hand page takes the available writing space.
  // Blur may clear editing before the closing frame. Reverse the same split.
  const parentEditor = useRef(false);
  useLayoutEffect(() => {
    if (open) parentEditor.current = !!parent && editor === parent;
  }, [open, parent, editor]);
  const keepParent = overThreads || (!!parent && !browse && (open ? editor === parent : parentEditor.current));
  const coveredColumn = !!beside && keepParent;
  const sideEnd = writing && keepParent && replies
    ? { left: writing.left + writing.width, width: replies.width }
    : writing ?? chat;
  const sideSize = useAnimatedStyle(() => chatFrame(replies ?? chat, sideEnd, fixed ?? reveal.value));
  const threadDivider = useAnimatedStyle(() => ({
    transform: [{ translateX: direction * (writing && replies ? (sideEnd.left - replies.left) * (fixed ?? reveal.value) : 0) }],
  }));
  const selected = detail.value;
  const pickingSide = selected === "route" || (selected !== undefined && selected === id);
  const retainSide = pickingSide || (parent && (sheet.moving || panel.moving));
  const paintedSide = side ?? (retainSide ? target : undefined);
  const viewing = main && !fullPage ? chatId ?? 0 : 0;
  const current = fullPage || coveredColumn ? 0 : side ? id ?? 0 : picked ?? 0;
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
  const physical = (x: number) => rtlStrip ? width - x : x;
  const bots: Divider = { label: "Bots list width", x: physical(chat.left), size: list?.width ?? 0, max: listMax, change: (n, keep) => change("list", n, keep) };
  const thread: Divider = { label: "Thread width", x: physical(replies?.left ?? 0), size: replies?.width ?? 0, max: threadMax, right: true, change: (n, keep) => change("thread", n, keep) };

  // On folding, an inline thread still belongs to this page. New chats use the phone stack.
  const covered = fullPage || (!!beside && id !== null) || (home && !list && props.id !== null);
  const split = !!list || ((id !== null || !!controls) && room >= 2 * MIN) || (!!parent && inline);
  const inPlace = props.id !== null && (home || (!!parent && (inline || !!replies)));
  const dismiss = useCallback((toChat: () => void) => {
    Keyboard.dismiss();
    if (wide && parent && showing) toChat();
    setBrowse((value) => typeof value === "number" || (wide && parent && !value) ? "list" : undefined);
  }, [wide, parent, showing]);
  const pop = !leaving && !coveredColumn && (browse || (wide && parent)) ? dismiss : undefined;
  const { choose: select, leave, edge, toChat, exit } = useSelection(parent, inPlace, focused, open && !open.writing ? close : pop ?? (open ? close : undefined));
  const toggleThreads = useCallback(() => {
    Keyboard.dismiss();
    if (open && !open.writing) {
      session.canvas.hide();
      setBrowse("list");
      return;
    }
    if (open && !showing) setOverThreads(false);
    if (wide && parent) {
      toChat();
      setBrowse(undefined);
    } else {
      setBrowse((value) => (wide ? !!value : value === "list") ? undefined : "list");
    }
  }, [open, showing, wide, parent, toChat]);
  const allThreads = useCallback(() => {
    Keyboard.dismiss();
    setOverThreads(false);
    setBrowse("list");
  }, []);
  const chatBack = wide ? (list ? null : exit) : undefined;
  const choose = useCallback((params: Choice) => {
    setBrowse(undefined);
    select(params);
  }, [select]);
  const gestures = useCompetingGestures(
    useDivider(open ? { ...bots, max: 0 } : bots),
    useDivider(open || leaving || sheet.moving ? { ...thread, max: 0 } : thread),
    useDivider(open ? viewer : { ...viewer, max: 0 }), edge,
  );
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
            <Slot column={rail} inactive={covered} resize={listSize}><SideSearch.Provider value={!!controls}><Home selected={list ? id ?? 0 : undefined} visible={!!rail && !covered} /></SideSearch.Provider></Slot>
            {/* A thread opened with the keyboard already up misses the show event. */}
            <SideSearch.Provider value={!!controls || (!!rail && !covered)}>
              <ToggleThreads.Provider value={allThreads}>
                <Animated.View
                  testID="conversation-sheet"
                  style={[s.fill, home && !list && id !== null && { backgroundColor: theme.bg }, home && !list && cover.style]}
                  pointerEvents={leaving || fullPage ? "none" : "box-none"}
                  accessibilityElementsHidden={leaving || fullPage} importantForAccessibility={leaving || fullPage ? "no-hide-descendants" : "auto"}>
                  <KeyboardAvoidingView behavior="padding" style={s.fill} pointerEvents="box-none">
                    <View style={s.fill} pointerEvents="box-none">
                      <Slot column={chatSlot} resize={chatSize} inactive={!main}>
                        <EditorFocus.Provider value={(on) => setEditing(on ? chatId : null)}>
                          {id !== null && conversation(!!parent, !!main && attended && !fullPage, browse && !coveredColumn ? undefined : open || !parent ? leave : replies ? undefined : Keyboard.dismiss, undefined, chatBack)}
                        </EditorFocus.Provider>
                      </Slot>
                      <Slot column={paintedSide} resize={sideSize} inactive={!side} aboveList={pickingSide} layer={pickingSide ? (slide ? sheet : detail) : undefined}>
                        {parent ? conversation(false, !!side && attended && !fullPage, leave) : pickingSide && lastThread.current?.(false, false, leave)}
                      </Slot>
                      {sheet.value && chatId && (browse || (sheet.moving && !pickingSide)) && (
                        <Slot column={target} resize={sideSize} inactive={!showing || coveredColumn} layer={sheet}>
                          <ThreadList inline id={chatId} onBack={leave} onPick={(thread) => { Keyboard.dismiss(); setBrowse(thread); }} />
                        </Slot>
                      )}
                      {typeof selected === "number" && selected !== id && (
                        <Slot column={target} resize={sideSize} inactive={!picked || coveredColumn} layer={slide ? sheet : detail}>
                          {conversation(false, !!picked && attended && !fullPage && !coveredColumn, leave, selected)}
                        </Slot>
                      )}
                    </View>
                  </KeyboardAvoidingView>
                  <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, s.divider, threadDivider, beside && !panel.moving && s.hidden]}
                    accessibilityElementsHidden={!!open || (!parent && !browse)} importantForAccessibility={open || (!parent && !browse) ? "no-hide-descendants" : "auto"}>
                    <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, sheet.style]}>
                      <Handle divider={thread} active={!!drag.thread || hover === "thread"} />
                    </Animated.View>
                  </Animated.View>
                </Animated.View>
              </ToggleThreads.Provider>
            </SideSearch.Provider>
          </Choose.Provider>
        </CanvasButton.Provider>
        {panel.value && attended && (
          <Animated.View testID="canvas-layer" style={[StyleSheet.absoluteFill, panel.style]}
            pointerEvents={open ? "box-none" : "none"} accessibilityElementsHidden={!open}
            importantForAccessibility={open ? "auto" : "no-hide-descendants"}>
            <Pane.Provider value={canvas}>
              <Canvas column={canvas} back={close} />
            </Pane.Provider>
            <Handle divider={viewer} active={resizing} />
          </Animated.View>
        )}
        {controls && home && !list && (
          <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, width: right, backgroundColor: theme.bg, ...(I18nManager.isRTL ? { start: 0 } : { end: 0 }) }} />
        )}
        {controls && focused && (
          <View style={[{ position: "absolute", gap: 8, top: controls.top }, I18nManager.isRTL ? { start: controls.right } : { end: controls.right }]}>
            {!leaving && !!chatId ? (
              <ThreadsButton id={chatId} showing={expanded && !fullPage} toggle={toggleThreads} />
            ) : (
              <View accessible={false} pointerEvents="none" style={{ height: STATUS_SIZE }} />
            )}
            <Round size={STATUS_SIZE} icon={kindIcons.widget} label="Canvas" onPress={toggle} />
            <Round size={STATUS_SIZE} icon={actionIcons.search} label="Search chats and widgets" onPress={openSearch} />
          </View>
        )}
        <Animated.View pointerEvents="box-none" accessibilityElementsHidden={!!open} importantForAccessibility={open ? "no-hide-descendants" : "auto"} style={[StyleSheet.absoluteFill, listDivider, beside && !panel.moving && s.hidden]}>
          <Handle divider={bots} active={!!drag.list || hover === "list"} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  front: { zIndex: 1 },
  divider: { zIndex: 2 }, // Above the routed thread, including flattened native views.
  slot: { position: "absolute", top: 0, bottom: 0, overflow: "hidden" },
  hidden: { display: "none" },
});
