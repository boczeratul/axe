import { useReducedMotion, useSlide } from "./useSlide";
import { Surface } from "./Surface";
import {
  useContext,
  useLayoutEffect,
  useSyncExternalStore,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Alert,
  Animated,
  Keyboard,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type ViewProps,
} from "react-native";
import { requireNativeView } from "expo";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isReadOnly, isThread, threadTitleProblem, type Chat, type ChatMessage } from "@axe-os/api-types";
import { useSession, useView } from "./session";
import { randomUUID } from "expo-crypto";
import { Picker } from "./canvas/Picker";
import { Canvas, Preview } from "./canvas/Canvas";
import { route } from "./canvas/links";
import { place, type Pane } from "./canvas/state";
import { draftId, layout, panes, type Focus, type Target } from "./model";
import { request } from "./transport";
import { Bar, Icon, Hint, Label, actionSheet, styles as s, useColors, problem } from "./ui";
import { Rail, Threads, title } from "./Rail";
import { VoiceContext } from "./VoiceControls";
import { Conversation } from "./Conversation";

type Region = { x: number; y: number; width: number; height: number };
const Regions =
  Platform.OS === "ios"
    ? requireNativeView<ViewProps & { onRegion: (event: { nativeEvent: Region }) => void }>("AxeLayout")
    : null;

