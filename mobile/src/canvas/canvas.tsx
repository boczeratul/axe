import { widgetOf } from "@axe-os/client-core";
import { controlHeight, headerIcons } from "@axe-os/tokens";
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentRef } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Column } from "../columns";
import { Handle, useDivider, type Divider } from "../divider";
import { Layer } from "../item/view";
import { itemOf } from "../links";
import { Pane, useWindowControls } from "../pane";
import { session } from "../session";
import { useTheme } from "../theme";
import { Glyph, plusIcon } from "../ui/glyphs";
import { Round } from "../ui/parts";
import { T } from "../ui/text";
import { Viewing } from "./filters";
import { pair } from "./layout";
import { Picker } from "./picker";
import { edit, without, type Layout, type Tab } from "./state";

const store = session.canvas;

function name(target: string) {
  const item = itemOf(target);
  switch (item?.kind) {
    case "task": return `#${item.id}`;
    case "doc": return item.path.split("/").pop() || item.path;
    case "run": return `Run #${item.runId}`;
    case "blob": return item.name || item.sha256.slice(0, 8);
    case "store": return item.id;
    case "portal": return "Control Plane";
    case "web": return new URL(item.url).host;
    case "tunnel": return "Tunnel · " + item.tunnelId;
    case "pulse": return "Pulse";
    case "overview": return item.routines ? "Routines" : widgetOf(item.id)?.title ?? item.id;
    case "widget": return widgetOf(item.id)?.title ?? item.id;
    default: return "Unavailable";
  }
}

function Bar({ layout, back }: { layout: Layout; back: () => void }) {
  const theme = useTheme();
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const places = useRef<number[]>([]);
  const reveal = (index: number) => list.current?.scrollTo({ x: Math.max(0, (places.current[index] ?? 0) - 12), animated: false });
  return (
    <View style={s.bar}>
      <Round icon={headerIcons.back} label="Back" testID="canvas-back" onPress={back} />
      <ScrollView horizontal ref={list} accessibilityRole="tablist" showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.tabs} onContentSizeChange={() => reveal(layout.active)}>
        {layout.tabs.map((tab, i) => {
          const selected = i === layout.active;
          const title = tab.panes.map((p) => name(p.target)).join(" · ");
          return (
            <View key={tab.panes[0].id} style={[s.tab, selected && { backgroundColor: theme.surface3 }]}
              onLayout={(e) => { places.current[i] = e.nativeEvent.layout.x; if (selected) reveal(i); }}>
              <Pressable accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected }}
                onPress={() => { store.set({ ...layout, active: i }); reveal(i); }}
                style={({ pressed }) => [s.word, !selected && s.end, pressed && s.pressed]}>
                <T numberOfLines={1} maxFontSizeMultiplier={1.4} weight={selected ? "600" : "500"} color={selected ? "textPrimary" : "textSecondary"}>{title}</T>
              </Pressable>
              {selected && (
                <Pressable accessibilityRole="button" accessibilityLabel={`Close tab, ${title}`} style={s.close}
                  onPress={() => store.set(without(layout, (p) => tab.panes.includes(p)))}>
                  <Glyph icon={headerIcons.close} size={16} />
                </Pressable>
              )}
            </View>
          );
        })}
      </ScrollView>
      <Round icon={plusIcon} label="New tab" onPress={() => store.pick(true)} />
    </View>
  );
}

