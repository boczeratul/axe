import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { Resizing } from "./Split";
import { fade, minimumCap, needsToggle } from "./collapse";
import { metrics as k } from "./tokens";
import { Label, styles as s, useColors } from "./ui";

export const Previews = createContext<{
  cap: number;
  expanded: ReadonlySet<number>;
  toggle: (id: number, row: React.ElementRef<typeof View> | null) => void;
} | null>(null);

export function Preview({
  id,
  row,
  color,
  text,
  children,
}: {
  id: number;
  row: React.RefObject<React.ElementRef<typeof View> | null>;
  color: string;
  text: string;
  children: ReactNode;
}) {
  const c = useColors();
  const previews = useContext(Previews);
  const [height, measure] = useState(0);
  const resizing = useContext(Resizing);
  const natural = useRef(0);
  // Keep the current clipping decision while text rewraps. Only the last
  // measurement matters, including when the gesture is cancelled.
  useLayoutEffect(() => {
    if (!resizing) measure(natural.current);
  }, [resizing]);
  if (!previews) return <View style={{ gap: 4 }}>{children}</View>;
  const { cap, expanded, toggle } = previews;
  const open = expanded.has(id);
  const long = open || needsToggle(height, cap);
  const clipped = !open && long;
  const label = open ? "Show less" : "Show more";
  return (
    <View>
      {/* Bound the first layout too. The inner view never shrinks, so late
          images and text reflows keep reporting the full natural height. */}
      <View
        accessible={clipped}
        accessibilityLabel={clipped ? text.trim().slice(0, 120) || "Attachments" : undefined}
        style={!open ? { maxHeight: long ? cap : Math.max(cap, height), overflow: "hidden" } : undefined}
      >
        <View
          onLayout={(e) => {
            const next = e.nativeEvent.layout.height;
            // No second render for ordinary rows, even on the shortest pane.
            natural.current = next > minimumCap ? next : 0;
            if ((!resizing || !height) && natural.current !== height) measure(natural.current);
          }}
          style={{ flexShrink: 0, gap: 4 }}
          accessibilityElementsHidden={clipped}
        >
          {children}
        </View>
        {clipped && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: fade,
              experimental_backgroundImage: `linear-gradient(180deg, ${color}00 0%, ${color} 100%)`,
            }}
          />
        )}
      </View>
      {long && (
        <Pressable
          testID={`toggle-${id}`}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ expanded: open }}
          onPress={() => toggle(id, row.current)}
          style={[s.row, { alignSelf: "flex-start", minHeight: k.touch, gap: 4 }]}
        >
          <SymbolView name={open ? "chevron.up" : "chevron.down"} size={k.inlineIcon} tintColor={c.secondary} />
          <Label style={{ color: c.secondary, fontSize: k.textControl, fontWeight: "500", flexShrink: 1 }}>
            {label}
          </Label>
        </Pressable>
      )}
    </View>
  );
}
