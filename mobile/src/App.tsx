import { Surface } from "./Surface";
import { metrics as k } from "./tokens";
import { useEffect, useRef, useState, type Ref } from "react";
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  TextInput,
  View,
  type ViewProps,
  useWindowDimensions,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { requireNativeView } from "expo";
import { randomUUID } from "expo-crypto";

import { pairingLink, serverUrl } from "../../desktop/src/shared/profiles";
import { native } from "./native";
import { Context, LiveUpdates, createSession, type Session } from "./session";
import { Live, type Connection } from "./live";
import { Label, Hint, styles as s, useColors, problem } from "./ui";
import Workspace from "./Workspace";

type KeyInput = { connect(server: string, id: string): Promise<number> };
const KeyField = requireNativeView<ViewProps & { ref: Ref<KeyInput> }>("AxeKey");

function Connect({
  link,
  connected,
  error,
}: {
  link: string;
  connected: (session: Session) => void;
  error: string;
}) {
  const c = useColors();
  const [url, setUrl] = useState("");
  const key = useRef<KeyInput>(null);
  const { fontScale } = useWindowDimensions();
  const [pair, setPair] = useState(link);
  const [usePair, switchMode] = useState(!!link);
  const [message, setMessage] = useState(error);
  const [working, setWorking] = useState(false);
  const pairing = pairingLink(pair.trim());
  async function connect() {
    setWorking(true);
    setMessage("");
    try {
      if (pair.trim() && !pairing?.pair) return setMessage("Paste the full link from axe token pair.");
      let server: string;
      try {
        server = pairing?.server ?? serverUrl(url);
      } catch {
        return setMessage("Enter a server URL such as https://axe.example.com.");
      }
      const id = "axe.drafts." + randomUUID();
      const status = pairing?.pair
        ? await native.pair(server, pairing.pair, id)
        : await key.current?.connect(server, id);
      if (!status) return setMessage("Enter your API key or paste a pairing link.");
      if (pairing && status === 400) return setMessage("This pairing link is invalid, expired or already used.");
      if (status !== 200)
        return setMessage(
          status === 401 || status === 403
            ? "Access denied. Check your API key and permissions."
            : "Unable to connect to this Axe server.",
        );
      connected(createSession({ server, id }, id));
    } catch {
      setMessage("Unable to connect or save this connection in Keychain.");
    } finally {
      setWorking(false);
    }
  }
  const field = {
    autoCapitalize: "none",
    autoCorrect: false,
    placeholderTextColor: c.sub,
    style: [s.field, { borderColor: c.control, borderWidth: 1, color: c.ink, backgroundColor: c.surface }],
  } as const;
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24 }}
    >
      <View
        style={{
          width: "100%",
          maxWidth: 480,
          alignSelf: "center",
          gap: k.space12px,
          borderWidth: 1,
          borderColor: c.line,
          backgroundColor: c.overlay,
          padding: 24,
          borderRadius: k.radiusLg,
        }}
      >
        <Label style={{ fontSize: k.textH3, fontWeight: "600" }}>Connect to Axe</Label>
        <Label style={{ color: c.sub, marginBottom: 8 }}>
          Use your server address and API key, or paste a pairing link.
        </Label>
        {usePair ? (
          <TextInput
            {...field}
            accessibilityLabel="Pairing link"
            placeholder="Pairing link"
            textContentType="oneTimeCode"
            secureTextEntry
            value={pair}
            onChangeText={setPair}
          />
        ) : (
          <>
            <Label style={{ fontSize: k.textControl, color: c.secondary }}>Server URL</Label>
            <TextInput
              {...field}
              testID="server"
              accessibilityLabel="Server URL"
              keyboardType="url"
              placeholder="https://axe.example.com"
              defaultValue={url}
              onChangeText={setUrl}
              editable={!pair}
            />
            <Label style={{ fontSize: k.textControl, color: c.secondary }}>API Key</Label>
            <KeyField
              ref={key}
              style={[
                s.field,
                {
                  height: 24 + 22 * fontScale,
                  borderColor: c.control,
                  borderWidth: 1,
                  backgroundColor: c.surface,
                },
              ]}
            />
          </>
        )}
        {pairing?.pair && <Label>Pair with {pairing.host}?</Label>}
        {(pairing?.server ?? url).startsWith("http:") && (
          <Hint>HTTP sends your key unencrypted. Use HTTPS outside a trusted network.</Hint>
        )}
        {!!message && (
          <Label accessibilityRole="alert" style={{ color: c.danger }}>
            {message}
          </Label>
        )}
        <Pressable
          testID="connect"
          accessibilityRole="button"
          disabled={working}
          onPress={connect}
          style={{
            backgroundColor: c.accent,
            borderRadius: k.radiusSm,
            minHeight: 44,
            padding: 14,
            alignItems: "center",
          }}
        >
          {working ? (
            <ActivityIndicator color={c.bg} />
          ) : (
            <Label style={[s.title, { color: c.bg }]}>Connect</Label>
          )}
        </Pressable>
        <Pressable
          onPress={() => {
            switchMode(!usePair);
            setPair("");
            setMessage("");
          }}
          style={{ minHeight: 44, paddingVertical: 10, alignItems: "center" }}
        >
          <Label style={{ color: c.accent, fontWeight: "600" }}>
            {usePair ? "Use an API key" : "Use a pairing link"}
          </Label>
        </Pressable>
        <Hint>Your key stays in the iOS Keychain.</Hint>
      </View>
    </ScrollView>
  );
}

