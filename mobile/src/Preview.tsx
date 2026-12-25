import { createContext, useContext, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { SymbolView } from "expo-symbols";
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
  const { cap, expanded, toggle } = useContext(Previews)!;
  const [height, measure] = useState(0);
  const open = expanded.has(id);
  const long = needsToggle(height, cap);
  const clipped = !open && long;
  const label = open ? "Show less" : "Show more";
  return (
    <View>
      {/* Bound the first layout too. The inner view never shrinks, so late
          images and text reflows keep reporting the full natural height. */}
      <View
        accessible={clipped}
        accessibilityLabel={clipped ? text.trim().slice(0, 120) || "Attachments" : undefined}
        style={!open ? { maxHeight: long || height <= cap ? cap : height, overflow: "hidden" } : undefined}
      >
        <View
          onLayout={(e) => {
            const next = e.nativeEvent.layout.height;
            // No second render for ordinary rows, even on the shortest pane.
            if (next > minimumCap || height) measure(next > minimumCap ? next : 0);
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
