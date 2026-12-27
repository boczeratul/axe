import { useSafeAreaInsets } from "react-native-safe-area-context";
import { metrics as k } from "./tokens";
import { useState } from "react";
import { requireNativeView } from "expo";
import {
  Platform,
  type ViewProps,
  ActivityIndicator,
  Pressable,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { getDocumentAsync } from "expo-document-picker";
import { launchImageLibraryAsync } from "expo-image-picker";
import { File } from "expo-file-system";
import type { Chat } from "@axe-os/api-types";
import { useDraft, useSession } from "./session";
import { draftId, type ReplyTarget, type Draft } from "./model";
import { useVoice, VoiceButtons, VoicePanel } from "./VoiceControls";
import { upload } from "./transport";
import { Hint, Icon, Label, actionSheet, styles as s, useColors, problem } from "./ui";

const CommandField =
  Platform.OS === "ios"
    ? requireNativeView<ViewProps & { onSendCommand: () => void }>("AxeLayout", "SendCommandView")
    : View;

export function Composer({
  target,
  created,
  onFocus,
  onBlur,
  sent,
}: {
  target: ReplyTarget;
  created?: (chat: Chat) => void;
  onFocus: () => void;
  onBlur: () => void;
  sent: (text: string) => void;
}) {
  const { hub, drafts, auth } = useSession();
  const draft = useDraft(target);
  // The pane ends at the keyboard when it is open. Otherwise clear the
  // home indicator and move the pill in slightly at rounded corners.
  const { bottom } = useSafeAreaInsets();
  const paddingBottom = Math.max(8, Math.min(bottom, 16));
  const id = draftId(target);
  const c = useColors();
  const voice = useVoice(id);
  const { fontScale } = useWindowDimensions();
  const large = fontScale >= 1.6;
  const paddingVertical = 11;
  const singleLine = Math.max(k.touch, Math.ceil(k.textBody * fontScale * 1.2) + 2 * paddingVertical);
  const [uploading, setUploading] = useState(false);
  function change(patch: Partial<Draft>) {
    drafts.set(id, { ...drafts.get(id), ...patch, error: undefined, key: undefined });
  }
  async function attach(photo: boolean) {
    setUploading(true);
    try {
      const picker = photo
        ? await launchImageLibraryAsync({ mediaTypes: ["images"] })
        : await getDocumentAsync({ copyToCacheDirectory: true });
      if (picker.canceled) return;
      const asset = picker.assets[0];
      const name = ("name" in asset ? asset.name : asset.fileName) || "Photo.jpg";
      const file = new File(asset.uri);
      const result = await upload(
        auth,
        name,
        asset.mimeType || file.type || "application/octet-stream",
        await file.arrayBuffer(),
      );
      if (!result.ok) return problem(result.error);
      change({ attachments: [...drafts.get(id).attachments, result.value] });
    } catch {
      problem("Could not attach this file. Please choose it again.");
    } finally {
      setUploading(false);
    }
  }
  async function send() {
    if (disabled) return;
    const next = await drafts.send(hub, target);
    if (next) created?.(next);
    if (next !== undefined && !drafts.get(id).error)
      sent([draft.text.trim(), ...draft.attachments.map((f) => f.name)].filter(Boolean).join("\n"));
  }
  const disabled = draft.busy || uploading || (!draft.text.trim() && !draft.attachments.length);
  const attachButton = (
    <Icon
      label="Attach"
      name="plus"
      disabled={uploading || draft.busy}
      onPress={() => actionSheet({ "Photo Library": () => attach(true), Files: () => attach(false) })}
    />
  );
  if (voice && voice.phase !== "notice" && voice.phase !== "options") {
    return (
      <View style={{ paddingHorizontal: k.composerInsetNarrow, paddingTop: 8, paddingBottom }}>
        <VoicePanel id={id} state={voice} />
      </View>
    );
  }
  return (
    <View
      style={{ paddingHorizontal: bottom ? 16 : k.composerInsetNarrow, paddingTop: 6, paddingBottom, gap: 4 }}
    >
      {voice && <VoicePanel id={id} state={voice} />}
      {draft.quote && (
        <View style={[s.row, { paddingLeft: 12, borderLeftWidth: 2, borderColor: c.sub }]}>
          <Hint numberOfLines={2} style={s.flex}>
            {draft.quote.text}
          </Hint>
          <Icon
            name="xmark"
            label="Remove quote"
            disabled={draft.busy}
            onPress={() => change({ quote: undefined })}
          />
        </View>
      )}
      {draft.attachments.map((file, i) => (
        <View
          key={i}
          style={[
            s.row,
            {
              alignSelf: "flex-start",
              maxWidth: "100%",
              paddingLeft: 10,
              borderRadius: k.radiusMd,
              borderWidth: 1,
              borderColor: c.line,
              backgroundColor: c.tile,
            },
          ]}
        >
          <Label numberOfLines={1} style={{ flexShrink: 1, fontSize: k.textLabel }}>
            {file.name}
          </Label>
          <Icon
            name="xmark"
            label="Remove attachment"
            disabled={draft.busy}
            onPress={() => change({ attachments: draft.attachments.filter((_, n) => i !== n) })}
          />
        </View>
      ))}
      {draft.error && (
        <Pressable
          testID={"retry-" + id}
          accessibilityRole="button"
          onPress={send}
          style={{ minHeight: k.touch, padding: k.space1, justifyContent: "center" }}
        >
          <Label style={{ color: c.danger }}>Send failed · {draft.error} · Retry</Label>
        </Pressable>
      )}
      <View
        testID={"composer-" + id}
        key={large ? "stacked" : "inline"}
        style={[
          {
            flexDirection: large ? "column" : "row",
            alignItems: large ? "stretch" : "flex-end",
            borderColor: c.line,
            borderWidth: 1,
            borderRadius: draft.text.includes("\n") ? k.composerRadiusMulti : k.composerRadiusSingle,
            backgroundColor: c.surface,
            shadowColor: "#000",
            shadowOpacity: 0.09,
            shadowOffset: { width: 0, height: 2 },
            shadowRadius: 6,
          },
        ]}
      >
        {!large && attachButton}
        <CommandField onSendCommand={send} style={large ? { paddingHorizontal: k.bubbleInset } : s.flex}>
          <TextInput
            testID={"compose-" + id}
            accessibilityLabel="Message"
            placeholder="Message"
            placeholderTextColor={c.sub}
            onFocus={onFocus}
            onBlur={onBlur}
            multiline
            value={draft.text}
            onChangeText={(text) => {
              if (!draft.busy) change({ text });
            }}
            style={[
              { alignSelf: "stretch" },
              {
                color: c.ink,
                fontSize: k.textBody,
                // A controlled clear can leave Fabric measuring the previous text.
                // Keep the editor mounted for focus and let nonempty drafts grow natively.
                height: draft.text.length === 0 ? singleLine : undefined,
                minHeight: k.touch,
                maxHeight: k.composerMaxHeight,
                paddingVertical,
              },
            ]}
          />
        </CommandField>
        <View style={s.row}>
          {large && (
            <>
              {attachButton}
              <View style={s.flex} />
            </>
          )}
          {!draft.busy && !uploading && <VoiceButtons id={id} />}
          {draft.busy || uploading ? (
            <ActivityIndicator style={{ width: 44, height: 44 }} />
          ) : (
            !disabled && (
              <Icon
                id={"send-" + id}
                name="arrow.up.circle.fill"
                label="Send"
                color={c.accent}
                disabled={disabled}
                onPress={send}
              />
            )
          )}
        </View>
      </View>
    </View>
  );
}