function Root() {
  const [session, setSession] = useState<Session | null>();
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState<Connection>("Connecting");
  const c = useColors();
  useEffect(() => {
    const onURL = ({ url }: { url: string }) => setLink(url);
    const events = Linking.addEventListener("url", onURL);
    void Linking.getInitialURL().then((url) => {
      if (url) setLink(url);
    });
    void (async () => {
      const saved = await native.restore();
      if (!saved) return setSession(null);
      const next = createSession(saved, saved.id);
      await Promise.all([next.drafts.restore(), next.canvas.load()]);
      setSession(next);
    })().catch(() => {
      setError("Unable to restore the saved connection.");
      setSession(null);
    });
    return () => events.remove();
  }, []);
  async function disconnect(reason = "") {
    if (!session) return;
    try {
      await Promise.all([session.drafts.clear(), session.canvas.clear()]);
      await native.disconnect(session.auth.id);
    } catch {
      problem("Could not clear saved data. Please try again.");
      return;
    }
    setError(reason);
    setLink("");
    setSession(null);
    setStatus("Connecting");
  }
  useEffect(() => {
    if (!session) return;
    const live = new Live(session.auth, session.hub, setStatus);
    live.start();
    const events = AppState.addEventListener("change", (state) => {
      if (state === "active") live.start();
      if (state === "background") {
        session.drafts.flush();
        live.pause();
      }
    });
    return () => {
      events.remove();
      live.pause();
      session.hub.dispose();
    };
  }, [session]);
  const pair = pairingLink(link)?.pair ? link : "";
  return (
    <View testID="app-root" style={[s.flex, { backgroundColor: session ? c.overlay : c.bg }]}>
      <KeyboardAvoidingView behavior="padding" style={s.flex}>
        {session === undefined ? (
          <ActivityIndicator style={s.flex} />
        ) : session === null ? (
          <Surface color={c.bg}>
            <Connect
              key={pair ? "pair" : "manual"}
              link={pair}
              error={error}
              connected={(next) => {
                if (pair) setLink("");
                setSession(next);
              }}
            />
          </Surface>
        ) : (
          <Context.Provider value={session}>
            {status !== "Live" && (
              <SafeAreaView edges={["top", "left", "right"]} style={{ backgroundColor: c.nav }}>
                <Pressable
                  onPress={() => disconnect("Check your API key and reconnect.")}
                  style={{
                    minHeight: 44,
                    justifyContent: "center",
                    padding: k.space1,
                    backgroundColor: c.nav,
                  }}
                >
                  <Label
                    style={{
                      textAlign: "center",
                      fontSize: k.textLabel,
                      color: status === "Revoked" ? c.danger : c.warning,
                    }}
                  >
                    {status === "Revoked"
                      ? "Key revoked or expired. Tap to disconnect."
                      : status + "… · Disconnect"}
                  </Label>
                </Pressable>
              </SafeAreaView>
            )}
            <LiveUpdates.Provider value={status === "Live"}>
              <Workspace link={pair ? "" : link} disconnect={() => disconnect()} />
            </LiveUpdates.Provider>
          </Context.Provider>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}
