import { createContext, useContext, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Animated, Platform, StyleSheet, View, type ViewProps } from "react-native";
import { requireNativeView } from "expo";
import { useColors } from "./ui";

type Resize = { x: number; moving?: boolean; cancelled?: boolean };
export type Region = {
  x: number;
  y: number;
  width: number;
  height: number;
  statusEnd: number;
  availableHeight: number;
  windowWidth: number;
};
const Regions =
  Platform.OS === "ios"
    ? requireNativeView<
        ViewProps & {
          divider: number[];
          onHoverGrip: (event: { nativeEvent: { inside: boolean } }) => void;
          onResize: (e: { nativeEvent: Resize }) => void;
          onRegion: (event: { nativeEvent: Region }) => void;
        }
      >("AxeLayout")
    : null;

// Only the layout boxes consume the live offset. Their children keep
// their identity while Yoga wraps the existing text at the new widths.
const Offset = createContext({ rail: 0, main: 0, sidebar: 0 });
export const Resizing = createContext(false);

export function SplitPane({
  rail,
  sidebar,
  style,
  ...props
}: ComponentProps<typeof Animated.View> & { rail?: boolean; sidebar?: boolean }) {
  const offsets = useContext(Offset);
  const delta = rail ? offsets.rail : sidebar ? offsets.sidebar : offsets.main;
  const width = StyleSheet.flatten(style)?.width;
  const live = delta && typeof width === "number" ? { width: width + delta } : undefined;
  return <Animated.View {...props} style={[style, live]} />;
}

type Bounds = { min: number; x: number; max: number };
type Props = ViewProps & {
  divider?: Bounds & { end: number; space: number };
  rail?: Bounds;
  railShift: (delta: number) => number;
  commitRail: (x: number) => void;
  commit: (x: number) => void;
  onRegion: (region: Region) => void;
};

function useDrag(divider: Bounds | undefined, commit: (x: number) => void) {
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

  return { live, resize };
}

export function Split({ divider, rail, railShift, commitRail, commit, onRegion, children, ...props }: Props) {
  const left = useDrag(rail, commitRail);
  const right = useDrag(divider, commit);
  const delta = rail && left.live !== undefined ? left.live - rail.x : 0;
  const main = delta ? railShift(delta) : divider && right.live !== undefined ? right.live - divider.x : 0;
  return (
    <View {...props}>
      <Resizing.Provider value={left.live !== undefined || right.live !== undefined}>
        <Offset.Provider value={{ rail: delta, main, sidebar: -delta - main }}>{children}</Offset.Provider>
      </Resizing.Provider>
      {rail && <Grip bounds={rail} {...left} commit={commitRail} onRegion={onRegion} />}
      <Grip bounds={divider} {...right} shift={delta ? delta + main : 0} commit={commit} onRegion={onRegion} />
    </View>
  );
}

function Grip({
  bounds,
  live,
  resize,
  commit,
  onRegion,
  shift,
}: ReturnType<typeof useDrag> & {
  bounds?: Bounds | Props["divider"];
  shift?: number;
  commit: Props["commit"];
  onRegion: Props["onRegion"];
}) {
  const c = useColors();
  const [hover, setHover] = useState(false);
  const x = live ?? (bounds?.x ?? 0) + (shift ?? 0);
  const trailing = bounds && "end" in bounds;
  return (
    <>
      {bounds && (
        <View
          pointerEvents="none"
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={trailing ? "Threads sidebar width" : "Chats sidebar width"}
          accessibilityValue={{
            text: trailing ? Math.round((100 * (bounds.end - x)) / bounds.space) + "%" : Math.round(x) + " points",
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) =>
            commit(x + (e.nativeEvent.actionName === "increment" ? 24 : -24) * (trailing ? -1 : 1))
          }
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
          {(live !== undefined || hover) && (
            <View style={{ width: 4, height: 36, borderRadius: 2, backgroundColor: c.sub }} />
          )}
        </View>
      )}
      {Regions && (
        <Regions
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          divider={bounds ? [bounds.min, x, bounds.max] : []}
          onHoverGrip={(e) => setHover(e.nativeEvent.inside)}
          onResize={({ nativeEvent }) => resize(nativeEvent)}
          onRegion={(e) => onRegion(e.nativeEvent)}
        />
      )}
    </>
  );
}
