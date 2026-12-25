import { metrics as k } from "../../tokens";
import { useContext, useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, ScrollView, View } from "react-native";
import {
  buildFlow,
  nameStrands,
  nodeName,
  ownerKey,
  plural,
  runCount,
  serviceOwner,
  workState,
  openDeps,
} from "../../../../desktop/src/renderer/canvas/presets/pulse-model";
import { usePulseData, type PulseData } from "../../../../desktop/src/renderer/canvas/presets/pulse-data";
import {
  dayKey,
  doneByDay,
  heatOf,
  spendByDay,
  stackDays,
  sum,
} from "../../../../desktop/src/renderer/canvas/presets/pulse-stats";
import { runtimeStatus } from "../../../../desktop/src/renderer/canvas/presets/fleet-model";
import { usd } from "../../../../desktop/src/renderer/canvas/presets/cost-model";
import { LiveUpdates } from "../../session";
import { Label, Hint, useColors, styles as s } from "../../ui";
import { Card, body } from "../common";
import { Bars, Choices, Header, Menu, Problem, Stats, useHost, type Props } from "./parts";
import { TaskRow } from "./Work";
import { NodeCard, Runtimes, ServiceRow, RoutineRow } from "./Operations";

function useMotion(shown: boolean) {
  const [reduce, setReduce] = useState(true);
  const progress = useMemo(() => new Animated.Value(0.5), []);
  useEffect(() => {
    let current = true;
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      current = false;
      setReduce(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (current) setReduce(value);
    });
    return () => {
      current = false;
      sub.remove();
    };
  }, []);
  useEffect(() => {
    if (!shown || reduce) {
      progress.setValue(0.5);
      return;
    }
    progress.setValue(0);
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 2600,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress, shown, reduce]);
  return progress;
}
function Track({ progress }: { progress: Animated.Value }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  return (
    <View
      style={{ flex: 1, height: 12, overflow: "hidden", marginHorizontal: 10, justifyContent: "center" }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <View style={{ height: 2, backgroundColor: c.line }} />
      <Animated.View
        key={width}
        style={{
          height: 10,
          width: 10,
          borderRadius: 5,
          position: "absolute",
          top: 1,
          backgroundColor: c.accent,
          transform: [
            {
              translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0, width - 10)] }),
            },
          ],
        }}
      />
    </View>
  );
}
function History({ pane, data }: { pane: Props; data: PulseData }) {
  const c = useColors();
  const {
    view: { lens = "you", bot = "" },
    change,
  } = pane;
  const { owners, named, now } = data;
  const cost = data.cost.value,
    history = data.history.value,
    attention = data.attention.value;
  const spend = cost && stackDays(spendByDay(cost, bot), !!bot);
  const done = history && stackDays(doneByDay(history, named ? owners : null, bot), !!bot || !named);
  const heat = heatOf(lens, attention, history, owners, bot, now);
  const [picked, pick] = useState<number>();
  const index = picked ?? heat.days.length - 1;
  const grid = heat.grid,
    peak = Math.max(1, ...(grid?.flat() ?? []));
  const runs = bot ? attention?.runs?.map(sum) : cost?.days.map((d) => d.runs);
  return (
    <>
      <Label style={s.title}>Last 14 days</Label>
      <Stats
        items={{
          "Spend today": spend ? usd(spend.totals.at(-1) ?? 0) : undefined,
          "Runs today": runs?.at(-1),
          "Completed today": done?.totals.at(-1),
        }}
      />
      <Card>
        <Label style={s.title}>Spend · {spend ? usd(spend.total) : "–"}</Label>
        {cost && spend && spend.totals.length ? (
          <>
            <Bars
              values={spend.totals}
              labels={cost.days.map((d, i) => dayKey(d.day) + " · " + usd(spend.totals[i]))}
            />
            <Hint>{spend.keys.map((k) => k.name + " " + usd(k.total)).join(" · ")}</Hint>
          </>
        ) : (
          <Hint>{data.cost.failed ? "Spend unavailable" : cost ? "No spend yet" : "Loading…"}</Hint>
        )}
        <Hint>{runs ? plural(sum(runs), "run") + " in 14 days" : "Runs unavailable"}</Hint>
      </Card>
      <Card>
        <Label style={s.title}>Completed · {done?.total ?? "–"}</Label>
        {history && done ? (
          <>
            <Bars
              values={done.totals}
              labels={history.days.map((d, i) => dayKey(d) + " · " + plural(done.totals[i], "task"))}
            />
            <Hint>{done.keys.map((k) => k.name + " " + k.total).join(" · ")}</Hint>
          </>
        ) : (
          <Hint>{data.history.failed ? "History unavailable" : "Loading…"}</Hint>
        )}
      </Card>
      <Card>
        <Choices
          items={["Your attention", "Runs started"]}
          value={lens === "you" ? "Your attention" : "Runs started"}
          set={(v) => change({ lens: v === "you" ? "you" : "runs" })}
        />
        {grid ? (
          <>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Hint>00:00</Hint>
              <Hint>12:00</Hint>
              <Hint>23:00</Hint>
            </View>
            <View style={{ gap: 2 }}>
              {grid.map((row, i) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={dayKey(heat.days[i]) + ", " + plural(sum(row), heat.unit)}
                  onPress={() => pick(i)}
                  style={{ flexDirection: "row", gap: 2, minHeight: k.touch }}
                >
                  {row.map((v, h) => (
                    <View
                      key={h}
                      style={{
                        flex: 1,
                        borderRadius: 2,
                        backgroundColor: v ? c.accent : c.line,
                        opacity: v ? 0.3 + (0.7 * v) / peak : 0.55,
                      }}
                    />
                  ))}
                </Pressable>
              ))}
            </View>
            <Hint>
              {dayKey(heat.days[index])} · {plural(sum(grid[index] ?? []), heat.unit)}
            </Hint>
            <Hint>{grid[index]?.flatMap((v, h) => (v ? [h + ":00 · " + v] : [])).join("    ")}</Hint>
          </>
        ) : heat.perDay ? (
          <Bars values={heat.perDay} labels={heat.days.map((d, i) => dayKey(d) + " · " + heat.perDay![i])} />
        ) : (
          <Hint>{data.attention.failed ? "Attention unavailable" : "No hourly data yet."}</Hint>
        )}
      </Card>
    </>
  );
}
export function Pulse(pane: Props) {
  const host = useHost();
  const {
    view: { bot = "" },
    change,
    follow,
  } = pane;
  const data = usePulseData(host, bot);
  const { now, nodeList: nodes, taskList: tasks, botList: bots, samples, done } = data;
  const input = { nodes, tasks, bots, samples, done, nodesReady: data.nodes?.status === "ready" };
  const all = buildFlow(input);
  const flow = bot ? buildFlow({ ...input, only: bot }) : all;
  const strands = nameStrands(flow, { nodes, bots, tasks, services: data.services?.services ?? [] });
  const [bottom, setBottom] = useState(0);
  const [inView, setInView] = useState(true);
  const liveUpdates = useContext(LiveUpdates);
  const progress = useMotion(liveUpdates && inView && strands.length > 0);
  const active = bots.filter((b) => !b.archived);
  const live = runCount(all.edges);
  const mine = tasks.filter((t) => !bot || ownerKey(t.owner) === bot);
  const recent = done.filter((d) => !bot || ownerKey(d.task.owner) === bot);
  const inState = (state: string) => tasks.filter((t) => workState(t) === state).length;
  const runtimes = data.runtimes.flatMap((g) => (g.node?.connected === false ? [] : g.runtimes));
  const services = (data.services?.services ?? []).filter((t) => !bot || serviceOwner(t) === bot);
  const routines = (data.routines?.routines ?? []).filter(
    (t) => !t.archived && (!bot || ownerKey(t.owner) === bot),
  );
  const server = nodes.map((n) => data.metrics[n.name]?.series?.server_version).find(Boolean);
  const c = useColors();
  return (
    <ScrollView
      style={s.flex}
      testID="overview-pulse"
      contentContainerStyle={body}
      scrollEventThrottle={120}
      onScroll={(e) => setInView(e.nativeEvent.contentOffset.y < bottom)}
      contentOffset={{ x: 0, y: pane.view.offset ?? 0 }}
      onScrollEndDrag={(e) => change({ offset: Math.max(0, e.nativeEvent.contentOffset.y) })}
      onMomentumScrollEnd={(e) => change({ offset: Math.max(0, e.nativeEvent.contentOffset.y) })}
    >
      <Header pane={pane}>
        <Label style={{ fontWeight: "600", fontSize: k.textH2 }}>
          {data.nodes?.status === "error"
            ? "Nodes unavailable"
            : !input.nodesReady
              ? "Connecting"
              : !liveUpdates
                ? "Last update · " + plural(live, "run")
                : plural(live, "run") + " live on " + plural(nodes.filter((n) => n.connected).length, "node")}
        </Label>
        <Hint>
          {plural(inState("running"), "task")} in progress · {active.filter((b) => b.live_run != null).length} of{" "}
          {active.length} bots awake · {inState("queued")} queued · {inState("blocked")} blocked ·{" "}
          {inState("escalated")} escalated
        </Hint>
        <Menu title="All bots" items={active.map((b) => b.name)} value={bot} set={(bot) => change({ bot })} />
      </Header>
      <Problem snap={data.active} />
      <Problem snap={data.nodes} />
      <View
        onLayout={(e) => {
          const { y, height } = e.nativeEvent.layout;
          setBottom(y + height);
          setInView((pane.view.offset ?? 0) < y + height);
        }}
      >
        <Card>
          <Label style={s.title}>{liveUpdates ? "Live work" : "Last known work"}</Label>
          <Hint>
            {[
              plural(strands.length, "run"),
              bot || flow.agents.filter((a) => a.total).length + " of " + flow.agents.length + " agents busy",
              recent.length + " done in 3 h",
            ].join(" · ")}
          </Hint>
          {!strands.length && <Hint>{input.nodesReady ? "Nothing running" : "Waiting for nodes"}</Hint>}
          {strands.map((r, i) => {
            const link = r.task ? "task:" + r.task.id : "";
            const content = (
              <>
                <View style={s.row}>
                  <Label style={{ maxWidth: "35%", fontWeight: "600" }}>{r.agent}</Label>
                  <Track progress={progress} />
                  <Label style={{ maxWidth: "35%", fontWeight: "600" }}>{nodeName(nodes, r.node)}</Label>
                </View>
                <Hint style={r.task ? { color: c.accent } : undefined}>{r.title}</Hint>
              </>
            );
            return link ? (
              <Pressable
                accessibilityRole="button"
                testID={"strand-" + r.task?.id}
                accessibilityLabel={r.title + ", " + r.detail}
                key={i}
                onPress={() => follow(link)}
                onLongPress={() => follow(link, true)}
                style={{ minHeight: 54, gap: 5, justifyContent: "center" }}
              >
                {content}
              </Pressable>
            ) : (
              <View key={i} style={{ gap: 5, paddingVertical: 6 }}>
                {content}
              </View>
            );
          })}
          {[...mine.filter((t) => workState(t) !== "running"), ...recent.map((d) => d.task)].map((t) => {
            const state = workState(t);
            const where =
              state === "escalated" || state === "done"
                ? nodeName(nodes, nodes.find((n) => n.name === t.pinned_node?.replace(/^node:/, ""))?.name ?? "")
                : ownerKey(t.owner);
            const waiting = openDeps(t.deps?.blocked_by)
              .map((d) => "#" + d.id)
              .join(", ");
            return (
              <Pressable
                key={t.id}
                accessibilityRole="button"
                accessibilityLabel={"#" + t.id + " " + t.title + " " + state + " " + where}
                style={{ minHeight: 44, justifyContent: "center" }}
                onPress={() => follow("task:" + t.id)}
                onLongPress={() => follow("task:" + t.id, true)}
              >
                <Hint style={{ color: state === "escalated" ? c.danger : state === "done" ? c.accent : c.sub }}>
                  ● {where} · #{t.id} {state}
                  {waiting ? " · waiting on " + waiting : ""}
                </Hint>
              </Pressable>
            );
          })}
        </Card>
      </View>
      <Label style={s.title}>Nodes{server ? " · " + server : ""}</Label>
      {nodes.map((n) => (
        <NodeCard key={n.name} node={n} snap={data.metrics[n.name]} />
      ))}
      {!nodes.length && <Hint>No nodes yet</Hint>}
      <Hint>
        {runtimes.filter((r) => runtimeStatus(r).tone === "ok").length} of {runtimes.length} ready ·{" "}
        {sum(runtimes.map((r) => r.in_use))} running
      </Hint>
      <Runtimes groups={data.runtimes} now={now} />
      <History data={data} pane={pane} />
      <Label style={s.title}>Tasks</Label>
      {mine.map((t) => (
        <TaskRow key={t.id} task={t} now={now} follow={follow} />
      ))}
      {!mine.length && <Hint>No active tasks.</Hint>}
      <Label style={s.title}>Services</Label>
      <Problem snap={data.services} />
      {services.map((t) => (
        <ServiceRow
          key={t.name}
          service={t}
          node={t.node ? nodeName(nodes, t.node.replace(/^node:/, "")) : ""}
          now={now}
          pane={pane}
        />
      ))}
      {!services.length && <Hint>No services yet.</Hint>}
      <Label style={s.title}>Routines</Label>
      <Problem snap={data.routines} />
      {routines.map((r) => (
        <RoutineRow key={r.id} r={r} pane={pane} now={now} />
      ))}
      {!routines.length && <Hint>No routines yet.</Hint>}
    </ScrollView>
  );
}
