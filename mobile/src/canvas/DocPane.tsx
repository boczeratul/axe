import { metrics as k } from "../tokens";
import { useRef } from "react";
import { Image, ScrollView, View } from "react-native";
import { marked } from "marked";
import { docKind, imageSrc } from "../../../packages/ui/src/lib/doc-render";
import { useView } from "../session";
import { Hint, Label, styles as s } from "../ui";
import { Markdown } from "../Markdown";
import { Action, Card, Options, Notice, body, type Viewer } from "./common";

type Props = Viewer<"doc">;
export function DocPane(props: Props) {
  const {
    resource: { path, version },
    view,
    change,
  } = props;
  const pinned = view.version ?? version;
  const { doc, error } = useView({ kind: "doc.detail", path, version: pinned || undefined });
  const section = view.section ?? "Document";
  if (!doc) return <Notice text={error} />;
  const text = doc.content ?? "";
  const length = doc.files?.reduce((n, f) => n + f.content.length, 0) ?? text.length;
  const large = length > 262144 || (doc.size ?? 0) > 524288;
  const kind = large ? "binary" : docKind(path, text, doc.content_type);
  return (
    <View style={s.flex}>
      <Options
        items={["Document", ...(kind === "markdown" ? ["Contents"] : []), "Info", "Comments", "Versions"]}
        value={section}
        select={(section) => change({ section, offset: 0 })}
      />
      {section === "Versions" ? (
        <Versions {...props} />
      ) : section === "Comments" ? (
        <Comments path={path} version={pinned || undefined} follow={props.follow} />
      ) : section === "Info" ? (
        <ScrollView contentContainerStyle={body}>
          <Card>
            <Label selectable style={s.title}>
              {path}
            </Label>
            <Hint>
              {doc.content_type || kind} · {doc.size ?? text.length} bytes
            </Hint>
            <Label selectable>{doc.version}</Label>
            <Hint>{doc.updated_at}</Hint>
          </Card>
        </ScrollView>
      ) : large ? (
        <Notice text="Document too large for inline preview." />
      ) : doc.kind === "folder" ? (
        <ScrollView contentContainerStyle={body}>
          {!doc.files?.length && <Hint>No files in this folder.</Hint>}
          {doc.files?.map((f) => {
            const type = docKind(f.path, f.content);
            return (
              <Card key={f.path}>
                <Label style={s.title}>{f.path}</Label>
                {type === "markdown" ? (
                  <Markdown text={f.content} follow={props.follow} />
                ) : type === "image" ? (
                  <Image
                    style={{ height: 200 }}
                    resizeMode="contain"
                    source={{ uri: imageSrc(f.path, f.content) ?? "" }}
                    accessibilityLabel={f.path}
                  />
                ) : type === "binary" ? (
                  <Hint>No text preview for this file.</Hint>
                ) : (
                  <Label selectable style={{ fontFamily: "Menlo", fontSize: k.codeFontSize }}>
                    {f.content}
                  </Label>
                )}
              </Card>
            );
          })}
        </ScrollView>
      ) : kind === "binary" || typeof doc.content !== "string" ? (
        <Notice text="No text preview for this document." />
      ) : kind === "markdown" ? (
        <Reading {...props} text={text} />
      ) : kind === "image" ? (
        <Image
          style={s.flex}
          resizeMode="contain"
          source={{ uri: imageSrc(path, text, doc.content_type) ?? "" }}
          accessibilityLabel={path}
        />
      ) : (
        <ScrollView contentContainerStyle={body}>
          <Hint>
            {kind} · {path}
          </Hint>
          <Label selectable style={{ fontFamily: "Menlo", fontSize: k.codeFontSize }}>
            {text}
          </Label>
        </ScrollView>
      )}
    </View>
  );
}
function Reading({ resource, view, change, follow, text }: Props & { text: string }) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const positions = useRef(new Map<string, number>());
  const pending = useRef(resource.anchor);
  const slug = (name: string) =>
    name
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .trim()
      .replace(/\s+/g, "-");
  const jump = (name: string) => {
    const key = slug(name);
    pending.current = key;
    change({ section: "Document" });
    requestAnimationFrame(() => scroll.current?.scrollTo({ y: positions.current.get(key) ?? 0 }));
  };
  const contents = view.section === "Contents";
  const headings = contents
    ? marked.lexer(text).filter((t): t is import("marked").Tokens.Heading => t.type === "heading")
    : [];
  return (
    <View style={s.flex}>
      {contents && (
        <ScrollView contentContainerStyle={body}>
          {headings.map((h, i) => (
            <Action key={i} title={h.text} onPress={() => jump(h.text)} />
          ))}
          {!headings.length && <Hint>No headings</Hint>}
        </ScrollView>
      )}
      <ScrollView
        ref={scroll}
        style={{ display: contents ? "none" : "flex" }}
        contentContainerStyle={body}
        contentOffset={{ x: 0, y: view.offset ?? 0 }}
        onMomentumScrollEnd={(e) => change({ offset: e.nativeEvent.contentOffset.y })}
      >
        <Markdown
          text={text}
          heading={(name, y) => {
            const key = slug(name);
            positions.current.set(key, y);
            if (key === pending.current) {
              pending.current = undefined;
              scroll.current?.scrollTo({ y, animated: false });
            }
          }}
          follow={(href, menu) => (href.startsWith("#") ? jump(href.slice(1)) : follow(href, menu))}
        />
      </ScrollView>
    </View>
  );
}
function Versions({ resource, change }: Props) {
  const { versions, error } = useView({ kind: "doc.log", path: resource.path });
  return (
    <ScrollView contentContainerStyle={body}>
      <Action title="Latest version" onPress={() => change({ section: "Document", version: "" })} />
      {error && <Hint>{error}</Hint>}
      {versions.map((v) => (
        <Card key={v.version}>
          <Action
            title={v.message || v.version}
            onPress={() => change({ section: "Document", version: v.version, offset: 0 })}
          />
          <Hint>{[v.author, v.at].filter(Boolean).join(" · ")}</Hint>
        </Card>
      ))}
    </ScrollView>
  );
}
function Comments({ path, version, follow }: { path: string; version?: string; follow: Props["follow"] }) {
  const { comments, error } = useView({ kind: "doc.comments", path, version });
  if (!comments?.comments.length) return <Notice text={error ?? (comments ? "No comments yet." : null)} />;
  return (
    <ScrollView contentContainerStyle={body}>
      {comments.comments.map((item) => (
        <Card key={item.id}>
          <Hint>
            {item.author} · {item.state}
          </Hint>
          <Markdown text={item.body} follow={follow} />
          {item.replies?.map((reply) => (
            <View key={reply.id} style={{ paddingLeft: 12 }}>
              <Hint>{reply.author}</Hint>
              <Markdown text={reply.body} follow={follow} />
            </View>
          ))}
        </Card>
      ))}
    </ScrollView>
  );
}
