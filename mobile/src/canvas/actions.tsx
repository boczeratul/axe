import { kindIcons } from "@axe-os/tokens";
import { router, useNavigation } from "expo-router";
import { createContext, useState, type ReactNode } from "react";
import { Keyboard } from "react-native";
import { Hold, itemOf } from "../links";
import { session } from "../session";
import { plusIcon } from "../ui/glyphs";
import { Menu, MenuItem } from "../ui/menu";

export const Target = createContext<string | undefined>(undefined);

/** One entry per window. On Duo the status rail owns it. */
export const CanvasButton = createContext<(() => void) | undefined>(undefined);

/** Leave the sheet (and e.g. Search beneath it) for the exact conversation that opened it. */
export function useCanvasActions(target?: string) {
  const nav = useNavigation();
  if (!target || !itemOf(target)) return [];
  const open = (newTab: boolean) => {
    const { routes, index } = nav.getState()!;
    let i = index;
    while (i >= 0 && routes[i].name !== "index" && routes[i].name !== "chat/[id]") i--;
    Keyboard.dismiss();
    session.canvas.show(routes[i]?.key ?? "home", target, newTab);
    if (i < 0) router.replace("/");
    else if (index > i) router.dismiss(index - i);
  };
  return [
    { label: "Open in pane", icon: kindIcons.widget, onPress: () => open(false) },
    { label: "New tab", icon: plusIcon, onPress: () => open(true) },
  ];
}

export function CanvasActions({ target }: { target?: string }) {
  return useCanvasActions(target).map((a) => <MenuItem key={a.label} {...a} />);
}

/** In a chat the same two choices belong to the message's own menu. */
export function LinkMenu({ children }: { children: ReactNode }) {
  const [held, hold] = useState<{ target: string; y: number }>();
  return (
    <Hold.Provider value={(e, target) => {
      if (target && itemOf(target)) hold({ target, y: e.nativeEvent.pageY });
    }}>
      {children}
      {held && (
        <Menu label="Open link" at={held.y} side="center" onClose={() => hold(undefined)}>
          <CanvasActions target={held.target} />
        </Menu>
      )}
    </Hold.Provider>
  );
}
