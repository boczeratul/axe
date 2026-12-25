import type { ReactNode } from "react";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

// Measure in this pane's coordinates. Only the outer pane on each side
// intersects a system inset. The keyboard also changes the provider's frame.
export function Surface({ color, children }: { color: string; children: ReactNode }) {
  return (
    <SafeAreaProvider style={{ backgroundColor: color }}>
      <SafeAreaView style={{ flex: 1 }}>{children}</SafeAreaView>
    </SafeAreaProvider>
  );
}