export default function Workspace({ link, disconnect }: { link: string; disconnect: () => void }) {
  const { hub, auth, canvas } = useSession();
  const saved = useSyncExternalStore(canvas.subscribe, canvas.get);
  const [showing, show] = useState(!!saved.tabs.length);
  const [picking, pick] = useState(false);
  const [preview, previewItem] = useState<Pane>();
  const displayed = showing && !!saved.tabs.length;
  const summary = useView({ kind: "chats.summary" });
  const [selected, select] = useState<Chat>();
  const [side, setSide] = useState<Target>();
  const [browser, browse] = useState<Chat>();
  const [requestedDrawer, setDrawer] = useState(false);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [jump, setJump] = useState<{ id: number }>();
  const [region, setRegion] = useState<Region>();
  const c = useColors();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const width = window.width;
  const available = width - insets.left - insets.right;
  const mode = layout(available);
  const voice = useContext(VoiceContext);
  const owner = useSyncExternalStore(voice.subscribe, voice.activeKey);
  const sideId = side && draftId(side);
  // Keep the recording controls reachable across a fold, even after keyboard blur.
  const besideThread = displayed && !!side && mode !== "compact";
  const visible = displayed
    ? { rail: mode === "three", main: mode !== "compact" && !besideThread, thread: besideThread }
    : panes(available, !!side, owner ? (owner === sideId ? "thread" : "main") : focus);
  const drawer = requestedDrawer && mode === "split";
  if (requestedDrawer && !drawer) setDrawer(false);
  const covered = !!preview || picking || !!browser || drawer;
  const hiddenComposer = displayed && mode === "compact";
  useLayoutEffect(() => () => voice.cancel(), [voice, selected?.id, sideId, covered, hiddenComposer]);
  const chat =
    selected && (summary.chats.find((x) => x.id === selected.id) ?? hub.getChat(selected.id) ?? selected);
  const thread =
    side?.kind === "chat"
      ? (summary.chats.find((x) => x.id === side.chat.id) ?? hub.getChat(side.chat.id) ?? side.chat)
      : undefined;
  const resolve = useCallback(
    async (id: number) => {
      const known = hub.getChat(id);
      if (known) return known;
      const res = await request<Chat>(auth, "chats/" + id);
      if (!res.ok) {
        problem(res.error);
        return;
      }
      return res.value;
    },
    [auth, hub],
  );
  const open = useCallback(
    async (next: Chat) => {
      const parent = next.parent_chat_id ? await resolve(next.parent_chat_id) : next;
      if (!parent) return;
      Keyboard.dismiss();
      setFocus(null);
      setDrawer(false);
      browse(undefined);
      previewItem(undefined);
      show(false);
      select(parent);
      setSide(isThread(next) ? { kind: "chat", chat: next } : undefined);
      setJump(undefined);
    },
    [resolve],
  );
  const reveal = useCallback(() => {
    Keyboard.dismiss();
    setDrawer(false);
    previewItem(undefined);
    setFocus(null);
    pick(false);
    show(true);
  }, []);
  const put = useCallback(
    (pane: Pane, newTab: boolean) => {
      canvas.set(place(canvas.get(), pane, newTab));
      reveal();
    },
    [canvas, reveal],
  );
  const follow = useCallback(
    async (raw: string, menu = false, run?: number) => {
      const link = route(raw, auth.server);
      switch (link.kind) {
        case "chat": {
          const next = await resolve(link.id);
          if (next) await open(next);
          return;
        }
        case "bot": {
          const result = await hub.action({ type: "pairChat", bot: link.name });
          if (result.ok) await open(result.value);
          else problem(result.error);
          return;
        }
        case "external":
          try {
            if (await Linking.canOpenURL(link.url)) return await Linking.openURL(link.url);
          } catch {
            /* unavailable */
          }
          return problem("No app can open this link.");
        case "anchor":
          return;
        case "denied":
          return problem("This link cannot be opened here.");
        default: {
          const pane = {
            id: randomUUID(),
            resource: link,
            view: run && link.kind === "task" ? { section: "Runs", run } : {},
          };
          if (menu)
            return actionSheet({ "Open in pane": () => put(pane, false), "New tab": () => put(pane, true) });
          Keyboard.dismiss();
          previewItem(pane);
        }
      }
    },
    [auth.server, resolve, open, hub, put],
  );
  useEffect(() => {
    if (link) void follow(link);
  }, [link, follow]);
  const mainId = visible.main && !covered ? chat?.id : undefined;
  const threadId = visible.thread && !covered ? thread?.id : undefined;
  useEffect(() => {
    hub.setViewing([mainId, threadId].filter((id): id is number => !!id));
  }, [hub, mainId, threadId]);
  const showThread = (next: Target) => {
    Keyboard.dismiss();
    setFocus(null);
    show(false);
    setSide(next);
  };
  const close = () => {
    setSide(undefined);
    setFocus(null);
  };
  const reply = (root: ChatMessage) => {
    if (root.thread?.reply_count) void follow("chat:" + root.thread.chat_id);
    else if (chat) showThread({ kind: "reply", parent: chat, root });
  };
  const update = async (target: Chat, body: { archived?: boolean; title?: string }) => {
    const result = await hub.action({ type: "updateChat", chatId: target.id, body });
    if (!result.ok) return problem(result.error);
    if (isThread(target))
      setSide((old) =>
        old?.kind === "chat" && old.chat.id === target.id ? { kind: "chat", chat: result.value } : old,
      );
    else select(result.value);
  };
  const menu = (target: Chat) => {
    const archive = target.archived_at ? "Unarchive" : "Archive";
    actionSheet(
      {
        Rename: () =>
          Alert.prompt(
            "Rename thread",
            "Enter a new title",
            (value) => {
              const error = threadTitleProblem(value);
              if (error) problem(error);
              else void update(target, { title: value.trim() });
            },
            "plain-text",
            target.title,
          ),
        [archive]: () => update(target, { archived: !target.archived_at }),
      },
      target.archived_at ? undefined : archive,
    );
  };
  const picker = () => {
    Keyboard.dismiss();
    setDrawer(false);
    pick(true);
  };
  const openCanvas = saved.tabs.length ? reveal : picker;
  const retained = side?.kind === "chat" && side.chat.unread > 0 && !thread?.archived_at ? side.chat : undefined;
  const rail = (close?: () => void) => (
    <Surface fullHeight color={c.nav}>
      <Rail
        chats={summary.chats}
        selected={thread ?? chat}
        retained={retained}
        open={open}
        browse={(t) => {
          setDrawer(false);
          browse(t);
        }}
        picker={picker}
        controlPlane={() =>
          put(
            { id: randomUUID(), resource: { kind: "portal", url: new URL("/", auth.server).href }, view: {} },
            true,
          )
        }
        showCanvas={saved.tabs.length ? reveal : undefined}
        disconnect={disconnect}
        close={close}
      />
    </Surface>
  );
  const split = (visible.thread || displayed) && (visible.main || besideThread);
  const vertical = region && region.height > region.width && region.height > 0 ? region : null;
  const railWidth = visible.rail ? Math.min(248, width * 0.29) : 0;
  const mainWidth = vertical && split ? Math.max(0, vertical.x - railWidth) : undefined;
  // When UIKit reserves a horizontal band, keep both panes together in
  // the larger unobstructed half. A flat device normally reserves no band.
  const horizontal = region && region.width > region.height && region.height > 0 ? region : null;
  const above = horizontal ? horizontal.y - insets.top : 0;
  const below = horizontal ? window.height - insets.bottom - horizontal.y - horizontal.height : 0;
  const usable =
    vertical && !split
      ? vertical.x - insets.left >= width - insets.right - vertical.x - vertical.width
        ? { width: vertical.x }
        : { marginLeft: vertical.x + vertical.width }
      : horizontal
        ? above >= below
          ? { maxHeight: horizontal.y }
          : { marginTop: horizontal.y + horizontal.height }
        : null;
  const hidden = { position: "absolute", top: 0, bottom: 0, left: -width, width, opacity: 0 } as const;
  const compact = mode === "compact";
  const reduced = useReducedMotion();
  const geometry = [width, window.height, mode, region?.x, region?.y, region?.width, region?.height].join("/");
  const drawerWidth = Math.min(310 + insets.left, width * 0.88);
  const overlay = useSlide(drawer || undefined, geometry, reduced, -drawerWidth);
  const page = useSlide(chat, geometry, reduced || !compact || displayed, width);
  const main = page.content;
  const threadWidth = compact
    ? width
    : width - railWidth - (mainWidth ?? (width - railWidth) / 2) - (vertical?.width ?? 0);
  const companion = useSlide(side, geometry + "/" + chat?.id, reduced || displayed, threadWidth);
  const pane = companion.content;
  const paneChat = thread ?? (pane?.kind === "chat" ? pane.chat : undefined);
  const gesture = useRef(0);
  return (
    <View
      style={[s.flex, usable]}
      onTouchStart={(e) => {
        gesture.current = e.nativeEvent.pageX;
      }}
      onTouchEnd={(e) => {
        if (mode === "compact" && gesture.current < 24 && e.nativeEvent.pageX - gesture.current > 75) {
          if (displayed) show(false);
          else if (side) close();
          else select(undefined);
        }
      }}
    >
      {Regions && (
        <Regions pointerEvents="none" style={StyleSheet.absoluteFill} onRegion={(e) => setRegion(e.nativeEvent)} />
      )}
      {!!summary.error && (
        <Pressable
          style={{
            minHeight: 44,
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right,
            justifyContent: "center",
          }}
          onPress={() => hub.applyEvent({ type: "resync" })}
        >
          <Hint style={{ color: c.danger, padding: 10 }}>{summary.error} · Retry</Hint>
        </Pressable>
      )}
      <View
        style={[
          s.flex,
          {
            flexDirection: "row",
            overflow: "hidden",
            backgroundColor: c.overlay,
          },
        ]}
      >
        {(visible.rail || (compact ? !displayed : !chat)) && (
          <View
            pointerEvents={compact && chat ? "none" : "auto"}
            accessibilityElementsHidden={compact && !!chat}
            style={
              visible.rail
                ? {
                    width: railWidth,
                    borderRightWidth: StyleSheet.hairlineWidth,
                    borderColor: c.line,
                  }
                : s.flex
            }
          >
            {rail()}
          </View>
        )}
        {!chat && visible.rail && !displayed && (
          <View style={[s.flex, { alignItems: "center", justifyContent: "center" }]}>
            <Hint>Select a chat</Hint>
          </View>
        )}
        {main && (
          <Animated.View
            key={"main-" + main.id}
            accessibilityElementsHidden={!chat || !visible.main || drawer}
            pointerEvents={chat && visible.main ? "auto" : "none"}
            style={
              compact && !displayed
                ? [StyleSheet.absoluteFill, { transform: [{ translateX: page.translateX }] }]
                : !visible.main
                  ? hidden
                  : mainWidth
                    ? { width: mainWidth }
                    : displayed
                      ? { width: Math.min(360, width * 0.48) }
                      : visible.thread
                        ? { width: (width - railWidth) / 2 }
                        : s.flex
            }
          >
            <Surface fullHeight color={c.overlay}>
              <Bar>
                {!visible.rail ? (
                  <Icon
                    name={mode === "compact" ? "chevron.left" : "sidebar.left"}
                    label="Chats"
                    onPress={() => {
                      Keyboard.dismiss();
                      if (mode === "compact") {
                        select(undefined);
                        close();
                      } else setDrawer(true);
                    }}
                  />
                ) : (
                  <View style={{ width: 10 }} />
                )}
                <Label numberOfLines={1} style={[s.title, s.flex]}>
                  {title(main)}
                  {main.thread_summary?.total ? (
                    <Hint>
                      {" "}
                      · {main.thread_summary.total} {main.thread_summary.total === 1 ? "thread" : "threads"}
                    </Hint>
                  ) : null}
                </Label>
                {!displayed && <Icon name="rectangle.split.2x1" label="Canvas" onPress={openCanvas} />}
                {main.archived_at ? (
                  <Icon
                    name="tray.and.arrow.up"
                    label="Unarchive"
                    onPress={() => update(main, { archived: false })}
                  />
                ) : (
                  <>
                    <Icon name="bubble.left.and.bubble.right" label="Threads" onPress={() => browse(main)} />
                    {!isReadOnly(main) && (
                      <Icon
                        name="square.and.pencil"
                        label="New thread"
                        onPress={() => showThread({ kind: "new", parent: main })}
                      />
                    )}
                  </>
                )}
              </Bar>
              <Conversation
                target={{ kind: "chat", chat: main }}
                active={!!chat && visible.main && !covered}
                onFocus={() => setFocus("main")}
                onBlur={() => setFocus((f) => (f === "main" ? null : f))}
                onThread={reply}
                follow={follow}
                jump={jump}
              />
            </Surface>
          </Animated.View>
        )}
        {chat && pane && (
          <Animated.View
            key={draftId(pane)}
            accessibilityElementsHidden={!visible.thread || drawer}
            pointerEvents={visible.thread ? "auto" : "none"}
            style={
              side && !visible.thread
                ? hidden
                : displayed
                  ? besideThread
                    ? { width: mainWidth || Math.min(360, width * 0.48) }
                    : hidden
                  : {
                      position: "absolute",
                      top: 0,
                      bottom: 0,
                      right: 0,
                      width: threadWidth,
                      borderLeftWidth: compact ? 0 : StyleSheet.hairlineWidth,
                      borderColor: c.line,
                      transform: [{ translateX: companion.translateX }],
                    }
            }
          >
            <Surface fullHeight color={c.overlay}>
              <Bar>
                <Icon name={!compact ? "xmark" : "chevron.left"} label="Close thread" onPress={close} />
                <View style={s.flex}>
                  {compact && <Hint numberOfLines={1}>Thread · {title(chat)}</Hint>}
                  <Label numberOfLines={1} style={s.title}>
                    {paneChat ? title(paneChat) : pane.kind === "reply" ? "Reply in thread" : "New thread"}
                  </Label>
                </View>
                {!displayed && <Icon name="rectangle.split.2x1" label="Canvas" onPress={openCanvas} />}
                {paneChat && !isReadOnly(paneChat) && (
                  <Icon name="ellipsis.circle" label="Thread actions" onPress={() => menu(paneChat)} />
                )}
              </Bar>
              <Conversation
                target={paneChat ? { kind: "chat", chat: paneChat } : pane}
                active={visible.thread && !covered}
                onFocus={() => setFocus("thread")}
                onBlur={() => setFocus((f) => (f === "thread" ? null : f))}
                follow={follow}
                showRoot={(id) => {
                  show(false);
                  if (mode === "compact") close();
                  setJump({ id });
                }}
                created={(next) =>
                  setSide((old) => (old && draftId(old) === draftId(pane) ? { kind: "chat", chat: next } : old))
                }
              />
            </Surface>
          </Animated.View>
        )}
        {displayed && (
          <View style={[s.flex, { marginLeft: split ? (vertical?.width ?? 0) : 0 }]}>
            <Surface fullHeight color={c.overlay}>
              <Canvas
                follow={follow}
                back={() => show(false)}
                picker={picker}
                thread={!!side && !besideThread}
                covered={covered}
              />
            </Surface>
          </View>
        )}
      </View>
      {picking && (
        <Picker
          close={() => pick(false)}
          open={(resource) => put({ id: randomUUID(), resource, view: {} }, true)}
        />
      )}
      {preview && <Preview key={preview.id} pane={preview} set={previewItem} follow={follow} place={put} />}
      {overlay.content && (
        <View
          style={StyleSheet.absoluteFill}
          accessibilityViewIsModal={drawer}
          accessibilityElementsHidden={!drawer}
          pointerEvents={drawer ? "auto" : "none"}
        >
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: overlay.opacity, backgroundColor: "#0005" }]}>
            <Pressable accessibilityLabel="Dismiss sidebar" style={s.flex} onPress={() => setDrawer(false)} />
          </Animated.View>
          <Animated.View style={{ width: drawerWidth, flex: 1, transform: [{ translateX: overlay.translateX }] }}>
            {rail(() => setDrawer(false))}
          </Animated.View>
        </View>
      )}
      <Modal
        visible={!!browser}
        presentationStyle="pageSheet"
        animationType="slide"
        onRequestClose={() => browse(undefined)}
      >
        {browser && (
          <Surface color={c.nav}>
            <Threads
              parent={browser}
              selected={thread}
              retained={retained}
              open={open}
              close={() => browse(undefined)}
            />
          </Surface>
        )}
      </Modal>
    </View>
  );
}
