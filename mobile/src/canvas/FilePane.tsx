import { metrics as k } from "../tokens";
import { useEffect, useState } from "react";
import { Image, ScrollView, View } from "react-native";
import { Markdown } from "../Markdown";
import { textFormat } from "./fileType";
import { File } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { useFile } from "./Attachment";
import { useSession, useView } from "../session";
import { Hint, Label, Icon, styles as s, problem } from "../ui";
import { Action, Notice, type Viewer } from "./common";
import type { Follow } from "./links";

function Failure({ reason, retry }: { reason: string; retry: () => void }) {
  return (
    <View style={[s.flex, { padding: 18, justifyContent: "center", alignItems: "center" }]}>
      <Hint accessibilityLiveRegion="polite">{reason}</Hint>
      <Action title="Retry" onPress={retry} />
    </View>
  );
}

export function FilePane({ resource, follow }: Viewer<"blob">) {
  const { hub } = useSession();
  const [attempt, setAttempt] = useState(0);
  const { meta, error, status } = useView({ kind: "blob.meta", sha256: resource.hash });
  function retry() {
    setAttempt((n) => n + 1);
    hub.touch("blobs", { force: true, immediate: true });
  }
  if (!meta) {
    if (status === "error" || error)
      return <Failure reason={error || "Could not load file details."} retry={retry} />;
    return <Notice text="Loading file details…" />;
  }
  if ((meta.size ?? 0) > 32 * 1024 * 1024)
    return <Failure reason="File exceeds the 32 MB preview limit." retry={retry} />;
  const name = resource.name || meta.name || resource.hash.slice(0, 12);
  return (
    <Local
      key={JSON.stringify([resource.hash, name, attempt])}
      hash={resource.hash}
      name={name}
      mime={meta.content_type}
      follow={follow}
      retry={retry}
    />
  );
}

type LocalProps = { hash: string; name: string; mime?: string; follow: Follow; retry: () => void };
function Local({ hash, name, mime, follow, retry }: LocalProps) {
  const { file, error } = useFile(hash, name);
  const [failed, setFailed] = useState(false);
  if (error) return <Failure reason={error} retry={retry} />;
  if (!file) return <Notice text="Downloading file…" />;
  const type = file.mime || mime || "";
  const format = textFormat(name, type) ?? textFormat(name, mime || "");
  async function preview(uri: string) {
    try {
      const f = new File(uri);
      if (await File.canPreview(f)) await File.preview(f);
      else problem("No system preview is available. Use Share to open the file in another app.");
    } catch {
      problem("Could not preview this file.");
    }
  }
  return (
    <View style={s.flex}>
      <View style={[s.row, { paddingLeft: 14 }]}>
        <Hint numberOfLines={2} style={s.flex}>
          {type || "File"} · {Math.ceil(+file.size / 1024)} KB
        </Hint>
        <Icon
          name="square.and.arrow.up"
          label="Share file"
          onPress={() => shareAsync(file.uri).catch(() => problem("Could not share this file."))}
        />
      </View>
      {type.startsWith("image/") && !failed ? (
        <ScrollView
          style={s.flex}
          contentContainerStyle={{ flex: 1 }}
          minimumZoomScale={1}
          maximumZoomScale={6}
          centerContent
        >
          <Image
            testID="File image"
            accessibilityLabel={name}
            style={s.flex}
            source={{ uri: file.uri }}
            onError={() => setFailed(true)}
            resizeMode="contain"
          />
        </ScrollView>
      ) : format && +file.size <= 512 * 1024 ? (
        <TextFile uri={file.uri} markdown={format === "markdown"} follow={follow} retry={retry} />
      ) : (
        <View style={[s.flex, { justifyContent: "center", alignItems: "center", padding: 14 }]}>
          <Hint>
            {failed
              ? "Unable to display this image."
              : format
                ? "Text exceeds the 512 KB preview limit."
                : "No inline preview for this file type."}
          </Hint>
          {failed && <Action title="Retry" onPress={retry} />}
          <Action title="System preview" onPress={() => preview(file.uri)} />
        </View>
      )}
    </View>
  );
}
function TextFile({
  uri,
  markdown,
  follow,
  retry,
}: Pick<LocalProps, "follow" | "retry"> & { uri: string; markdown: boolean }) {
  const [text, set] = useState<string | null>();
  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const content = await new File(uri).text();
        if (active) set(content);
      } catch {
        if (active) set(null);
      }
    }
    void read();
    return () => {
      active = false;
    };
  }, [uri]);
  if (text === undefined) return <Notice text="Reading file…" />;
  if (text === null) return <Failure reason="Cannot read this file as text." retry={retry} />;
  if (!text.trim()) return <Notice text="This file contains no visible text." />;
  return (
    <ScrollView style={s.flex} contentContainerStyle={{ padding: 14 }}>
      {markdown ? (
        <Markdown text={text} follow={follow} />
      ) : (
        <Label selectable style={{ fontFamily: "Menlo", fontSize: k.codeFontSize }}>
          {text}
        </Label>
      )}
    </ScrollView>
  );
}
