import { requireNativeModule, requireNativeView } from "expo";
import { useEffect, useRef, useState, type Ref } from "react";
import { AccessibilityInfo, AppState, View, useColorScheme, type ViewProps } from "react-native";
import type { WidgetManifest } from "../../../desktop/src/shared/canvas/contract";
import { MAX_WIDGET_BUNDLE_BYTES, WIDGET_SANDBOX_CSP } from "../../../desktop/src/shared/widget-sandbox";
import { metrics as m } from "../tokens";
import { useSession } from "../session";
import { Bar, Label, Hint, styles as s } from "../ui";
import { Action, Notice, type Viewer } from "./common";
import { decode, grants } from "./widgetBridge";
import assets from "./widget-assets.json";

const source = { ...assets, policy: WIDGET_SANDBOX_CSP };
const loader = requireNativeModule<{ bundle(id: string, hash: string, limit: number): Promise<string> }>(
  "AxeWidget",
);
type Page = { send(raw: string): Promise<void> };
const Sandbox = requireNativeView<
  ViewProps & {
    ref: Ref<Page>;
    assets: typeof source;
    onMessage: (e: { nativeEvent: { text: string } }) => void;
    onFailure: () => void;
    onTheme: (e: { nativeEvent: { dark: boolean } }) => void;
  }
>("AxeWidget");
type Props = Viewer<"widget"> & { manifest: WidgetManifest; hash: string };
export function Widget(props: Props) {
  const [attempt, retry] = useState(0);
  return <Runtime key={attempt} {...props} retry={() => retry(attempt + 1)} />;
}

function Runtime({
  manifest,
  hash,
  view,
  change,
  follow,
  retry,
  focused = true,
  paneId,
}: Props & { retry: () => void }) {
  const { auth, hub } = useSession();
  const [heading, setHeading] = useState<{ title: string; badge?: string }>({ title: manifest.title });
  const [status, setStatus] = useState("");
  const [allowed] = useState(() => grants(manifest));
  const [bundle, loaded] = useState<string>();
  const [failed, fail] = useState(false);
  const [ready, start] = useState(false);
  const [visible, show] = useState(AppState.currentState === "active");
  const [reducedMotion, motion] = useState(false);
  const [appearance, setAppearance] = useState<string>();
  const systemTheme = useColorScheme();
  const theme = appearance ?? (systemTheme === "dark" ? "dark" : "light");
  const page = useRef<Page>(null);
  const [subs] = useState(() => new Map<string, { unsubscribe(): void; setPaused(value: boolean): void }>());
  const [port] = useState(() => ({ started: false }));
  function send(value: unknown) {
    void page.current?.send(JSON.stringify(value)).catch(() => fail(true));
  }
  useEffect(() => {
    let live = true;
    loader.bundle(auth.id, hash, MAX_WIDGET_BUNDLE_BYTES).then(
      (code) => {
        if (live) loaded(code);
      },
      () => {
        if (live) fail(true);
      },
    );
    const timer = setTimeout(() => {
      if (!port.started) fail(true);
    }, 30000);
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (live) motion(value);
    });
    const a = AccessibilityInfo.addEventListener("reduceMotionChanged", motion);
    const b = AppState.addEventListener("change", (state) => show(state === "active"));
    return () => {
      live = false;
      clearTimeout(timer);
      a.remove();
      b.remove();
    };
  }, [auth.id, hash, port]);
  useEffect(() => {
    const clear = () => {
      for (const sub of subs.values()) sub.unsubscribe();
      subs.clear();
    };
    if (failed) clear();
    return clear;
  }, [subs, failed]);
  useEffect(() => {
    if (!ready || failed) return;
    send({ type: "env", theme, visible, focused: focused && visible, reducedMotion });
    for (const sub of subs.values()) sub.setPaused(!visible);
  }, [ready, failed, theme, visible, focused, reducedMotion, subs]);
  function message(text: string) {
    const m = decode(text, allowed, auth.server);
    if (!m || failed || !bundle) return;
    if (m.type === "ready_port") {
      if (port.started) return;
      port.started = true;
      send({
        type: "init",
        paneId: paneId ?? manifest.id,
        windowId: "main",
        theme,
        visible,
        focused,
        reducedMotion,
        configRev: 1,
        config: manifest.defaults,
        bindings: {},
        uiState: view.widgetState,
        bundleCode: bundle,
        authorizedViews: [...allowed],
      });
      start(true);
      return;
    }
    if (!port.started) return;
    switch (m.type) {
      case "title":
        setHeading({ title: m.title, badge: m.badge });
        break;
      case "readiness":
        setStatus(m.state);
        break;
      case "error":
        fail(true);
        break;
      case "state":
        change({ widgetState: m.state });
        break;
      case "open":
        if (visible) follow(m.href);
        break;
      case "touch":
        if (visible) hub.touch(m.scope, { force: m.force });
        break;
      case "denied":
        send({ type: "hub_denied", subId: m.subId, message: "View unavailable" });
        break;
      case "unsubscribe":
        subs.get(m.subId)?.unsubscribe();
        subs.delete(m.subId);
        break;
      case "subscribe": {
        const { subId, spec } = m;
        if (subs.has(subId) || subs.size >= 128) return;
        // Other subscribers can keep the same slice live while we're hidden.
        // Hold only the last snapshot and deliver it once when visible again.
        let paused = !visible;
        let pending: unknown;
        let sub: ReturnType<typeof hub.subscribe> | undefined;
        function post(snapshot: unknown, rev: number) {
          const value = { type: "hub_snapshot", subId, snapshot, rev };
          if (paused) pending = value;
          else send(value);
        }
        function setPaused(next: boolean) {
          paused = next;
          if (!paused && !sub) {
            sub = hub.subscribe(spec, post);
            post(sub.snapshot, sub.rev);
          } else {
            if (!paused && pending) {
              send(pending);
              pending = undefined;
            }
            sub?.setPaused(paused);
          }
        }
        subs.set(subId, { setPaused, unsubscribe: () => sub?.unsubscribe() });
        setPaused(paused);
      }
    }
  }
  if (failed)
    return (
      <View style={s.flex}>
        <Notice text="Couldn’t load this widget." />
        <Action title="Retry" onPress={retry} />
      </View>
    );
  if (!bundle) return <Notice />;
  return (
    <View style={s.flex}>
      <Bar leftInset={m.space2} style={{ gap: 8 }}>
        <Label numberOfLines={1} style={[s.flex, s.title]}>
          {heading.title}
        </Label>
        {heading.badge && (
          <Hint numberOfLines={1} style={{ maxWidth: "35%" }}>
            {heading.badge}
          </Hint>
        )}
        <Hint>{manifest.version}</Hint>
        {status === "error" && <Action title="Retry" onPress={retry} />}
      </Bar>
      <Sandbox
        ref={page}
        style={s.flex}
        assets={source}
        onMessage={(e) => message(e.nativeEvent.text)}
        onTheme={(e) => setAppearance(e.nativeEvent.dark ? "dark" : "light")}
        onFailure={() => fail(true)}
      />
    </View>
  );
}
