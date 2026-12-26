import { createContext, useContext, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Animated, Platform, StyleSheet, View, type ViewProps } from "react-native";
import { requireNativeView } from "expo";
import { useColors } from "./ui";

type Resize = { x: number; moving?: boolean; cancelled?: boolean };
export type Region = { x: number; y: number; width: number; height: number };
const Regions =
  Platform.OS === "ios"
    ? requireNativeView<
        ViewProps & {
          divider: number[];
          onResize: (e: { nativeEvent: Resize }) => void;
          onRegion: (event: { nativeEvent: Region }) => void;
        }
      >("AxeLayout")
    : null;

// Only the two layout boxes consume the live offset. Their children keep
// their identity while Yoga wraps the existing text at the new widths.
const Offset = createContext(0);
export const Resizing = createContext(false);

export function SplitPane({ sidebar, style, ...props }: ComponentProps<typeof Animated.View> & { sidebar?: boolean }) {
  const delta = useContext(Offset);
  const width = StyleSheet.flatten(style)?.width;
  const live = delta && typeof width === "number" ? { width: width + (sidebar ? -delta : delta) } : undefined;
  return <Animated.View {...props} style={[style, live]} />;
}

type Props = ViewProps & {
  divider?: { min: number; x: number; max: number; end: number; space: number };
  commit: (x: number) => void;
  onRegion: (region: Region) => void;
};

export function Split({ divider, commit, onRegion, children, ...props }: Props) {
  const c = useColors();
  const [live, setLive] = useState<number>();
  const frame = useRef<number | undefined>(undefined);
  const latest = useRef(0);
  function stop() {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
  }
  useLayoutEffect(() => {
    setLive(undefined);
    return stop;
  }, [divider?.min, divider?.max]);

  function resize({ x, moving, cancelled }: Resize) {
    if (!divider) return;
    if (!moving) {
      stop();
      setLive(undefined);
      if (!cancelled) commit(x);
      return;
    }
    latest.current = Math.max(divider.min, Math.min(divider.max, Math.round(x)));
    if (frame.current === undefined) {
      frame.current = requestAnimationFrame(() => {
        frame.current = undefined;
        setLive(latest.current);
      });
    }
  }

  const x = live ?? divider?.x ?? 0;
  return (
    <View {...props}>
      <Resizing.Provider value={!!divider && live !== undefined}>
        <Offset.Provider value={divider ? x - divider.x : 0}>{children}</Offset.Provider>
      </Resizing.Provider>
      {divider && (
        <View
          pointerEvents="none"
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Threads sidebar width"
          accessibilityValue={{ text: Math.round((100 * (divider.end - x)) / divider.space) + "%" }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => commit(x + (e.nativeEvent.actionName === "increment" ? -24 : 24))}
          style={{
            position: "absolute",
            left: x - 22,
            width: 44,
            top: 0,
            bottom: 0,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {live !== undefined && (
            <View style={{ width: 4, height: 36, borderRadius: 2, backgroundColor: c.sub }} />
          )}
        </View>
      )}
      {Regions && (
        <Regions
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          divider={divider ? [divider.min, x, divider.max] : []}
          onResize={({ nativeEvent }) => resize(nativeEvent)}
          onRegion={(e) => onRegion(e.nativeEvent)}
        />
      )}
    </View>
  );
}
