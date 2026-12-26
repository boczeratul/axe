import { metrics as k } from "../../tokens";
import { useMemo } from "react";
import { View } from "react-native";
import type { NodeSummary, RoutineSummary, ServiceSummary } from "@axe-os/api-types";
import {
  useNodeRuntimes,
  GROUP_NOTE,
  type NodeRuntimes,
} from "../../../../desktop/src/renderer/canvas/presets/node-runtimes";
import { useNodeMetrics } from "../../../../desktop/src/renderer/canvas/presets/pulse-data";
import {
  nodeStatus,
  nodeTitle,
  nodeLoad,
  nodeRuns,
  runtimeStatus,
  pctText,
} from "../../../../desktop/src/renderer/canvas/presets/fleet-model";
import { modelLimits } from "../../../../desktop/src/renderer/canvas/presets/runtime-limits";
import { plural } from "../../../../desktop/src/renderer/canvas/presets/pulse-model";
import {
  serviceNodeLabel,
  serviceCounts,
  serviceTime,
  serviceDetail,
  serviceTone,
  stateWord,
} from "../../../../desktop/src/renderer/canvas/presets/services-model";
import {
  OPEN,
  goalCounts,
  routineCounts,
  budgetText,
  overBudget,
  goalStateWord,
} from "../../../../desktop/src/renderer/canvas/presets/goals-model";
import { relTime } from "../../../../packages/ui/src/components/ref-view";
import { useView } from "../../session";
import { Label, Hint, styles as s, useColors } from "../../ui";
import { Card } from "../common";
import { matchesService } from "./filters";
import {
  Header,
  Row,
  Rows,
  Page,
  Menu,
  Choices,
  Controls,
  Meter,
  Stats,
  useNow,
  useHost,
  Problem,
  type Props,
} from "./parts";
import type { NodeMetricsSnapshot } from "@axe-os/data-hub";
function Log({ name }: { name: string }) {
  const snap = useView({ kind: "service.logs", name, lines: 100 });
  return (
    <Card>
      <Hint>The last 100 lines, from its node.</Hint>
      <Problem snap={snap} />
      {!snap.error && (
        <Label selectable style={{ fontFamily: "Menlo", fontSize: k.codeFontSize }}>
          {snap.log?.text ||
            snap.log?.unavailable ||
            (snap.status === "ready" ? "No log from its node." : "Loading…")}
        </Label>
      )}
    </Card>
  );
}
export function ServiceRow({
  service: t,
  now,
  node,
  pane,
}: {
  service: ServiceSummary;
  now: number;
  node: string;
  pane: Props;
}) {
  const open = pane.view.open === t.name;
  return (
    <Row
      title={t.name}
      id={"service-" + t.name}
      status={stateWord(t)}
      active={serviceTone(t) === "ok"}
      warn={serviceTone(t) === "failed"}
      detail={serviceDetail(t)}
      meta={[t.bot || t.owner?.replace(/^bot:/, ""), node, serviceTime(t, now), open ? "Hide log" : "View log"]
        .filter(Boolean)
        .join(" · ")}
      onPress={() => pane.change({ open: open ? undefined : t.name })}
    >
      {open && <Log name={t.name} />}
    </Row>
  );
}
export function Services(pane: Props) {
  const snap = useView({ kind: "services.list" });
  const nodes = useView({ kind: "nodes.list" });
  const now = useNow(1000);
  const counts = serviceCounts(snap.services);
  const name = (key: string) => serviceNodeLabel(key, nodes.nodes, nodes.status === "ready");
  const rows = snap.services.filter((t) => matchesService(t, pane.view));
  return (
    <Rows
      pane={pane}
      snap={snap}
      rows={rows}
      id={(t) => t.name}
      header={
        <Header pane={pane} detail={pane.view.filter ?? "All"}>
          <Stats
            ready={snap.status === "ready"}
            items={{
              Running: counts.running,
              Scheduled: counts.scheduled,
              Failing: counts.failing,
              Stopped: counts.stopped,
            }}
          />
          <Controls>
            <Choices
              items={["All", "Long-running", "Scheduled", "Failing"]}
              value={pane.view.filter ?? "All"}
              set={(filter) => pane.change({ filter, offset: 0 })}
            />
            <Menu
              title="All nodes"
              items={snap.services.flatMap((t) => (t.node && name(t.node) !== "No node" ? [t.node] : [])).sort()}
              format={name}
              value={pane.view.node}
              set={(node) => pane.change({ node, offset: 0 })}
            />
          </Controls>
        </Header>
      }
      render={(t) => <ServiceRow service={t} node={t.node ? name(t.node) : ""} now={now} pane={pane} />}
      empty={
        pane.view.filter === "Failing"
          ? "No service is failing."
          : snap.services.length
            ? "No services match."
            : "No services yet."
      }
    />
  );
}
export function RoutineRow({ r, pane, now }: { r: RoutineSummary; pane: Props; now: number }) {
  const ref = r.latest_task ? "task:" + r.latest_task : "";
  return (
    <Row
      title={r.name}
      status={
        r.archived ? "Archived" : r.enabled ? (r.next_at > 0 ? "Next " + relTime(r.next_at, now) : "On") : "Paused"
      }
      active={r.enabled && !r.archived}
      detail={r.title}
      meta={[r.cron, r.timezone, r.owner?.replace(/^bot:/, ""), r.latest_task && "#" + r.latest_task]
        .filter(Boolean)
        .join(" · ")}
      onPress={ref ? () => pane.follow(ref) : undefined}
      onLongPress={ref ? () => pane.follow(ref, true) : undefined}
    />
  );
}
export function Goals(pane: Props) {
  const goals = useView({ kind: "goals.list" });
  const routines = useView({ kind: "routines.list" });
  const now = useNow();
  const {
    view: { section = "Goals", filter = "Open", open },
    change,
  } = pane;
  const g = goalCounts(goals.goals),
    r = routineCounts(routines.routines);
  const isGoals = section === "Goals";
  const header = (
    <Header pane={pane} detail={section + " · " + filter}>
      <Stats
        ready={(isGoals ? goals : routines).status === "ready"}
        items={
          isGoals
            ? { Active: g.active, Proposed: g.proposed, Idle: g.idle, "Over budget": g.over }
            : {
                Enabled: r.enabled,
                Paused: r.paused,
                Archived: r.archived,
                "Next firing": r.next ? relTime(r.next, now) : "–",
              }
        }
      />
      <Controls>
        <Choices items={["Goals", "Routines"]} value={section} set={(section) => change({ section, offset: 0 })} />
        <Choices items={["Open", "All"]} value={filter} set={(filter) => change({ filter, offset: 0 })} />
      </Controls>
    </Header>
  );
  if (!isGoals)
    return (
      <Rows
        key="routines"
        pane={pane}
        snap={routines}
        header={header}
        rows={routines.routines.filter((t) => filter === "All" || !t.archived)}
        id={(t) => String(t.id)}
        render={(t) => <RoutineRow r={t} pane={pane} now={now} />}
        empty={routines.routines.length ? "No open routines." : "No routines yet."}
      />
    );
  return (
    <Rows
      key="goals"
      pane={pane}
      snap={goals}
      header={header}
      rows={goals.goals.filter((t) => filter === "All" || OPEN.has(t.state))}
      id={(t) => String(t.id)}
      empty={goals.goals.length ? "No open goals." : "No goals yet."}
      render={(t) => {
        const expanded = open === t.name;
        const b = t.budget;
        return (
          <Row
            title={t.name}
            status={[goalStateWord(t), t.state === "active" && t.idle_since && "Idle", budgetText(t)]
              .filter(Boolean)
              .join(" · ")}
            active={t.state === "active"}
            warn={overBudget(t)}
            detail={expanded ? undefined : t.intent.length > 160 ? t.intent.slice(0, 157) + "…" : t.intent}
            meta={t.bots.join(", ")}
            onPress={() => change({ open: expanded ? undefined : t.name })}
          >
            {expanded && (
              <Card>
                <Label>{t.intent}</Label>
                <Hint>Owner · {t.owner || "–"}</Hint>
                <Hint>Bots · {t.bots.join(", ") || "–"}</Hint>
                <Hint>Labels · {t.labels?.join(", ") || "–"}</Hint>
                <Hint>Deadline · {t.deadline || "–"}</Hint>
                <Hint>Cost this week · {budgetText(t) || "–"}</Hint>
                {b && (
                  <Hint>
                    Attention this week · {b.attention_spent}
                    {b.attention_week != null ? " of " + b.attention_week : ""}
                  </Hint>
                )}
              </Card>
            )}
          </Row>
        );
      }}
    />
  );
}
export function NodeCard({ node, snap }: { node: NodeSummary; snap?: NodeMetricsSnapshot }) {
  const sample = snap?.series?.current;
  const runs = nodeRuns(sample);
  return (
    <Card>
      <Label style={s.title}>{nodeTitle(node)}</Label>
      <Hint>{[nodeStatus(node).word, sample?.node_version].filter(Boolean).join(" · ")}</Hint>
      <Problem snap={snap} />
      {sample ? (
        <>
          {nodeLoad(sample).map((m) => (
            <View key={m.label} style={{ gap: 5 }}>
              <Hint>{[m.label, pctText(m.pct), m.detail].filter(Boolean).join(" · ")}</Hint>
              <Meter value={m.pct ?? 0} high={(m.pct ?? 0) >= 85} />
            </View>
          ))}
          <Hint>
            {[plural(runs.task, "task run"), plural(runs.bot, "bot run"), plural(runs.service, "service")].join(
              " · ",
            )}
          </Hint>
        </>
      ) : (
        !snap?.error && (
          <Hint>
            {!node.connected
              ? "No recent sample: it reports once connected."
              : snap?.status === "ready"
                ? "No sample yet."
                : "Loading…"}
          </Hint>
        )
      )}
    </Card>
  );
}
function FleetHeading({ title, count }: { title: string; count?: number }) {
  return (
    <View style={[s.row, { gap: k.space1, flexWrap: "wrap" }]}>
      <Label style={s.title}>{title}</Label>
      {count != null && <Hint>{count}</Hint>}
    </View>
  );
}

