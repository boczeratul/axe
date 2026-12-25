import { Surface } from "./Surface";
import { metrics as k } from "./tokens";
import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Keyboard, Linking, Modal, Pressable, ScrollView, View } from "react-native";
import { requireNativeModule, NativeModule } from "expo";
import { type Device, VoiceInput, type VoiceEvent, languages, maxBars } from "./voice";
import { useSession } from "./session";
import { Hint, Icon, Label, styles as s, useColors } from "./ui";

declare class VoiceModule extends NativeModule<{ onVoice: (event: VoiceEvent) => void }> {}
const native = requireNativeModule<Device & VoiceModule>("AxeVoice");
const input = new VoiceInput(native);
native.addListener("onVoice", input.receive);
export const VoiceContext = createContext(input);

export function useVoice(key: string) {
  const voice = useContext(VoiceContext);
  const state = useSyncExternalStore(voice.subscribe, () => voice.snapshot(key));
  useLayoutEffect(() => () => voice.cancel(key), [voice, key]);
  return state;
}

export function VoiceButtons({ id }: { id: string }) {
  const { drafts } = useSession();
  const voice = useContext(VoiceContext);
  const begin = (action: "record" | "options") => {
    Keyboard.dismiss();
    voice.begin(id, drafts, action);
  };
  return (
    <>
      <Icon name="mic" label="Voice input" id={"voice-" + id} onPress={() => begin("record")} />
      <Icon
        name="chevron.down"
        label="Voice input options"
        id={"options-" + id}
        onPress={() => begin("options")}
      />
    </>
  );
}

