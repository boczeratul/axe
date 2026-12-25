import { metrics as k } from "../../tokens";
import { SymbolView } from "expo-symbols";
import { Pressable, TextInput, View } from "react-native";
import type { TaskSummary } from "@axe-os/api-types";
import { stateCounts } from "../../../../desktop/src/renderer/canvas/presets/tasks-model";
import {
  contextLabel,
  OUTCOME_LABEL,
  runCounts,
  runOutcome,
} from "../../../../desktop/src/renderer/canvas/presets/runs-model";
import {
  attentionQueue,
  categoryLabel,
  URGENT,
  ownerName,
} from "../../../../desktop/src/renderer/canvas/presets/attention-model";
import {
  decodeCost,
  usd,
  day,
  topRows,
  sharePct,
} from "../../../../desktop/src/renderer/canvas/presets/cost-model";
import { relTime } from "../../../../packages/ui/src/components/ref-view";
import { duration } from "../../../../packages/ui/src/lib/run-meta";
import { formatTaskStateLabel } from "../../../../packages/ui/src/lib/task-status";
import { useView } from "../../session";
import { Label, Hint, styles as s, useColors } from "../../ui";
import { Card } from "../common";
import type { Follow } from "../links";
import { taskSpec, matchesRun } from "./filters";
import {
  Header,
  Row,
  Rows,
  Page,
  Menu,
  Choices,
  Controls,
  Meter,
  Bars,
  Stats,
  useNow,
  Problem,
  type Props,
} from "./parts";
export function TaskRow({ task: t, now, follow }: { task: TaskSummary; now: number; follow: Follow }) {
  const ref = "task:" + t.id;
  const c = useColors();
  const status = formatTaskStateLabel(t.state);
  const color = t.state === "escalated" ? c.danger : t.state === "in_progress" ? c.ink : c.sub;
  const meta = [ownerName(t.owner), ...t.labels, relTime(t.updated_at, now)].filter(Boolean).join("  ");
  return (
    <Pressable
      testID={"work-" + t.id}
      accessibilityRole="button"
      accessibilityLabel={["#" + t.id, t.title, status, meta].join(", ")}
      onPress={() => follow(ref)}
      onLongPress={() => follow(ref, true)}
      style={({ pressed }) => [
        s.row,
        {
          minHeight: 44,
          padding: k.space12px,
          gap: k.space1,
          flexWrap: "wrap",
          backgroundColor: pressed ? c.selected : c.inset,
        },
      ]}
    >
      <SymbolView
        name={
          t.state === "escalated"
            ? "exclamationmark.triangle"
            : t.state === "done"
              ? "checkmark.circle"
              : t.state === "in_progress"
                ? "circle.lefthalf.filled"
                : "circle"
        }
        size={k.inlineIcon}
        tintColor={color}
      />
      <Hint>#{t.id}</Hint>
      <Label style={{ fontSize: k.textBody, fontWeight: "500", flexGrow: 1, flexBasis: 150 }}>{t.title}</Label>
      <Hint style={{ color, fontWeight: "500" }}>{status}</Hint>
      <Hint style={{ flexShrink: 1 }}>{meta}</Hint>
    </Pressable>
  );
}
export function Tasks(pane: Props) {
  const { view, change, follow } = pane;
  const { owner, label, q, filter = "Active", sort = "updated" } = view;
  const active = useView({ kind: "tasks.list", state: "active" });
  const snap = useView(taskSpec(view));
  const now = useNow();
  const c = useColors();
  const counts = stateCounts(
    active.tasks.filter((t) => (!owner || t.owner === owner) && (!label || t.labels.includes(label))),
  );
  const sorts = { updated: "Recently updated", created: "Newest", id: "Task id" };
  const more = snap.total - snap.tasks.length;
  return (
    <Rows
      pane={pane}
      rows={snap.tasks}
      id={(t) => String(t.id)}
      snap={snap}
      empty={filter === "Active" && !owner && !q && !label ? "No active tasks." : "No tasks match these filters."}
      header={
        <Header
          pane={pane}
          detail={[filter, ownerName(owner), label, counts.escalated && counts.escalated + " escalated"]
            .filter(Boolean)
            .join(" · ")}
        >
          <Stats
            ready={active.status === "ready"}
            items={{
              "In progress": counts.in_progress,
              Escalated: counts.escalated,
              Waiting: counts.waiting,
              Pending: counts.pending,
            }}
          />
          <View style={[s.row, { flexWrap: "wrap", gap: k.space1, marginBottom: k.space1 }]}>
            <Choices
              items={["Active", "Escalated", "Done", "All"]}
              value={filter}
              set={(filter) => change({ filter, offset: 0 })}
            />
            <TextInput
              accessibilityLabel="Search tasks"
              placeholder="Search tasks or #id"
              defaultValue={q ?? ""}
              autoCorrect={false}
              clearButtonMode="while-editing"
              onChangeText={(q) => change({ q, offset: 0 })}
              style={[
                s.field,
                {
                  flexGrow: 1,
                  flexBasis: 160,
                  maxWidth: 256,
                  paddingVertical: 6,
                  borderWidth: 1,
                  borderColor: c.control,
                  color: c.ink,
                },
              ]}
              placeholderTextColor={c.sub}
            />

            <Menu
              title="All owners"
              items={active.tasks.flatMap((t) => (t.owner ? [t.owner] : [])).sort()}
              value={owner}
              format={ownerName}
              set={(owner) => change({ owner, offset: 0 })}
            />
            <Menu
              title="All labels"
              items={active.tasks.flatMap((t) => t.labels).sort()}
              value={label}
              set={(label) => change({ label, offset: 0 })}
            />
            <Menu
              title={sorts.updated}
              items={["created", "id"]}
              value={sort === "updated" ? "" : sort}
              format={(k) => sorts[k as keyof typeof sorts]}
              set={(k) => change({ sort: k === "id" || k === "created" ? k : "updated", offset: 0 })}
            />
          </View>
        </Header>
      }
      render={(t) => <TaskRow task={t} now={now} follow={follow} />}
      footer={
        more > 0 && (
          <Hint>
            Showing {snap.tasks.length} of {snap.total} · {more} more
          </Hint>
        )
      }
    />
  );
}
export function Runs(pane: Props) {
  const { view, change, follow } = pane;
  const snap = useView({ kind: "runs.list", limit: 100 });
  const counts = runCounts(snap.runs);
  const rows = snap.runs.filter((r) => matchesRun(r, view));
  const titles = useView({
    kind: "refs.batch",
    refs: [...new Set(rows.flatMap((r) => (r.source === "task" ? ["task:" + r.task_id] : [])))],
  });
  const now = useNow(counts.running ? 1000 : 60000);
  return (
    <Rows
      pane={pane}
      rows={rows}
      id={(r) => r.source + r.id}
      snap={snap}
      empty={view.source || (view.filter && view.filter !== "All") ? "No runs match." : "No runs yet."}
      header={
        <Header pane={pane} detail={view.filter ?? "All"}>
          <Stats
            ready={snap.status === "ready"}
            items={{
              Running: counts.running,
              "In tasks": counts.task,
              "In bots": counts.bot,
              Failed: counts.failed,
            }}
          />
          <Controls>
            <Choices
              items={["All", "Running", "Failed"]}
              value={view.filter ?? "All"}
              set={(filter) => change({ filter, offset: 0 })}
            />
            <Menu
              title="Task and bot runs"
              items={["task", "bot"]}
              value={view.source}
              set={(source) => change({ source, offset: 0 })}
              format={(v) => (v === "task" ? "Task runs" : "Bot runs")}
            />
          </Controls>
        </Header>
      }
      render={(r) => {
        const ref = r.source === "task" ? "task:" + r.task_id : "bot:" + r.bot;
        const run = r.source === "task" ? r.id : undefined;
        const title = titles.refs[ref]?.title;
        const outcome = runOutcome(r);
        const elapsed = (r.ended_at ? Date.parse(r.ended_at) : now) - Date.parse(r.started_at);
        return (
          <Row
            title={
              r.source === "task"
                ? "#" + r.task_id + "  " + (typeof title === "string" ? title : "")
                : r.bot + " · " + contextLabel(r.context)
            }
            status={OUTCOME_LABEL[outcome]}
            active={r.live}
            warn={outcome === "failed"}
            detail={r.live ? (r.current_activity ?? "") : ""}
            meta={[r.agent, Number.isFinite(elapsed) && duration(Math.max(0, elapsed)), relTime(r.started_at, now)]
              .filter(Boolean)
              .join(" · ")}
            onPress={() => follow(ref, false, run)}
            onLongPress={() => follow(ref, true, run)}
          />
        );
      }}
      footer={<Hint>The latest 100 task runs and 100 bot runs, newest first.</Hint>}
    />
  );
}
function Range({ view, change }: Props) {
  return (
    <Choices
      items={["24h", "7d", "30d"]}
      value={view.range ?? "7d"}
      set={(range) => change({ range, offset: 0 })}
    />
  );
}
export function Attention(pane: Props) {
  const {
    view: { range = "7d" },
    follow,
  } = pane;
  const tasks = useView({ kind: "tasks.list", state: "escalated" });
  const asks = useView({ kind: "asks.list", since: range });
  const { escalated, cards } = attentionQueue(tasks.tasks, asks.asks);
  const decisions = escalated.filter((e) => URGENT.has(e.ask?.category ?? "")).length;
  const now = useNow();
  const oldest = Math.min(...escalated.map((e) => Date.parse(e.since)));
  return (
    <Page pane={pane}>
      <Header pane={pane} detail={"Asks · " + range}>
        <Stats
          items={{
            Escalated: tasks.status === "ready" ? escalated.length : undefined,
            Decisions: asks.status === "ready" && tasks.status === "ready" ? decisions : undefined,
            Cards: asks.status === "ready" ? cards.length : undefined,
            Oldest: tasks.status === "ready" && Number.isFinite(oldest) ? relTime(oldest / 1000, now) : "–",
          }}
        />
        <Range {...pane} />
      </Header>
      <Label style={s.title}>Escalated tasks</Label>
      <Problem snap={tasks} />
      {!escalated.length && tasks.status === "ready" && <Hint>Nothing is escalated.</Hint>}
      {escalated.map(({ task: t, ask, since }) => (
        <Row
          key={t.id}
          title={"#" + t.id + "  " + t.title}
          status={categoryLabel(ask?.category) || "Escalated"}
          warn
          detail={ask?.question}
          meta={[ownerName(t.owner), relTime(since, now)].filter(Boolean).join(" · ")}
          onPress={() => follow("task:" + t.id)}
          onLongPress={() => follow("task:" + t.id, true)}
        />
      ))}
      <Label style={s.title}>Cards not rated yet · last {range}</Label>
      <Problem snap={asks} />
      {!cards.length && asks.status === "ready" && <Hint>No unrated cards in the last {range}.</Hint>}
      {cards.map((a) => {
        const ref = a.task ? "task:" + a.task : a.bot ? "bot:" + a.bot : "";
        return (
          <Row
            key={a.id}
            title={a.question || a.summary}
            status={categoryLabel(a.category)}
            meta={[a.bot, a.task && "#" + a.task, relTime(a.at, now)].filter(Boolean).join(" · ")}
            onPress={ref ? () => follow(ref) : undefined}
            onLongPress={ref ? () => follow(ref, true) : undefined}
          />
        );
      })}
    </Page>
  );
}
export function Cost(pane: Props) {
  const c = useColors();
  const {
    view: { range = "7d", breakdown = "Model" },
    change,
  } = pane;
  const snap = useView({ kind: "stats.cost", since: range, stepDays: range === "24h" ? undefined : 1 });
  const data = decodeCost(snap.data);
  const rows = topRows(data?.breakdowns[breakdown === "Bot" ? "owner" : breakdown.toLowerCase()] ?? []);
  return (
    <Page pane={pane}>
      <Header
        pane={pane}
        detail={range === "24h" ? "Last 24 hours" : range === "7d" ? "Last 7 days" : "Last 30 days"}
      >
        <Range {...pane} />
      </Header>
      <Problem snap={snap} />
      {!data && !snap.error && <Hint>{snap.status === "ready" ? "No runs in this period." : "Loading…"}</Hint>}
      {data && (
        <>
          <Card>
            <Hint>Estimated spend</Hint>
            <Label style={{ fontSize: k.textH1, fontWeight: "600" }}>{usd(data.total.cost)}</Label>
            <Stats
              items={{
                Runs: data.total.runs,
                "Tasks done": data.finished?.tasks,
                "Per task": data.finished?.cost_per_task == null ? undefined : usd(data.finished.cost_per_task),
              }}
            />
            {data.unknownRuns > 0 && (
              <Hint>
                {data.unknownRuns} {data.unknownRuns === 1 ? "run has" : "runs have"} no recorded usage and add
                nothing here.
              </Hint>
            )}
          </Card>
          {range !== "24h" && data.buckets.length > 0 && (
            <Card>
              <Controls>
                <Label style={s.title}>Daily</Label>
                <Hint>Peak {usd(Math.max(...data.buckets.map((b) => b.cost)))}</Hint>
              </Controls>
              <Bars
                color={c.chart}
                start={day(data.buckets[0].start)}
                values={data.buckets.map((b) => b.cost)}
                labels={data.buckets.map((b) => [day(b.start), usd(b.cost), b.runs + " runs"].join(" · "))}
              />
            </Card>
          )}
          <Card>
            <Controls>
              <Label style={s.title}>By {breakdown.toLowerCase()}</Label>
              <Choices
                items={["Model", "Runtime", "Bot"]}
                value={breakdown}
                set={(breakdown) => change({ breakdown })}
              />
            </Controls>
            {!rows.length && <Hint>No runs in this period.</Hint>}
            {rows.map((r) => {
              const share = data.total.cost ? r.cost / data.total.cost : 0;
              return (
                <View key={r.key} style={{ gap: 6 }}>
                  <View style={[s.row, { flexWrap: "wrap" }]}>
                    <Label style={[s.title, { flexGrow: 1, flexBasis: 120 }]}>{r.key}</Label>
                    <Label>{usd(r.cost)}</Label>
                  </View>
                  <Meter color={c.chart} value={share * 100} />
                  <Hint>
                    {sharePct(share)} · {r.runs} runs
                  </Hint>
                </View>
              );
            })}
          </Card>
        </>
      )}
    </Page>
  );
}