export function Runtimes({
  groups,
  now,
  count,
}: {
  groups: readonly NodeRuntimes[];
  now: number;
  count?: number;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 12 }}>
      <FleetHeading title="Runtimes" count={count} />
      {count === 0 && groups.every((g) => g.state === "ready") ? (
        <Card>
          <Hint>No runtimes yet.</Hint>
        </Card>
      ) : (
        groups.map((g) => (
          <View key={g.key}>
            {groups.length > 1 && <Hint>{g.node ? nodeTitle(g.node) : g.key}</Hint>}
            {!g.runtimes.length && <Hint>{GROUP_NOTE[g.state]}</Hint>}
            {g.runtimes.map((r) => {
              const st = runtimeStatus(r);
              const q = r.quota;
              return (
                <Row
                  key={r.name}
                  title={r.name}
                  status={st.word}
                  active={st.tone === "ok"}
                  warn={st.tone === "failed"}
                  meta={[r.harness, r.in_use && r.in_use + " running"].filter(Boolean).join(" · ")}
                  detail={r.state !== "ok" ? r.last_failure?.message : undefined}
                >
                  {q?.utilization != null && (
                    <View style={{ gap: 6, paddingHorizontal: k.space12px, paddingBottom: k.space12px }}>
                      <Meter value={q.utilization * 100} high={q.utilization >= 0.85} />
                      <Hint>
                        {[
                          Math.round(q.utilization * 100) + "% quota used",
                          q.group,
                          q.window?.replace(/_/g, " "),
                          q.resets_at && "resets " + relTime(q.resets_at, now),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Hint>
                    </View>
                  )}
                  {modelLimits(r, now / 1000).map(({ model, pct, detail }) => (
                    <View
                      key={model}
                      style={{ gap: 6, paddingHorizontal: k.space12px, paddingBottom: k.space12px }}
                    >
                      {pct != null && (
                        <Meter value={pct} color={pct >= 92 ? c.danger : pct >= 80 ? c.warning : c.accent} />
                      )}
                      <Hint>{pct == null ? detail : `${pctText(pct)} quota used · ${detail}`}</Hint>
                    </View>
                  ))}
                </Row>
              );
            })}
          </View>
        ))
      )}
    </View>
  );
}
export function Fleet(pane: Props) {
  const host = useHost(),
    now = useNow();
  const snap = useView({ kind: "nodes.list" });
  const list = useMemo(
    () =>
      [...snap.nodes].sort(
        (a, b) => Number(b.connected) - Number(a.connected) || nodeTitle(a).localeCompare(nodeTitle(b)),
      ),
    [snap.nodes],
  );
  const metrics = useNodeMetrics(host, list);
  const groups = useNodeRuntimes(host, snap, list);
  const rts = groups.flatMap((g) => g.runtimes);
  const known = groups.some((g) => g.state === "ready");
  const ready = rts.filter((r) => runtimeStatus(r).tone === "ok").length;
  const trouble = rts.filter((r) => ["warn", "failed"].includes(runtimeStatus(r).tone)).length;
  const running =
    list.length && list.every((n) => ["ready", "error"].includes(metrics[n.name]?.status))
      ? list.reduce((acc, n) => {
          const r = nodeRuns(metrics[n.name]?.series?.current);
          return acc + r.task + r.bot;
        }, 0)
      : undefined;
  return (
    <Page pane={pane}>
      <Header pane={pane} detail="Nodes and runtimes">
        <Stats
          live={["Nodes online", "Running", "Runtimes"]}
          items={{
            "Nodes online":
              snap.status === "ready" ? list.filter((n) => n.connected).length + "/" + list.length : undefined,
            Running: running,
            Runtimes: known ? ready + "/" + rts.length : undefined,
            "Need a look": known ? trouble : undefined,
          }}
        />
      </Header>
      <Problem snap={snap} />
      <FleetHeading title="Nodes" count={snap.status === "ready" ? list.length : undefined} />
      {list.map((n) => (
        <NodeCard key={n.name} node={n} snap={metrics[n.name]} />
      ))}
      {!list.length && !snap.error && (
        <Card>
          <Hint>{snap.status === "ready" ? "No nodes yet." : "Loading…"}</Hint>
        </Card>
      )}
      <Runtimes groups={groups} now={now} count={known ? rts.length : undefined} />
    </Page>
  );
}
