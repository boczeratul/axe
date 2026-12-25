import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as SecureStore from "expo-secure-store";
import { randomUUID } from "expo-crypto";
import { SymbolView } from "expo-symbols";
import { pairingLink, serverUrl } from "../../desktop/src/shared/profiles";
import { type Credentials, request, transport } from "./transport";
import { Context, createSession, type Session } from "./session";
import { Live, type Connection } from "./live";
import { Label, Hint, styles as s, useColors, problem } from "./ui";
import Workspace from "./Workspace";

const profile = "axe.profile";
type Profile = Credentials & { drafts: string };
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
  const [key, setKey] = useState("");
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
      let secret = key.trim();
      if (pairing?.pair) {
        const redeemed = await request<{ secret: string }>({ server, key: "" }, "tokens/pairing/redeem", {
          code: pairing.pair,
          label: "Axe iOS",
        });
        if (!redeemed.ok) return setMessage(redeemed.error);
        secret = redeemed.value?.secret;
      }
      if (!secret) return setMessage("Enter your API key or paste a pairing link.");
      const auth = { server, key: secret };
      const check = await transport(auth).listChats();
      if (!check.ok) return setMessage(check.error);
      const drafts = "axe.drafts." + randomUUID();
      await SecureStore.setItemAsync(profile, JSON.stringify({ ...auth, drafts }), {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
      connected(createSession(auth, drafts));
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
    style: [s.field, { borderColor: c.line, color: c.ink, backgroundColor: c.nav }],
  } as const;
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24 }}
    >
      <View style={{ width: "100%", maxWidth: 430, alignSelf: "center", gap: 14 }}>
        <SymbolView name="bubble.left.and.bubble.right" size={42} tintColor={c.accent} />
        <Label style={{ fontSize: 30, fontWeight: "700" }}>Connect to Axe</Label>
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
            <TextInput
              {...field}
              testID="server"
              accessibilityLabel="Server URL"
              keyboardType="url"
              placeholder="Server URL"
              value={url}
              onChangeText={setUrl}
              editable={!pair}
            />
            <TextInput
              {...field}
              testID="key"
              accessibilityLabel="API key"
              placeholder="API key"
              textContentType="oneTimeCode"
              secureTextEntry
              value={key}
              onChangeText={setKey}
              editable={!pair}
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
          style={{ backgroundColor: c.accent, borderRadius: 16, padding: 14, alignItems: "center" }}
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
          style={{ paddingVertical: 10, alignItems: "center" }}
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
      const raw = await SecureStore.getItemAsync(profile);
      if (!raw) return setSession(null);
      const { server, key, drafts }: Profile = JSON.parse(raw);
      const next = createSession({ server, key }, drafts);
      await next.drafts.restore();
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
      await SecureStore.deleteItemAsync(profile);
      await session.drafts.clear();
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
    <SafeAreaView style={[s.flex, { backgroundColor: c.bg }]}>
      <KeyboardAvoidingView behavior="padding" style={s.flex}>
        {session === undefined ? (
          <ActivityIndicator style={s.flex} />
        ) : session === null ? (
          <Connect
            key={pair ? "pair" : "manual"}
            link={pair}
            error={error}
            connected={(next) => {
              if (pair) setLink("");
              setSession(next);
            }}
          />
        ) : (
          <Context.Provider value={session}>
            {status !== "Live" && (
              <Pressable
                onPress={() => disconnect("Check your API key and reconnect.")}
                style={{ padding: 8, backgroundColor: c.tint }}
              >
                <Label style={{ textAlign: "center", color: c.accent }}>
                  {status === "Revoked" ? "Key revoked or expired. Tap to disconnect." : status + "… · Disconnect"}
                </Label>
              </Pressable>
            )}
            <Workspace link={pair ? "" : link} disconnect={() => disconnect()} />
          </Context.Provider>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}
