import { SymbolView } from "expo-symbols";
import { metrics as k } from "../../tokens";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ActionSheetIOS, FlatList, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import type { PulseHost } from "../../../../desktop/src/renderer/canvas/presets/pulse-data";
import { useSession } from "../../session";
import { Hint, Label, styles as s, useColors } from "../../ui";
import { body, type Viewer } from "../common";
import { overviews } from "../catalog";
export type Props = Viewer<"overview">;
export function useHost() {
  const { hub } = useSession();
  // Canvas only mounts a visible pane. Unmount tears down every subscription.
  return useMemo<PulseHost>(
    () => ({
      visible: true,
      onVisibilityChange: () => () => {},
      hub: {
        subscribe(spec, notify) {
          const sub = hub.subscribe(spec, notify);
          notify(sub.snapshot, sub.rev);
          return sub.unsubscribe;
        },
        touch: (scope, opts) => hub.touch(scope, opts),
      },
    }),
    [hub],
  );
}
export function useNow(interval = 60000) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}
export function Header({ pane, detail, children }: { pane: Props; detail?: string; children?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: k.space2 }}>
      <View style={[s.row, { gap: k.space1, flexWrap: "wrap" }]}>
        <Label
          accessibilityRole="header"
          style={{
            fontSize: k.textCaption,
            fontWeight: "600",
            letterSpacing: 0.5,
            color: c.sub,
            textTransform: "uppercase",
          }}
        >
          {pane.resource.name === "cost" ? "Cost" : overviews[pane.resource.name]}
        </Label>
        {!!detail && <Hint style={{ color: c.ink, fontWeight: "500", fontSize: k.textLabel }}>{detail}</Hint>}
      </View>
      {children}
    </View>
  );
}
export function Stats({
  items,
  ready = true,
  live = [],
}: {
  items: Record<string, number | string | undefined>;
  ready?: boolean;
  live?: string[];
}) {
  const c = useColors();
  const { fontScale } = useWindowDimensions();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: k.space1 }}>
      {Object.entries(items).map(([label, n]) => (
        <View
          key={label}
          accessible
          style={{
            flexGrow: 1,
            flexBasis: 116 * fontScale,
            maxWidth: "100%",
            paddingVertical: 10,
            paddingHorizontal: 7,
            borderRadius: k.radiusMd,
            backgroundColor: c.inset,
            gap: 4,
          }}
        >
          <View style={[s.row, { gap: 6 }]}>
            <View
              style={{
                width: k.statusDot,
                height: k.statusDot,
                borderRadius: k.statusDot,
                backgroundColor: live.includes(label)
                  ? c.live
                  : label === "Escalated"
                    ? c.danger
                    : label === "In progress"
                      ? c.ink
                      : c.sub,
              }}
            />
            <Hint style={{ flexShrink: 1, fontWeight: "500" }}>{label}</Hint>
          </View>
          <Label
            style={{
              fontWeight: "600",
              fontSize: k.textH2,
              fontVariant: ["tabular-nums"],
              color:
                ready &&
                Number(n) > 0 &&
                ["Escalated", "Decisions", "Failed", "Failing", "Need a look", "Over budget"].includes(label)
                  ? c.danger
                  : n === 0
                    ? c.sub
                    : c.ink,
            }}
          >
            {ready ? (n ?? "–") : "–"}
          </Label>
        </View>
      ))}
    </View>
  );
}
export function Controls({ children }: { children: ReactNode }) {
  return (
    <View style={[s.row, { flexWrap: "wrap", justifyContent: "space-between", gap: k.space1 }]}>{children}</View>
  );
}
export function Choices({ items, value, set }: { items: string[]; value: string; set: (v: string) => void }) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignSelf: "flex-start",
        borderRadius: 22,
        backgroundColor: c.inset,
        paddingHorizontal: 2,
        gap: 2,
      }}
    >
      {items.map((x) => (
        <Pressable
          key={x}
          accessibilityLabel={x}
          accessibilityRole="button"
          accessibilityState={{ selected: value === x }}
          onPress={() => set(x)}
          style={{
            maxWidth: "100%",
            minWidth: 44,
            minHeight: 44,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Label
            style={{
              color: x === value ? c.ink : c.secondary,
              fontSize: k.textLabel,
              fontWeight: "500",
              backgroundColor: x === value ? c.overlay : "transparent",
              paddingHorizontal: 10,
              paddingVertical: k.rowInset,
              borderRadius: 16,
              overflow: "hidden",
              textAlign: "center",
              minWidth: 44,
            }}
          >
            {x}
          </Label>
        </Pressable>
      ))}
    </View>
  );
}
export function Menu({
  title,
  items,
  value,
  set,
  format = (x) => x,
}: {
  title: string;
  items: string[];
  value?: string;
  set: (v: string) => void;
  format?: (s: string) => string;
}) {
  const c = useColors();
  const choices = Array.from(new Set(["", ...items, ...(value ? [value] : [])]));
  const options = choices.map((v) => (v ? format(v) : title));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? format(value) : title}
      style={{ minHeight: 44, minWidth: 44, maxWidth: "100%", justifyContent: "center", alignSelf: "flex-start" }}
      onPress={() =>
        ActionSheetIOS.showActionSheetWithOptions(
          { title, options: [...options, "Cancel"], cancelButtonIndex: choices.length },
          (i) => {
            if (i < choices.length) set(choices[i]);
          },
        )
      }
    >
      <View
        style={[
          s.row,
          {
            borderRadius: k.radiusSm,
            borderWidth: 1,
            borderColor: c.control,
            paddingHorizontal: 10,
            paddingVertical: k.rowInset,
            gap: k.space1,
          },
        ]}
      >
        <Label style={{ fontSize: k.textLabel, flexShrink: 1 }}>{value ? format(value) : title}</Label>
        <SymbolView name="chevron.down" size={k.inlineIcon} tintColor={c.sub} />
      </View>
    </Pressable>
  );
}
export function Row({
  title,
  status,
  meta,
  detail,
  warn,
  active,
  onPress,
  onLongPress,
  id,
  children,
}: {
  title: string;
  status?: string;
  meta?: string;
  detail?: string;
  warn?: boolean;
  active?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  id?: string;
  children?: ReactNode;
}) {
  const c = useColors();
  const color = warn ? c.danger : active ? c.accent : c.sub;
  const content = (
    <>
      {!!status && <Hint style={{ color, fontWeight: "600" }}>● {status}</Hint>}
      <Label style={{ fontSize: k.textBody, fontWeight: "500", lineHeight: k.lhBody }}>{title}</Label>
      {!!detail && <Label style={{ fontSize: k.textControl }}>{detail}</Label>}
      {!!meta && <Hint>{meta}</Hint>}
    </>
  );
  const style = { gap: 4, minHeight: k.touch, padding: k.space12px };
  return (
    <View style={{ backgroundColor: c.inset, borderRadius: k.radiusSm, marginTop: k.space1 }}>
      {onPress ? (
        <Pressable
          testID={id}
          accessibilityRole="button"
          accessibilityLabel={[status, title, detail, meta].filter(Boolean).join(", ")}
          onPress={onPress}
          onLongPress={onLongPress}
          style={({ pressed }) => [style, { opacity: pressed ? 0.6 : 1 }]}
        >
          {content}
        </Pressable>
      ) : (
        <View style={style}>{content}</View>
      )}
      {children}
    </View>
  );
}
type Snapshot = { status: string; error: string | null };
export function Problem({ snap }: { snap?: Snapshot | null }) {
  const c = useColors();
  const { hub } = useSession();
  return snap?.error ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={snap.error + " Retry"}
      onPress={() => hub.applyEvent({ type: "resync" })}
      style={{ minHeight: 44, justifyContent: "center" }}
    >
      <Label style={{ color: c.danger }}>{snap.error} · Retry</Label>
    </Pressable>
  ) : null;
}
const scroll = {
  keyboardShouldPersistTaps: "handled",
  keyboardDismissMode: "on-drag",
  style: s.flex,
} as const;
export function Page({ pane, children }: { pane: Props; children: ReactNode }) {
  return (
    <ScrollView
      {...scroll}
      testID={"overview-" + pane.resource.name}
      contentContainerStyle={body}
      contentOffset={{ x: 0, y: pane.view.offset ?? 0 }}
      onScrollEndDrag={(e) => pane.change({ offset: Math.max(0, e.nativeEvent.contentOffset.y) })}
      onMomentumScrollEnd={(e) => pane.change({ offset: Math.max(0, e.nativeEvent.contentOffset.y) })}
    >
      {children}
    </ScrollView>
  );
}
export function Rows<T>({
  pane,
  header,
  footer,
  rows,
  render,
  id,
  snap,
  empty,
}: {
  pane: Props;
  header: ReactNode;
  footer?: ReactNode;
  rows: T[];
  render: (t: T) => ReactNode;
  id: (t: T) => string;
  snap: Snapshot;
  empty: string;
}) {
  const c = useColors();
  return (
    <FlatList
      {...scroll}
      testID={"overview-" + pane.resource.name}
      data={rows}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 15, paddingBottom: 50 }}
      keyExtractor={id}
      renderItem={({ item }) => <>{render(item)}</>}
      ListHeaderComponent={
        <>
          {header}
          <Problem snap={snap} />
        </>
      }
      ListEmptyComponent={
        <Hint
          style={{ padding: k.space2, marginTop: k.space1, borderRadius: k.radiusMd, backgroundColor: c.inset }}
        >
          {snap.error ? "" : snap.status === "ready" ? empty : "Loading…"}
        </Hint>
      }
      ListFooterComponent={<View style={{ marginTop: 12 }}>{footer}</View>}
      onScrollEndDrag={(e) => pane.change({ offset: Math.max(0, e.nativeEvent.contentOffset.y) })}
      onMomentumScrollEnd={(e) => pane.change({ offset: Math.max(0, e.nativeEvent.contentOffset.y) })}
      contentOffset={{ x: 0, y: pane.view.offset ?? 0 }}
    />
  );
}
export function Meter({ value, high = false, color }: { value: number; high?: boolean; color?: string }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.own, height: 6, borderRadius: 3, overflow: "hidden" }}>
      <View
        style={{
          backgroundColor: high ? "#cc8525" : (color ?? c.accent),
          height: 6,
          width: `${Math.max(0, Math.min(100, value))}%`,
        }}
      />
    </View>
  );
}
export function Bars({
  values,
  labels,
  start,
  color,
}: {
  values: number[];
  labels: string[];
  start?: string;
  color?: string;
}) {
  const c = useColors();
  const max = Math.max(0.01, ...values);
  const [picked, pick] = useState<number>();
  return (
    <View style={{ gap: 6 }}>
      <View testID="daily-plot" style={{ flexDirection: "row", height: 92 }}>
        {values.map((v, i) => (
          <Pressable
            key={i}
            accessibilityRole="button"
            testID={"bar-" + i}
            accessibilityLabel={labels[i]}
            accessibilityState={{ selected: i === picked }}
            onPress={() => pick(i)}
            style={{ flex: 1, justifyContent: "flex-end", paddingHorizontal: 1 }}
          >
            <View
              style={{
                height: Math.max(2, (v / max) * 90),
                borderRadius: 3,
                backgroundColor: i === picked ? c.ink : v ? (color ?? c.accent) : c.own,
              }}
            />
          </Pressable>
        ))}
      </View>
      <Controls>
        {start && <Hint>{start}</Hint>}
        <Hint>{labels[picked ?? values.length - 1] ?? labels.at(-1)}</Hint>
      </Controls>
    </View>
  );
}