type State = NonNullable<ReturnType<typeof useVoice>>;
export function VoicePanel({ id, state }: { id: string; state: State }) {
  const c = useColors();
  const { drafts } = useSession();
  const voice = useContext(VoiceContext);
  const cancel = () => voice.cancel(id);
  const [bars, setBars] = useState(20);
  if (state.phase === "notice")
    return (
      <View style={[s.row, { paddingLeft: 10 }]}>
        <View style={s.flex}>
          <Hint accessibilityRole="alert">{state.message}</Hint>
          {state.settings && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Settings"
              style={{ minHeight: 44, justifyContent: "center" }}
              onPress={() => Linking.openSettings()}
            >
              <Label style={{ color: c.accent }}>Open Settings</Label>
            </Pressable>
          )}
        </View>
        <Icon name="xmark" label="Dismiss" onPress={cancel} />
      </View>
    );
  if (state.phase === "options") {
    const { language, status, removable } = state;
    const downloading = status === "installing";
    const label = languages.find((l) => l.id === language)?.label;
    const progress = Math.min(100, Math.max(0, Math.round(100 * (state.progress ?? 0))));
    const detail = {
      checking: "Checking model…",
      installed: "Installed on this device",
      unsupported: "No on-device model is available for this language.",
      available: "Download the speech model from Apple to use this language on this device.",
      downloading: "iOS is downloading this model.",
      installing: "Downloading… " + progress + "%",
    }[status];
    return (
      <Modal visible presentationStyle="pageSheet" animationType="slide" onRequestClose={cancel}>
        <Surface color={c.overlay}>
          <View style={[s.flex, { backgroundColor: c.overlay, paddingHorizontal: 20, paddingTop: 16 }]}>
            <View style={s.row}>
              <Label numberOfLines={2} style={[s.flex, s.title]}>
                Voice input options
              </Label>
              <Icon name="xmark" label="Close voice options" onPress={cancel} />
            </View>
            <ScrollView contentContainerStyle={{ paddingBottom: 50, gap: 12 }}>
              <Hint>Transcribed on this device. Nothing is sent until you send it.</Hint>
              <Hint style={{ marginTop: 10, fontWeight: "500" }}>Language</Hint>
              <View style={{ backgroundColor: c.surface, borderRadius: k.radiusMd }}>
                {languages.map((l) => (
                  <Pressable
                    key={l.id}
                    accessibilityRole="radio"
                    accessibilityLabel={l.label}
                    accessibilityState={{ checked: language === l.id, disabled: downloading }}
                    disabled={downloading}
                    style={[s.row, { minHeight: 44, paddingHorizontal: 16, paddingVertical: 10 }]}
                    onPress={() => voice.begin(id, drafts, "options", l.id)}
                  >
                    <Label style={{ minWidth: k.canvasActionIcon }}>{language === l.id ? "✓" : ""}</Label>
                    <Label style={[s.flex, { fontSize: k.textControl }]}>{l.label}</Label>
                  </Pressable>
                ))}
              </View>
              <Label style={[s.title, { marginTop: 10 }]}>Speech model · {label}</Label>
              <Hint>{detail}</Hint>
              {downloading && (
                <View
                  accessibilityRole="progressbar"
                  accessibilityLabel="Model download"
                  accessibilityValue={{ min: 0, max: 100, now: progress }}
                  style={{ height: 6, backgroundColor: c.line, borderRadius: 3 }}
                >
                  <View style={{ height: 6, backgroundColor: c.accent, borderRadius: 3, width: `${progress}%` }} />
                </View>
              )}
              {(status === "available" || status === "downloading" || downloading || removable) && (
                <Pressable
                  accessibilityRole="button"
                  onPress={
                    downloading
                      ? cancel
                      : () =>
                          voice.begin(
                            id,
                            drafts,
                            removable && status === "installed" ? "release" : "download",
                            language,
                          )
                  }
                  style={{
                    borderRadius: k.radiusSm,
                    backgroundColor: c.selected,
                    padding: k.space12px,
                    minHeight: 44,
                  }}
                >
                  <Label style={{ textAlign: "center", color: c.accent, fontWeight: "600" }}>
                    {downloading ? "Cancel" : status === "installed" ? "Release model" : "Download & use"}
                  </Label>
                </Pressable>
              )}
              {removable && <Hint>Releasing a model lets iOS remove it when other apps no longer need it.</Hint>}
            </ScrollView>
          </View>
        </Surface>
      </Modal>
    );
  }
  const recording = state.phase === "recording";
  const seconds = recording ? Math.floor(state.ms / 1000) : 0;
  return (
    <View
      style={[
        s.row,
        {
          backgroundColor: c.surface,
          borderRadius: k.composerRadiusSingle,
          borderWidth: 1,
          borderColor: recording ? c.danger : c.line,
        },
      ]}
    >
      <Icon name="xmark" label="Cancel voice input" onPress={cancel} />
      {recording ? (
        <>
          <View
            accessible
            accessibilityLabel="Recording"
            style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.danger }}
          />
          <View
            style={[s.row, s.flex, { marginHorizontal: 10, gap: 2 }]}
            onLayout={({ nativeEvent }) =>
              setBars(Math.max(1, Math.min(maxBars, Math.floor(nativeEvent.layout.width / 6))))
            }
            accessible
            accessibilityLabel="Microphone level"
            accessibilityValue={{ text: Math.round((state.levels.at(-1) ?? 0) * 100) + "%" }}
          >
            {Array.from({ length: bars }, (_, i) => (
              <View
                key={i}
                style={{
                  flex: 1,
                  borderRadius: 3,
                  height: 3 + 23 * (state.levels[state.levels.length - bars + i] ?? 0),
                  backgroundColor: c.danger,
                }}
              />
            ))}
          </View>
          <Label style={{ fontVariant: ["tabular-nums"] }}>
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </Label>
          <Icon name="checkmark" label="Stop and transcribe" color={c.accent} onPress={voice.done} />
        </>
      ) : (
        <>
          <ActivityIndicator style={{ marginRight: 10 }} />
          <Label style={s.flex}>{state.phase === "starting" ? "Starting…" : "Transcribing…"}</Label>
        </>
      )}
    </View>
  );
}
