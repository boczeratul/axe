import { metrics as k } from "../tokens";
import { useEffect, useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { File } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { native, type LocalFile } from "../native";
import { useSession, useView } from "../session";
import { Hint, Label, Icon, styles as s, useColors, problem } from "../ui";
import { Action, Notice, type Viewer } from "./common";
import { route, type Follow } from "./links";

function useFile(hash: string, name: string) {
  const { auth } = useSession();
  const [file, set] = useState<LocalFile>();
  const [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    native
      .file(auth.id, hash, name)
      .then((f) => {
        if (active) {
          if (f.error) fail(f.error);
          else set(f);
        }
      })
      .catch(() => {
        if (active) fail("File unavailable.");
      });
    return () => {
      active = false;
    };
  }, [hash, name, auth.id]);
  return { file, error };
}
export function Attachment({
  href,
  name,
  follow,
  image = true,
}: {
  href: string;
  name: string;
  follow: Follow;
  image?: boolean;
}) {
  const c = useColors();
  const { auth } = useSession();
  const link = route(href, auth.server);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={"Open " + name}
      style={{ minHeight: k.touch, minWidth: k.touch, justifyContent: "center" }}
      testID={"Open " + name}
      onPress={() => follow(href)}
      onLongPress={() => follow(href, true)}
    >
      {image && link.kind === "blob" && <Thumbnail key={link.hash} hash={link.hash} name={name} />}
      <Label numberOfLines={2} style={{ color: c.accent, paddingVertical: 6 }}>
        {name}
      </Label>
    </Pressable>
  );
}
function Thumbnail({ hash, name }: { hash: string; name: string }) {
  const { file, error } = useFile(hash, name);
  const [failed, setFailed] = useState(false);
  if (!file || failed || !file.mime.startsWith("image/"))
    return <Hint>{error || (file ? "Preview unavailable" : "Loading image…")}</Hint>;
  return (
    <Image
      source={{ uri: file.uri }}
      accessibilityLabel={name}
      onError={() => setFailed(true)}
      resizeMode="contain"
      style={{ width: 224, maxWidth: "100%", height: 144, borderRadius: 10 }}
    />
  );
}
export function FilePane({ resource }: Viewer<"blob">) {
  const { meta, error } = useView({ kind: "blob.meta", sha256: resource.hash });
  if (!meta) return <Notice text={error} />;
  if ((meta.size ?? 0) > 32 * 1024 * 1024) return <Notice text="File exceeds the 32 MB preview limit." />;
  return (
    <Local
      hash={resource.hash}
      name={resource.name || meta.name || resource.hash.slice(0, 12)}
      mime={meta.content_type}
    />
  );
}
function Local({ hash, name, mime }: { hash: string; name: string; mime?: string }) {
  const { file, error } = useFile(hash, name);
  const [failed, setFailed] = useState(false);
  const type = mime || file?.mime || "";
  if (!file) return <Notice text={error} />;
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
      ) : /^(text\/|application\/(json|xml|javascript))/.test(type) && +file.size <= 512 * 1024 ? (
        <TextFile uri={file.uri} />
      ) : (
        <View style={[s.flex, { justifyContent: "center", alignItems: "center", padding: 14 }]}>
          <Hint>{failed ? "Unable to display this image." : "No inline preview for this file type or size."}</Hint>
          <Action title="System preview" onPress={() => preview(file.uri)} />
        </View>
      )}
    </View>
  );
}
function TextFile({ uri }: { uri: string }) {
  const [text, set] = useState("Loading…");
  useEffect(() => {
    new File(uri)
      .text()
      .then(set)
      .catch(() => set("Cannot read this file as text."));
  }, [uri]);
  return (
    <ScrollView contentContainerStyle={{ padding: 14 }}>
      <Label selectable style={{ fontFamily: "Menlo", fontSize: k.codeFontSize }}>
        {text}
      </Label>
    </ScrollView>
  );
}
