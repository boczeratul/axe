import { metrics as k } from "../tokens";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { useMemo } from "react";
import { buildTranscript } from "../../../packages/ui/src/lib/transcript";
import { useSession, useView } from "../session";
import { Label, Hint, styles as s, useColors, problem } from "../ui";
import { Markdown } from "../Markdown";
import { Action, Options, Card, Notice, body, type Viewer } from "./common";
type Props = Viewer<"task">;
export function TaskPane(props: Props) {
  const { resource, view, change, follow } = props;
  const { task, error } = useView({ kind: "task.detail", taskId: resource.id });
  const section = view.section ?? "Spec";
  if (!task) return <Notice text={error} />;
  return (
    <View style={s.flex}>
      <Options
        items={["Spec", "Artifacts", "Events", "Runs"]}
        value={section}
        select={(section) => change({ section, run: undefined })}
      />
      {section === "Runs" ? (
        view.run ? (
          <Trace {...props} runId={view.run} />
        ) : (
          <Runs {...props} />
        )
      ) : section === "Spec" ? (
        <ScrollView contentContainerStyle={body}>
          <Hint>
            #{task.id} · {task.status || task.state} · {task.owner}
          </Hint>
          <Label style={{ fontSize: k.textH1, fontWeight: "700" }}>{task.title}</Label>
          <Latest taskId={resource.id} />
          {task.detail?.length > 262144 ? (
            <Hint>Specification too large for inline preview.</Hint>
          ) : (
            <Markdown text={task.detail || "No specification."} follow={follow} />
          )}
        </ScrollView>
      ) : (
        <Events {...props} />
      )}
    </View>
  );
}
function Latest({ taskId }: { taskId: number }) {
  const { events, error } = useView({ kind: "task.events", taskId });
  const last = events.at(-1);
  if (!last) return error ? <Hint>{error}</Hint> : null;
  return (
    <Card>
      <Hint>Latest activity · {new Date(last.at).toLocaleString()}</Hint>
      <Label numberOfLines={3}>
        {[last.actor, last.kind, last.to_value, last.body].filter(Boolean).join(" · ")}
      </Label>
    </Card>
  );
}
function Events({ resource, view, follow }: Props) {
  const { events, error, status } = useView({ kind: "task.events", taskId: resource.id });
  const artifacts = view.section === "Artifacts";
  const data = artifacts ? events.filter((e) => e.kind === "artifact" && e.body) : events;
  return (
    <FlatList
      data={data}
      contentContainerStyle={body}
      keyExtractor={(e) => String(e.id)}
      ListEmptyComponent={<Notice text={error || (status === "loading" ? null : "Nothing here yet.")} />}
      renderItem={({ item: e }) => (
        <Card>
          <Hint>
            {e.kind} · {e.actor} · {new Date(e.at).toLocaleString()}
          </Hint>
          {e.to_value && <Label>{e.to_value}</Label>}
          {e.body &&
            (e.kind === "artifact" ? (
              <Action title={e.body} onPress={() => follow(e.body!)} />
            ) : (
              <Markdown text={e.body.slice(0, 16000)} follow={follow} />
            ))}
        </Card>
      )}
    />
  );
}
function Runs({ resource, change }: Props) {
  const { runs, error, status } = useView({ kind: "task.runs", taskId: resource.id });
  return (
    <FlatList
      data={runs}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={body}
      ListEmptyComponent={<Notice text={error || (status === "loading" ? null : "No runs yet.")} />}
      renderItem={({ item: r }) => (
        <Pressable
          testID={"run-" + r.id}
          accessibilityRole="button"
          accessibilityLabel={"Run " + r.id}
          onPress={() => change({ run: r.id, filter: "All", expanded: [] })}
        >
          <Card>
            <Label style={s.title}>
              Run #{r.id} · {!r.ended_at ? "Running" : r.exit_code === 0 ? "Completed" : r.end_reason || "Ended"}
            </Label>
            <Hint>
              {r.agent} · {new Date(r.started_at).toLocaleString()}
            </Hint>
            {r.current_activity && <Label>{r.current_activity}</Label>}
          </Card>
        </Pressable>
      )}
    />
  );
}
function Trace({ runId, view, change }: Props & { runId: number }) {
  const { hub } = useSession();
  const log = useView({ kind: "run.log", runId });
  const { meta } = useView({ kind: "run.meta", runId });
  const c = useColors();
  const filter = view.filter ?? "All";
  const expanded = view.expanded ?? [];
  const harness = meta?.start?.harness;
  const rows = useMemo(
    () =>
      buildTranscript(log.lines, typeof harness === "string" ? harness : "").filter(
        (e) =>
          filter === "All" ||
          (filter === "Tools" ? e.kind === "tool" : filter === "Messages" ? e.kind === "message" : e.error),
      ),
    [log.lines, harness, filter],
  );
  const older = async () => {
    const result = await hub.action({ type: "loadOlderRunLog", runId });
    if (!result.ok) problem(result.error);
  };
  return (
    <View style={s.flex}>
      <View style={s.row}>
        <Action title="‹ Runs" onPress={() => change({ run: undefined })} />
        <Hint style={s.flex}>
          Run #{runId} · {log.run?.agent} {typeof meta?.start?.model === "string" ? meta.start.model : ""}
        </Hint>
      </View>
      <Options
        items={["All", "Messages", "Tools", "Errors"]}
        value={filter}
        select={(filter) => change({ filter })}
      />
      <FlatList
        data={rows}
        contentContainerStyle={body}
        keyExtractor={(e) => e.key}
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        ListHeaderComponent={
          log.full ? (
            <Hint>History limit reached.</Hint>
          ) : !log.beginning && log.lines.length > 0 ? (
            log.loadingMore ? (
              <Hint>Loading…</Hint>
            ) : (
              <Action title="Load older history" onPress={older} />
            )
          ) : undefined
        }
        ListEmptyComponent={
          <Notice
            text={
              log.error ||
              log.unavailable ||
              (log.pruned ? "Log pruned." : log.status === "loading" ? null : "No matching records.")
            }
          />
        }
        renderItem={({ item: e }) => {
          const open = e.kind === "message" || expanded.includes(e.key);
          const label = e.label + (e.status ? " · " + e.status : "");
          return (
            <Card>
              <Pressable
                style={{ minHeight: k.touch, justifyContent: "center" }}
                disabled={e.kind === "message"}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ expanded: open }}
                onPress={() =>
                  change({ expanded: open ? expanded.filter((k) => k !== e.key) : [...expanded, e.key] })
                }
              >
                <Label style={{ fontWeight: "600", color: e.error ? c.danger : c.ink }}>
                  {e.kind === "message" ? "" : open ? "⌄ " : "› "}
                  {label}
                </Label>
              </Pressable>
              {open &&
                [e.input, e.body].map((part, i) =>
                  part ? (
                    <Label
                      key={i}
                      selectable
                      style={e.kind === "message" ? {} : { fontSize: k.codeFontSize, fontFamily: "Menlo" }}
                    >
                      {part.length > 32000 ? part.slice(0, 32000) + "… (truncated)" : part}
                    </Label>
                  ) : null,
                )}
            </Card>
          );
        }}
      />
    </View>
  );
}
