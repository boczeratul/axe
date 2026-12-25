import { metrics as k } from "../tokens";
import { useEffect, useRef, useState, type Ref } from "react";
import { Linking, Share, TextInput, View, type ViewProps } from "react-native";
import { requireNativeView } from "expo";
import {
  validateBrowserUrl,
  validateTunnelHandoffLocation,
  isControlPlaneUrl,
} from "../../../desktop/src/shared/browser";
import { route } from "./links";
import { native } from "../native";
import { useSession } from "../session";
import { Icon, styles as s, useColors, problem, actionSheet } from "../ui";
import { Action, Notice, type Viewer } from "./common";

type Page = { command: (action: string) => Promise<void> };
type Status = { url?: string; back?: boolean; forward?: boolean; signIn?: boolean; error?: boolean };
const Web = requireNativeView<
  ViewProps & {
    ref: Ref<Page>;
    source: { url: string; profile?: string };
    onChange: (e: { nativeEvent: Status }) => void;
    onLink: (e: { nativeEvent: { url: string } }) => void;
  }
>("AxeWeb");
export function WebPane({ resource, view, change, follow }: Viewer<"web" | "portal" | "tunnel">) {
  const { auth } = useSession();
  const portal = resource.kind === "portal";
  const c = useColors();
  const page = useRef<Page>(null);
  const [initial, setInitial] = useState(() => (resource.kind === "tunnel" ? "" : (view.url ?? resource.url)));
  const [current, set] = useState<Status>({});
  const [draft, edit] = useState<string>();
  const [problemText, fail] = useState("");
  const address = current.url || initial;
  const valid = validateBrowserUrl(address);
  useEffect(() => {
    if (resource.kind !== "tunnel") return;
    let visible = true;
    void native
      .tunnel(auth.id, resource.tunnel, resource.next)
      .then((location) => {
        const checked = validateTunnelHandoffLocation(location, resource.tunnel);
        if (!checked.ok) throw new Error();
        if (visible) setInitial(checked.url);
      })
      .catch(() => {
        if (visible) fail("Tunnel closed, expired or unavailable.");
      });
    return () => {
      visible = false;
    };
  }, [auth.id, resource]);
  const command = (action: string) => {
    if (["reload", "signIn", "signOut"].includes(action)) set({});
    void page.current?.command(action === "reload" && current.error ? "retry" : action);
  };
  const handoff = valid.ok && valid.parsed.pathname === "/__axe_tunnel_auth";
  function go(value: string) {
    const checked = validateBrowserUrl(/^[\w+.-]+:/.test(value) ? value : "https://" + value);
    if (!checked.ok) return problem("Enter an HTTP or HTTPS address without credentials.");
    edit(undefined);
    const link = route(checked.url, auth.server);
    if (link.kind !== (portal ? "portal" : "web")) return follow(checked.url);
    if (link.url === initial && link.url === address) return command("reload");
    setInitial(link.url);
    set({});
  }
  if (!initial) return <Notice text={problemText} />;
  if (!valid.ok || (portal && !isControlPlaneUrl(initial, auth.server))) return <Notice text="Invalid address." />;
  return (
    <View style={s.flex}>
      <View style={[s.row, { backgroundColor: c.nav, paddingHorizontal: 4 }]}>
        <Icon name="chevron.left" label="Back" disabled={!current.back} onPress={() => command("back")} />
        <Icon
          name="chevron.right"
          label="Forward"
          disabled={!current.forward}
          onPress={() => command("forward")}
        />
        <TextInput
          accessibilityLabel="Address"
          style={[
            s.flex,
            {
              color: c.ink,
              fontSize: k.textBody,
              minHeight: k.touch,
              backgroundColor: c.own,
              padding: 8,
              borderRadius: 10,
            },
          ]}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          selectTextOnFocus
          returnKeyType="go"
          value={draft ?? (handoff ? "Opening tunnel…" : address)}
          onChangeText={edit}
          onSubmitEditing={(e) => go(e.nativeEvent.text)}
          onBlur={() => edit(undefined)}
        />
        <Icon name="arrow.clockwise" label="Reload" onPress={() => command("reload")} />
        <Icon
          name="ellipsis.circle"
          label="Page actions"
          disabled={handoff}
          onPress={() =>
            actionSheet({
              "Open in Safari": () => Linking.openURL(address).catch(() => problem("Could not open the link.")),
              Share: () => Share.share({ url: address }),
              ...(portal ? { "Sign out": () => command("signOut") } : {}),
            })
          }
        />
      </View>
      <Web
        ref={page}
        style={current.signIn || current.error ? { height: 0 } : s.flex}
        source={portal ? { url: initial, profile: auth.id } : { url: initial }}
        onChange={({ nativeEvent: e }) => {
          // WebKit reports the previous URL again after a rejected navigation.
          // Only the next user action should dismiss the error or sign-in prompt.
          set((old) => ({ ...old, ...e }));
          if (e.url && resource.kind !== "tunnel") change({ url: e.url });
        }}
        onLink={(e) => follow(e.nativeEvent.url)}
      />
      {current.signIn ? (
        <View style={{ alignItems: "center", justifyContent: "center", flex: 1 }}>
          <Action title="Sign in" onPress={() => command("signIn")} />
        </View>
      ) : current.error ? (
        <Notice text="Unable to load this page. Tap Reload to retry." />
      ) : null}
    </View>
  );
}
