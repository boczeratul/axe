import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Alert, Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSession } from "../hooks";
import { badLink, listenForPairing } from "../pairing";
import { session } from "../session";
import { DETENTS, PINS_DETENTS } from "../sheet-size";
import { useTheme } from "../theme";

/** A link can open over any screen. Leave a saved server and its drafts alone. */
function WhileConnected() {
  const { ready, server } = useSession();
  useEffect(() => {
    if (!ready || !server) return;
    return listenForPairing((link) => {
      if (!link) return Alert.alert("Pairing link", badLink);
      Alert.alert("Already connected", `To connect to ${link.address.host}, disconnect from ${server.url} first, then open the link again.`);
    });
  }, [ready, server]);
  return null;
}

export default function Layout() {
  const theme = useTheme();
  useEffect(() => void session.open(), []);
  const sheet = (detents: number[]) =>
    ({
      presentation: "formSheet",
      sheetAllowedDetents: detents,
      sheetInitialDetentIndex: 0,
      sheetGrabberVisible: true,
      sheetCornerRadius: Platform.OS === "android" ? 28 : undefined,
      // iOS gives what is in a sheet no height of its own unless its end is tied to the sheet's.
      contentStyle: { backgroundColor: theme.surface1, ...(Platform.OS === "ios" && { bottom: 0 }) },
    }) as const;
  return (
    <GestureHandlerRootView>
      <WhileConnected />
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }}>
        <Stack.Screen name="search" options={{ animation: "fade" }} />
        <Stack.Screen name="open" options={sheet(DETENTS)} />
        <Stack.Screen name="new-bot" options={sheet(PINS_DETENTS)} />
        <Stack.Screen name="bot/[name]" options={sheet(PINS_DETENTS)} />
        <Stack.Screen name="pins" options={sheet(PINS_DETENTS)} />
      </Stack>
    </GestureHandlerRootView>
  );
}