function Contents({ tab, column }: { tab: Tab; column: Column }) {
  const theme = useTheme();
  const [drag, move] = useState<number>();
  const split = pair(tab, column.width, drag);
  const x = split?.x ?? 0;
  const divider: Divider = {
    label: "First pane width", x, size: x, max: split?.max ?? 0,
    change: (n, save) => {
      move(save ? undefined : n ?? undefined);
      if (save) store.set(edit(store.get(), { ratio: n === null ? 0.5 : n / column.width }));
    },
  };
  const gesture = useDivider(divider);
  const focus = (i: number) => {
    if (tab.focus !== i) store.set(edit(store.get(), { focus: i }));
  };
  return (
    <>
      {!split && tab.panes.length > 1 && (
        <View style={s.switches} accessibilityRole="tablist">
          {tab.panes.map((p, i) => (
            <Pressable key={p.id} accessibilityRole="tab" accessibilityState={{ selected: tab.focus === i }}
              onPress={() => focus(i)} style={[s.switch, tab.focus === i && { backgroundColor: theme.surface2 }]}>
              <T numberOfLines={1} size="sub" weight="600" color={tab.focus === i ? "textPrimary" : "textSecondary"}>{name(p.target)}</T>
            </Pressable>
          ))}
        </View>
      )}
      <GestureDetector gesture={gesture}>
        <View style={s.fill}>
          {tab.panes.map((p, i) => {
            if (!split && tab.focus !== i) return null;
            const left = i ? x : 0;
            const width = split && !i ? x : column.width - left;
            return (
              <Pane.Provider key={p.id} value={{ left: column.left + left, width }}>
                <Viewing.Provider value={p}>
                  <View style={[s.pane, { left, width }]} onTouchStart={() => focus(i)}>
                    <Layer target={p.target} top full close={() => store.set(without(store.get(), (v) => v.id === p.id))} />
                    {split && tab.focus === i && <View pointerEvents="none" style={[s.selected, { backgroundColor: theme.accentBlue }]} />}
                  </View>
                </Viewing.Provider>
              </Pane.Provider>
            );
          })}
          <Handle divider={divider} active={drag !== undefined} />
        </View>
      </GestureDetector>
    </>
  );
}

export function Canvas({ column, back }: { column: Column; back: () => void }) {
  const theme = useTheme();
  // Commit the moving page and its chrome before mounting a browser or widget.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const layout = useSyncExternalStore(store.subscribe, store.get);
  const { picking, route } = useSyncExternalStore(store.subscribe, store.showing);
  // Resolve saved targets only after the server is current. An obsolete link
  // must not turn into a request, or take a valid neighbour with it.
  const invalid = layout.tabs.some((tab) => tab.panes.some((p) => !itemOf(p.target)));
  useEffect(() => {
    if (invalid) store.set(without(layout, (p) => !itemOf(p.target)));
  }, [invalid, layout]);
  const tab = layout.tabs[layout.active];
  const { top } = useSafeAreaInsets();
  const floating = useWindowControls();
  if (invalid) return null;
  return (
    <KeyboardAvoidingView behavior="padding" style={[s.pane, { start: column.left, width: column.width, paddingTop: top, backgroundColor: theme.bg }]}>
      <View style={[s.fill, floating && { paddingTop: controlHeight.touch }]}>
        {picking || !tab ? (
          <Picker choose={(target) => store.show(route, target, true)} close={back} />
        ) : (
          <>
            <Bar layout={layout} back={back} />
            {ready && <Contents tab={tab} column={column} />}
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  pane: { position: "absolute", top: 0, bottom: 0, overflow: "hidden" },
  pressed: { opacity: 0.6 },
  bar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, gap: 6 },
  tabs: { alignItems: "center", gap: 2 },
  tab: { flexDirection: "row", alignItems: "center", borderRadius: 22 },
  word: { minHeight: controlHeight.touch, minWidth: controlHeight.touch, justifyContent: "center", maxWidth: 172, paddingLeft: 16 },
  end: { paddingRight: 16 },
  close: { width: controlHeight.touch, height: controlHeight.touch, alignItems: "center", justifyContent: "center" },
  switches: { flexDirection: "row", gap: 4, paddingHorizontal: 12 },
  switch: { flex: 1, minHeight: controlHeight.touch, paddingHorizontal: 12, borderRadius: 22, justifyContent: "center", alignItems: "center" },
  selected: { position: "absolute", top: 0, left: 16, right: 16, height: 2, borderRadius: 1 },
});
