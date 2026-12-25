import type { ReactNode } from "react";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

// Measure in this pane's coordinates. Only the outer pane on each side
// intersects a system inset. The keyboard also changes the provider's frame.
export function Surface({
  color,
  children,
  fullHeight = false,
}: {
  color: string;
  children: ReactNode;
  fullHeight?: boolean;
}) {
  return (
    <SafeAreaProvider style={{ backgroundColor: color }}>
      <SafeAreaView edges={fullHeight ? ["top", "left", "right"] : undefined} style={{ flex: 1 }}>
        {children}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
