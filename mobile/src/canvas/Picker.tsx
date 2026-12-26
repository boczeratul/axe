import { Widget } from "./Widget";
import { Surface } from "../Surface";
import { metrics as k } from "../tokens";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import {
  matchesStoreWidget,
  storeWidgetIdFromPath,
  storeWidgetManifestPath,
} from "../../../desktop/src/shared/canvas/store-widgets";
import { useSession, useView } from "../session";
import { Filter } from "../Rail";
import { Bar, Icon, Label, Hint, useColors, styles as s } from "../ui";
import { Action, Notice, type Viewer } from "./common";
import { overviews, storeManifest, widgetInfo, type Overview } from "./catalog";
import { route, type Resource } from "./links";

function Result({
  title,
  detail,
  resource,
  open,
}: {
  title: string;
  detail?: string;
  resource: Resource;
  open: (r: Resource) => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, detail].filter(Boolean).join(", ")}
      testID={"pick-" + title}
      style={({ pressed }) => ({
        backgroundColor: pressed ? c.selected : c.surface,
        paddingHorizontal: 14,
        paddingVertical: 12,
        minHeight: 44,
        justifyContent: "center",
        borderRadius: k.radiusSm,
        gap: 3,
      })}
      onPress={() => open(resource)}
    >
      <Label style={{ fontWeight: "500" }}>{title}</Label>
      {!!detail && <Hint>{detail}</Hint>}
    </Pressable>
  );
}

function useWidgets() {
  const listing = useView({ kind: "docs.list", prefix: "widgets" });
  const { hub } = useSession();
  const [info, setInfo] = useState<Record<string, ReturnType<typeof widgetInfo>>>({});
  const paths = listing.docs
    .map((d) => d.path)
    .filter((p) => storeWidgetIdFromPath(p))
    .join("\n");
  useEffect(() => {
    if (!paths) return;
    const off = paths.split("\n").map((path) => {
      const id = storeWidgetIdFromPath(path)!;
      const accept = (content?: string) => setInfo((prev) => ({ ...prev, [path]: widgetInfo(id, content) }));
      const sub = hub.subscribe({ kind: "doc.detail", path }, (s) => accept(s.doc?.content));
      accept(sub.snapshot.doc?.content);
      return sub.unsubscribe;
    });
    return () => off.forEach((fn) => fn());
  }, [paths, hub]);
  return listing.docs.flatMap((d) => info[d.path] ?? []).sort((a, b) => a.title.localeCompare(b.title));
}

export function Picker({ open, close }: { open: (r: Resource) => void; close: () => void }) {
  const { auth } = useSession();
  const c = useColors();
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 180);
    return () => clearTimeout(t);
  }, [query]);
  const found = useView({ kind: "search.resources", kinds: ["doc", "task"], q, limit: 40 });
  const matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase());
  const names = (Object.keys(overviews) as Overview[]).filter((k) => matches(overviews[k]));
  const widgets = useWidgets().filter((w) => matchesStoreWidget(w, query));
  const portal = matches("Control Plane");
  const results = found.items.flatMap((item) => {
    const r = route(item.ref, auth.server);
    if (r.kind !== "task" && r.kind !== "doc") return [];
    return [
      <Result
        key={item.ref}
        resource={r}
        title={item.title || item.path_or_id}
        detail={r.kind === "task" ? "Task #" + r.id : r.path}
        open={open}
      />,
    ];
  });
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={close}>
      <Surface color={c.bg}>
        <View style={[s.flex, { backgroundColor: c.bg }]}>
          <Bar>
            <Icon label="Close picker" name="xmark" onPress={close} />
            <Label numberOfLines={2} style={[s.title, s.flex]}>
              Open in Canvas
            </Label>
          </Bar>
          <Filter q={query} setQ={setQuery} placeholder="Search Canvas" />
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ gap: 5, paddingHorizontal: 14, paddingBottom: 60 }}
          >
            {!!names.length && <Hint>Overviews</Hint>}
            {names.map((name) => (
              <Result key={name} title={overviews[name]} resource={{ kind: "overview", name }} open={open} />
            ))}
            {portal && (
              <Result
                title="Control Plane"
                resource={{ kind: "portal", url: new URL("/", auth.server).href }}
                open={open}
              />
            )}
            {widgets.length > 0 && <Hint style={{ marginTop: 12 }}>Store widgets</Hint>}
            {widgets.map((w) => (
              <Result
                key={w.id}
                resource={{ kind: "widget", id: w.id }}
                title={w.title}
                detail={"widget:" + w.id}
                open={open}
              />
            ))}
            {!!results.length && <Hint style={{ marginTop: 12 }}>Documents and tasks</Hint>}
            {results}
            {found.error ? (
              <Hint>{found.error}</Hint>
            ) : found.status !== "ready" ? (
              <Hint>Searching…</Hint>
            ) : (
              !names.length && !portal && !widgets.length && !results.length && <Hint>No matches.</Hint>
            )}
          </ScrollView>
        </View>
      </Surface>
    </Modal>
  );
}

export function WidgetPane(props: Viewer<"widget">) {
  const {
    resource: { id },
    view,
    change,
  } = props;
  const path = storeWidgetManifestPath(id);
  const listing = useView({ kind: "docs.list", prefix: "widgets" });
  const detail = useView({ kind: "doc.detail", path });
  const current = widgetInfo(id, detail.doc?.content);
  const revision = current?.revision;
  const first = view.version;
  useEffect(() => {
    if (revision && !first) change({ version: revision });
  }, [first, revision, change]);
  const removed = listing.status === "ready" ? !listing.docs.some((d) => d.path === path) : view.removed;
  useEffect(() => {
    if (!!removed !== !!view.removed) change({ removed });
  }, [removed, view.removed, change]);
  if (removed) return <Notice text="This widget was removed." />;
  if (!current)
    return (
      <Notice
        text={listing.error || detail.error || (detail.status === "ready" ? "Invalid widget manifest." : null)}
      />
    );
  const manifest = storeManifest(id, detail.doc?.content);
  if (!manifest || manifest.entry.kind !== "blob") return <Notice text="Invalid widget manifest." />;
  if (first && first !== revision)
    return (
      <View style={s.flex}>
        <Notice text={current.title + " · " + current.version} />
        <Action
          title="Update available"
          onPress={() => change({ version: revision, widgetState: undefined })}
        />
      </View>
    );
  return (
    <Widget
      key={revision + JSON.stringify(manifest.requestedCapabilities)}
      {...props}
      manifest={manifest}
      hash={manifest.entry.ref.slice(5)}
    />
  );
}
