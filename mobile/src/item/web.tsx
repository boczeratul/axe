import { validateWebUrl } from "@axe-os/client-core";
import { controlHeight, headerIcons, kindIcons, type Icon } from "@axe-os/tokens";
import { useContext, useEffect, useRef, useState } from "react";
import { Alert, Linking, Pressable, Share, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { BrowserView, nativeWeb, type Page, type Status } from "../../modules/axe-web";
import { Viewing } from "../canvas/filters";
import { Follow } from "../links";
import { session } from "../session";
import { useTheme } from "../theme";
import { chevronIcon, Glyph, reloadIcon, sendIcon } from "../ui/glyphs";
import { browser, type WebItem } from "../web-links";
import { Loading, Problem, Top, type MenuItem } from "./sheet";

type Source = { url: string; profile?: string };

async function sourceOf(item: WebItem): Promise<Source> {
  if (item.kind === "web") return { url: item.url };
  const profile = await session.portal;
  if (!nativeWeb || !profile) throw new Error();
  if (item.kind === "portal") return { url: item.url, profile };
  const location = await nativeWeb.tunnel(profile, item.tunnelId, item.next);
  const checked = browser.validateTunnelHandoffLocation(location, item.tunnelId);
  if (!checked.ok) throw new Error();
  return { url: checked.url };
}

function Navigation({ label, icon, disabled, press }: { label: string; icon: Icon; disabled?: boolean; press: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={press} style={({ pressed }) => [s.button, pressed && s.pressed]}>
      <Glyph icon={icon} size={20} color={disabled ? "textTertiary" : "textPrimary"} />
    </Pressable>
  );
}

/** Each layer owns its page and history. A tunnel handoff never becomes a title or a share link. */
export function WebViewItem({ item }: { item: WebItem }) {
  const follow = useContext(Follow);
  const pane = useContext(Viewing);
  const theme = useTheme();
  const page = useRef<Page>(null);
  const [source, setSource] = useState<Source>();
  const [status, set] = useState<Status>({});
  const [attempt, retry] = useState(0);
  const portal = item.kind === "portal";
  useEffect(() => {
    let live = true;
    void sourceOf(item).then((s) => live && setSource(s), () => live && set({ error: true }));
    return () => { live = false; };
  }, [item, attempt]);

  const command = (action: Parameters<Page["command"]>[0]) => {
    set((old) => ({ ...old, error: false, signIn: false }));
    if (!source || (item.kind === "tunnel" && !status.url)) {
      setSource(undefined);
      retry((n) => n + 1);
    } else void page.current?.command(action).catch(() => set({ error: true }));
  };
  const checked = validateWebUrl(status.url ?? (item.kind === "tunnel" ? "" : item.url), (url) => new URL(url));
  const address = checked.ok && checked.parsed.pathname !== "/__axe_tunnel_auth" ? checked.url : null;
  const host = checked.ok ? checked.parsed.host : "";
  const menu: MenuItem[] = [];
  if (address && !status.signIn) {
    menu.push(
      { label: "Open in Safari", icon: headerIcons.external, onPress: () => void Linking.openURL(address).catch(() => Alert.alert("Couldn’t open the link")) },
      { label: "Share", icon: sendIcon, onPress: () => void Share.share({ url: address }).catch(() => Alert.alert("Couldn’t share the link")) },
    );
    if (portal && source) menu.push({ label: "Sign out", icon: headerIcons.close, danger: true, onPress: () => command("signOut") });
  }
  return (
    // A folded Duo can put the status bar over the side of the sheet.
    // Measure this item so inset panes do not pay the window inset twice.
    <SafeAreaProvider style={s.fill}>
      <SafeAreaView style={s.fill} edges={["left", "right", "bottom"]}>
        <Top item={item} title={portal ? "Control Plane" : host || "Tunnel"} subtitle={portal ? host : undefined} icon={<Glyph icon={kindIcons.browser} size={20} color="textSecondary" />} menu={menu} />
        <View style={s.fill}>
          {BrowserView && source && (
            <BrowserView
              ref={page}
              testID="web-page"
              style={status.error || status.signIn ? s.hidden : s.fill}
              source={source}
              inCanvas={!!pane}
              onLeaveCanvas={() => { if (pane) session.canvas.hide(); }}
              onChange={({ nativeEvent }) => set((old) => ({ ...old, ...nativeEvent }))}
              onLink={({ nativeEvent }) => follow(nativeEvent.url)}
            />
          )}
          {status.signIn ? (
            <Problem text="You’re signed out of the Control Plane." label="Sign in" onRetry={() => command("signIn")} />
          ) : status.error ? (
            <Problem text={item.kind === "tunnel" && !status.url ? "This tunnel is closed, expired or unavailable." : "Couldn’t load this page."} onRetry={() => command("retry")} />
          ) : !source ? <Loading label="Opening…" /> : (
            <View style={[s.bar, { borderTopColor: theme.borderColor }]}>
              <Navigation label="Go back" icon={headerIcons.back} disabled={!status.back} press={() => command("back")} />
              <Navigation label="Go forward" icon={chevronIcon} disabled={!status.forward} press={() => command("forward")} />
              <Navigation label="Reload" icon={reloadIcon} press={() => command("reload")} />
            </View>
          )}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { height: 0 },
  bar: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth },
  button: { alignItems: "center", justifyContent: "center", flex: 1, minWidth: controlHeight.touch, height: controlHeight.touch + 4 },
  pressed: { opacity: 0.6 },
});
