import { useEffect, useState } from "react";
import { Image, Pressable } from "react-native";
import { SymbolView } from "expo-symbols";
import { metrics as k } from "../tokens";
import { native, type LocalFile } from "../native";
import { useSession } from "../session";
import { Hint, Label, useColors } from "../ui";
import { route, type Follow } from "./links";

export function useFile(hash: string, name: string) {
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
        if (active) fail("Download failed. Check your connection and access to the file.");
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
      style={({ pressed }) => ({
        minHeight: k.touch,
        minWidth: k.touch,
        justifyContent: "center",
        opacity: pressed ? 0.6 : 1,
        ...(!image && {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          backgroundColor: c.tile,
          borderColor: c.line,
          borderWidth: 1,
          borderRadius: k.radiusSm,
          paddingHorizontal: 10,
        }),
      })}
      testID={"Open " + name}
      onPress={() => follow(href)}
      onLongPress={() => follow(href, true)}
    >
      {image && link.kind === "blob" && <Thumbnail key={link.hash} hash={link.hash} name={name} />}
      {!image && <SymbolView name="doc.text" size={20} tintColor={c.secondary} />}
      <Label numberOfLines={2} style={{ color: c.ink, paddingVertical: 6, flexShrink: 1, fontWeight: "500" }}>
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
