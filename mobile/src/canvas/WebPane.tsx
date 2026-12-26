import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactElement,
  useState,
  type Ref,
} from "react";
import { Linking, Share, View, type ViewProps } from "react-native";
import { requireNativeView } from "expo";
import {
  validateBrowserUrl,
  validateTunnelHandoffLocation,
  isControlPlaneUrl,
} from "../../../desktop/src/shared/browser";
import { native } from "../native";
import { useSession } from "../session";
import { Icon, styles as s, Hint, problem, actionSheet } from "../ui";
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
// Each bar owns a slot. Only its focused, mounted browser supplies the button.
export const PageActions = createContext<(button: ReactElement | null) => void>(() => {});
export function WebPane({ focused, resource, view, change, follow }: Viewer<"web" | "portal" | "tunnel">) {
  const { auth } = useSession();
  const portal = resource.kind === "portal";
  const publish = useContext(PageActions);
  const page = useRef<Page>(null);
  const [initial, setInitial] = useState(() =>
    resource.kind === "tunnel" ? "" : (view.url ?? resource.url),
  );
  const [current, set] = useState<Status>({});
  const [attempt, retry] = useState(0);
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
  }, [auth.id, resource, attempt]);
  const enabled =
    valid.ok &&
    valid.parsed.pathname !== "/__axe_tunnel_auth" &&
    (!portal || isControlPlaneUrl(initial, auth.server));
  const command = useCallback(
    (action: string) => {
      set((old) => ({ ...old, error: false, signIn: false }));
      void page.current?.command(action === "reload" && current.error ? "retry" : action);
    },
    [current.error],
  );
  useLayoutEffect(() => {
    if (!focused) return;
    publish(
      <Icon
        name="ellipsis.circle"
        label="Page actions"
        disabled={!enabled}
        onPress={() =>
          actionSheet({
            ...(current.back ? { Back: () => command("back") } : {}),
            ...(current.forward ? { Forward: () => command("forward") } : {}),
            Reload: () => command("reload"),
            "Open in Safari": () => Linking.openURL(address).catch(() => problem("Could not open the link.")),
            Share: () => Share.share({ url: address }),
            ...(portal ? { "Sign out": () => command("signOut") } : {}),
          })
        }
      />,
    );
    return () => publish(null);
  }, [publish, focused, enabled, current, address, portal, command]);
  if (problemText)
    return (
      <Failure
        text={problemText}
        retry={() => {
          fail("");
          retry(attempt + 1);
        }}
      />
    );
  if (!initial) return <Notice />;
  if (!valid.ok || (portal && !isControlPlaneUrl(initial, auth.server)))
    return <Notice text="Invalid address." />;
  return (
    <View style={s.flex} onTouchEnd={(event) => event.stopPropagation()}>
      <Web
        ref={page}
        style={current.signIn || current.error ? { height: 0 } : s.flex}
        source={portal ? { url: initial, profile: auth.id } : { url: initial }}
        onChange={({ nativeEvent: e }) => {
          // WebKit reports the previous URL again after a rejected navigation.
          // Only the next user action should dismiss the error or sign-in prompt.
          set((old) => ({ ...old, ...e }));
          if (e.url) {
            const checked = validateBrowserUrl(e.url);
            if (checked.ok)
              change(resource.kind === "tunnel" ? { host: checked.parsed.host } : { url: e.url });
          }
        }}
        onLink={(e) => follow(e.nativeEvent.url)}
      />
      {current.signIn ? (
        <View style={{ alignItems: "center", justifyContent: "center", flex: 1 }}>
          <Action title="Sign in" onPress={() => command("signIn")} />
        </View>
      ) : current.error ? (
        <Failure text="Unable to load this page." retry={() => command("reload")} />
      ) : null}
    </View>
  );
}

function Failure({ text, retry }: { text: string; retry: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Hint accessibilityLiveRegion="polite">{text}</Hint>
      <Action title="Retry" onPress={retry} />
    </View>
  );
}
