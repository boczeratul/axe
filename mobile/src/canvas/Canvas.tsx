import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Surface } from "../Surface";
import { metrics as k } from "../tokens";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Modal, Pressable, ScrollView, View } from "react-native";
import { useSession } from "../session";
import { Bar, Icon, Label, styles as s, useColors } from "../ui";
import { PageActions } from "./WebPane";
import { Action } from "./common";
import type { Follow } from "./links";
import { paneTitle, ViewerPane } from "./registry";
import { closePane, edit, geometry, gutter, type Pane, type Selection } from "./state";

export function Preview({
  pane,
  set,
  place,
  follow,
}: {
  pane: Pane;
  set: (p?: Pane) => void;
  place: (p: Pane, newTab: boolean) => void;
  follow: Follow;
}) {
  const [actions, setActions] = useState<React.ReactElement | null>(null);
  const c = useColors();
  return (
    <Modal presentationStyle="pageSheet" animationType="slide" allowSwipeDismissal onRequestClose={() => set()}>
      <Surface color={c.bg}>
        <View style={[s.flex, { backgroundColor: c.bg, paddingBottom: 16 }]}>
          <Bar>
            <Icon name="xmark" label="Close preview" onPress={() => set()} />
            <Label numberOfLines={1} style={[s.flex, s.title]}>
              {paneTitle(pane)}
            </Label>
            {actions}
          </Bar>
          <PageActions.Provider value={setActions}>
            <ViewerPane
              pane={pane}
              change={(patch) => set({ ...pane, view: { ...pane.view, ...patch } })}
              follow={follow}
            />
          </PageActions.Provider>
          <Bar style={{ justifyContent: "space-evenly", borderTopWidth: 0.5, borderBottomWidth: 0 }}>
            <Action title="Open in pane" onPress={() => place(pane, false)} />
            <Action title="New tab" onPress={() => place(pane, true)} />
          </Bar>
        </View>
      </Surface>
    </Modal>
  );
}
export function Canvas({
  picker,
  back,
  follow,
  thread,
  covered,
}: {
  picker: () => void;
  back: () => void;
  follow: Follow;
  thread: boolean;
  covered: boolean;
}) {
  const { canvas } = useSession();
  const state = useSyncExternalStore(canvas.subscribe, canvas.get);
  const [width, setWidth] = useState(0);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const { bottom } = useSafeAreaInsets();
  const tabs = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [strip, setStrip] = useState(0);
  const slots = Math.max(strip >= 2 * k.touch ? 2 : 1, Math.floor(strip / 118));
  const tabWidth = strip / slots;
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      tabs.current?.scrollTo({ x: Math.max(0, state.active - slots + 1) * tabWidth, animated: false }),
    );
    return () => cancelAnimationFrame(frame);
  }, [state.active, slots, tabWidth]);
  const drag = useRef(0);
  const [actions, setActions] = useState<React.ReactElement | null>(null);
  const c = useColors();
  useEffect(() => {
    const changes = AppState.addEventListener("change", (s) => setForeground(s === "active"));
    return () => changes.remove();
  }, []);
  const tab = state.tabs[state.active];
  if (!tab) return null;
  const layout = geometry(tab, width);
  const resize = (ratio: number) =>
    canvas.set(edit(canvas.get(), { ratio: Math.min(0.85, Math.max(0.15, ratio)) }));
  const patch = (id: string, view: Selection) => {
    const live = canvas.get();
    const current = live.tabs[live.active];
    if (!current?.panes.some((p) => p.id === id)) return;
    canvas.set(
      edit(live, {
        panes: current.panes.map((p) => (p.id === id ? { ...p, view: { ...p.view, ...view } } : p)),
      }),
    );
  };
  const close = (i: number) => {
    const next = closePane(state, i);
    canvas.set(next);
    if (!next.tabs.length) back();
  };
  return (
    <View
      style={[s.flex, { backgroundColor: c.overlay }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <Bar style={{ backgroundColor: c.nav }}>
        <Icon name="chevron.left" label={thread ? "Show thread" : "Back to chats"} onPress={back} />
        <ScrollView
          ref={tabs}
          style={s.flex}
          onLayout={(e) => setStrip(e.nativeEvent.layout.width)}
          snapToInterval={tabWidth || undefined}
          decelerationRate="fast"
          horizontal
          showsHorizontalScrollIndicator={false}
          onContentSizeChange={() => {
            if (state.active === state.tabs.length - 1) tabs.current?.scrollToEnd({ animated: false });
          }}
        >
          {state.tabs.map((item, i) => (
            <Pressable
              key={item.panes[0].id}
              testID={"tab-" + i}
              accessibilityRole="tab"
              accessibilityState={{ selected: state.active === i }}
              onPress={() => canvas.set({ ...state, active: i })}
              style={{
                minWidth: k.touch,
                width: state.tabs.length > slots ? tabWidth : undefined,
                alignItems: "center",
                paddingHorizontal: 6,
                justifyContent: "center",
                minHeight: 44,
                maxWidth: state.tabs.length > slots ? undefined : Math.min(tabWidth || 190, 190),
                borderRadius: k.canvasTabRadius,
                backgroundColor: state.active === i ? c.selected : c.nav,
              }}
            >
              <Label
                numberOfLines={1}
                style={{
                  fontSize: k.textControl,
                  color: state.active === i ? c.accent : c.sub,
                  fontWeight: "600",
                }}
              >
                {paneTitle(item.panes[item.focus])}
              </Label>
            </Pressable>
          ))}
        </ScrollView>
        {actions}
        <Icon name="plus" label="Open Canvas" id="Add tab" onPress={picker} />
        <Icon name="xmark" label="Close pane" onPress={() => close(tab.focus)} />
      </Bar>
      {tab.panes.length === 2 && (
        <View style={[s.row, { backgroundColor: c.nav }]}>
          {tab.panes.map((p, i) => (
            <Pressable
              key={p.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab.focus === i }}
              style={{
                flex: 1,
                minHeight: 44,
                justifyContent: "center",
                paddingHorizontal: 12,
                borderBottomWidth: 2,
                borderColor: tab.focus === i ? c.accent : "transparent",
              }}
              onPress={() => canvas.set(edit(state, { focus: i }))}
            >
              <Label
                numberOfLines={1}
                style={{ color: i === tab.focus ? c.accent : c.sub, fontSize: k.textControl }}
              >
                {paneTitle(p)}
              </Label>
            </Pressable>
          ))}
        </View>
      )}
      <View style={[s.flex, { flexDirection: "row" }]}>
        {!covered &&
          foreground &&
          width > 0 &&
          tab.panes.map((pane, i) => {
            if (!layout && i !== tab.focus) return null;
            return (
              <View
                key={pane.id}
                style={
                  layout
                    ? { width: layout.panes.get(i ? "right" : "left")!.w, marginLeft: i ? gutter : 0 }
                    : s.flex
                }
                onTouchStart={() => {
                  if (i !== tab.focus) canvas.set(edit(canvas.get(), { focus: i }));
                }}
              >
                <View
                  style={[
                    s.flex,
                    {
                      overflow: "hidden",
                      paddingBottom: pane.resource.kind === "overview" ? 0 : bottom,
                    },
                  ]}
                >
                  <PageActions.Provider value={setActions}>
                    <ViewerPane
                      focused={i === tab.focus}
                      pane={pane}
                      change={(v) => patch(pane.id, v)}
                      follow={follow}
                    />
                  </PageActions.Provider>
                </View>
              </View>
            );
          })}
        {layout && (
          <View
            accessible
            accessibilityLabel="Resize panes"
            accessibilityRole="adjustable"
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(e) =>
              resize(tab.ratio + (e.nativeEvent.actionName === "increment" ? 0.05 : -0.05))
            }
            style={{
              position: "absolute",
              left: layout.gutters[0].rect.x,
              top: 0,
              bottom: 0,
              width: gutter,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: c.nav,
            }}
            onStartShouldSetResponder={() => true}
            onResponderGrant={(e) => {
              drag.current = e.nativeEvent.pageX - layout.gutters[0].rect.x;
            }}
            onResponderMove={(e) => resize((e.nativeEvent.pageX - drag.current) / (width - gutter))}
          >
            <View style={{ borderRadius: 4, width: 2, height: 36, backgroundColor: c.sub }} />
          </View>
        )}
      </View>
    </View>
  );
}
