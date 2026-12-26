import { describe, it, expect, vi } from "vitest";
import { runtimesFrom } from "@axe-os/api-types";
import { modelLimits } from "../../../../desktop/src/renderer/canvas/presets/runtime-limits";
import type { TaskSummary, Ask, Goal, NodeSample } from "@axe-os/api-types";
import { selectTasks, serviceSummaries, routineSummaries, type RunsListItem } from "@axe-os/data-hub";
import { stateCounts } from "../../../../desktop/src/renderer/canvas/presets/tasks-model";
import { topRows, decodeCost } from "../../../../desktop/src/renderer/canvas/presets/cost-model";
import { attentionQueue } from "../../../../desktop/src/renderer/canvas/presets/attention-model";
import { runOutcome } from "../../../../desktop/src/renderer/canvas/presets/runs-model";
import { goalCounts, routineCounts } from "../../../../desktop/src/renderer/canvas/presets/goals-model";
import { serviceCounts } from "../../../../desktop/src/renderer/canvas/presets/services-model";
import { nodeRuns } from "../../../../desktop/src/renderer/canvas/presets/fleet-model";
import { buildFlow, nameStrands, runCount } from "../../../../desktop/src/renderer/canvas/presets/pulse-model";
import { validateTier2ViewSpec, isTouchScopeAuthorized } from "../../../../desktop/src/shared/widget-sandbox";
import { boundPaneUiState } from "../../../../desktop/src/shared/canvas/contract";
import { matchesService, matchesRun, taskSpec } from "./filters";
import { widgetInfo, overviews } from "../catalog";
import { forStorage, restore, type Pane } from "../state";
import { route } from "../links";
vi.mock("../../native", () => ({ native: {} }));
const server = "https://example.org";
const task = (id: number, state = "in_progress") =>
  ({
    id,
    title: "Trail",
    owner: "bot:cedar",
    labels: ["maps"],
    pinned_node: "ridge",
    state,
    updated_at: "2025-01-01",
  }) as TaskSummary;
it("limits matches after sorting and keeps blocked work in the waiting count", () => {
  const list = Array.from({ length: 203 }, (_, i) => task(i + 1));
  const spec = taskSpec({ owner: "bot:cedar", label: "maps", sort: "id", q: " CEDAR Trail " });
  const matches = selectTasks(list, spec);
  expect(matches.total).toBe(203);
  expect(matches.tasks).toHaveLength(200);
  expect(matches.tasks[0].id).toBe(203);
  expect(selectTasks(list, taskSpec({ q: "#103" })).tasks).toEqual([task(103)]);
  expect(selectTasks([...list, task(204, "done")], taskSpec({ filter: "Done" })).total).toBe(1);
  expect(stateCounts([task(1, "blocked"), task(2, "waiting")]).waiting).toBe(2);
});
it("keeps unknown usage and folds tail rows into Other", () => {
  expect(decodeCost({ total: { unknown_runs: 2 } })?.unknownRuns).toBe(2);
  expect(
    topRows(Array.from({ length: 8 }, (_, i) => ({ cost: i + 1, runs: 1, key: String(i) }))).at(-1),
  ).toMatchObject({ cost: 6, runs: 3 });
});
it("separates interruptions, failed runs and live bot runs", () => {
  const run = {
    source: "task",
    ended_at: "yesterday",
    exit_code: 0,
    end_reason: "reconcile",
    live: false,
  } as RunsListItem;
  expect(runOutcome(run)).toBe("interrupted");
  expect(matchesRun(run, { filter: "Failed" })).toBe(false);
  expect(matchesRun({ ...run, exit_code: 1 }, { filter: "Failed", source: "task" })).toBe(true);
  expect(matchesRun({ ...run, live: true }, { source: "bot", filter: "Running" })).toBe(false);
});
it("prioritizes decisions and drops duplicate and rated cards", () => {
  const asks = [
    { id: "a", kind: "escalation", category: "decision", task: 2, at: "2025-03-01" },
    { id: "b", kind: "card", task: 1 },
    { id: "c", kind: "card", task: null, rating: "ok" },
  ] as unknown as Ask[];
  const q = attentionQueue([task(1, "escalated"), task(2, "escalated")], asks);
  expect(q.escalated.map((e) => e.task.id)).toEqual([2, 1]);
  expect(q.cards).toEqual([]);
});
it("filters failing jobs by node and omits service and routine secrets", () => {
  const jobs = serviceSummaries([
    {
      name: "tides",
      node: "ridge",
      enabled: true,
      env: { value: "private" },
      schedule: { cron: "0 6 * * *" },
      status: { last_exit: "exit 1" },
    },
  ]);
  expect(matchesService(jobs[0], { node: "ridge", filter: "Failing" })).toBe(true);
  expect(matchesService(jobs[0], { node: "park", filter: "Scheduled" })).toBe(false);
  expect(jobs[0]).not.toHaveProperty("env");
  expect(serviceCounts(jobs)).toMatchObject({ failing: 1, scheduled: 0 });
  const r = routineSummaries([
    { id: 1, enabled: false, pre_check: "private" },
    { id: 2, enabled: true, next_at: 42 },
  ]);
  expect(r[1]).not.toHaveProperty("pre_check");
  expect(routineCounts(r)).toMatchObject({ paused: 1, next: 42 });
  expect(
    goalCounts([{ state: "active", idle_since: "today", budget: { cost_spent: 20, cost_week: 10 } } as Goal]),
  ).toMatchObject({ active: 1, idle: 1, over: 1 });
});
it("links the right running task to its bot and node", () => {
  const sample = { runs: { task: { "bot:cedar": 1 }, bot: { "bot:birch": 1 } } } as unknown as NodeSample;
  const input = {
    samples: { ridge: sample },
    nodes: [{ name: "ridge", connected: true, state: "active" }],
    nodesReady: true,
    tasks: [task(9)],
    bots: [],
    done: [],
    services: [],
  };
  expect(nodeRuns(sample)).toEqual({ task: 1, bot: 1, service: 0 });
  const flow = buildFlow({ ...input, only: "cedar" });
  expect(runCount(flow.edges)).toBe(1);
  expect(nameStrands(flow, input)[0]).toMatchObject({ agent: "cedar", node: "ridge", task: { id: 9 } });
});
it("restores all eight panes and their filters and rejects unknown presets", () => {
  const tabs = Object.keys(overviews).map((name) => ({
    panes: [{ id: name, resource: { kind: "overview", name }, view: { filter: "All", bot: "cedar" } }],
    ratio: 0.5,
    focus: 0,
  }));
  const read = () => restore(JSON.stringify({ tabs, active: 2, server }), server);
  expect(read().tabs).toEqual(tabs);
  tabs[0].panes[0].resource.name = "constructor";
  expect(read().tabs).toEqual([]);
});
describe("store metadata only", () => {
  it("drops removed widgets on save without losing adjacent panes or moving focus", () => {
    const gone: Pane = { id: "w", resource: { kind: "widget", id: "distance" }, view: { removed: true } };
    const keep: Pane = { id: "t", resource: { kind: "task", id: 1 }, view: {} };
    const pair = { panes: [gone, keep], focus: 1, ratio: 0.6 };
    const solo = { panes: [keep], focus: 0, ratio: 0.6 };
    const state = { tabs: [{ ...solo, panes: [gone] }, pair, solo], active: 2 };
    expect(forStorage(state)).toEqual({ tabs: [solo, solo], active: 1 });
    expect(pair.panes).toHaveLength(2);
  });
  const m = {
    schemaVersion: "canvas.widget.v1",
    source: "store",
    id: "distance",
    title: "Distance",
    version: "1.0.0",
    entry: { kind: "blob", ref: "blob:" + "a".repeat(64) },
    requestedCapabilities: [],
    sizing: { minWidth: 120, minHeight: 100 },
    configSchema: { type: "object" },
    bindingsSchema: { type: "object" },
    defaults: {},
  };
  it("keeps only bounded text and revision and notices changed bundles", () => {
    const info = widgetInfo(m.id, JSON.stringify({ ...m, script: "window.top", url: server }));
    expect(info).toEqual({
      id: m.id,
      title: m.title,
      version: m.version,
      revision: m.version + "@" + "a".repeat(64),
    });
    expect(
      widgetInfo(m.id, JSON.stringify({ ...m, entry: { kind: "blob", ref: "blob:" + "b".repeat(64) } }))?.revision,
    ).not.toBe(info?.revision);
    expect(widgetInfo("other", JSON.stringify(m))).toBeNull();
  });
  it.each([
    "widget:axe.tasks",
    "widget:../map",
    "widget:javascript:alert(1)",
    "widget:https://example.org",
    "widget:top/window",
  ])("denies %s without falling through to a browser", (ref) => {
    expect(route(ref, server)).toEqual({ kind: "denied" });
  });
  it.each([
    "https://example.org",
    "javascript:alert(1)",
    "file:///tmp/example",
    "data:text/html,<script>",
    "//example.org",
  ])("rejects external entries %s", (ref) => {
    expect(widgetInfo(m.id, JSON.stringify({ ...m, entry: { kind: "blob", ref } }))).toBeNull();
  });
  it("rejects malformed or oversized input and accepts no widget subscriptions or writes", () => {
    for (const msg of [
      "}",
      "null",
      "[]",
      JSON.stringify({ type: "open_resource", ref: "https://example.org" }),
      JSON.stringify({ ...m, title: "a".repeat(65537) }),
    ])
      expect(widgetInfo(m.id, msg)).toBeNull();
    expect(boundPaneUiState({ payload: "x".repeat(17000) })).toBeUndefined();
    const grants = new Set<string>();
    for (const msg of [null, [], { kind: "chat.messages" }, { kind: "services.list" }, { type: "hub_action" }])
      expect(validateTier2ViewSpec(msg, grants).ok).toBe(false);
    expect(isTouchScopeAuthorized("tasks", grants)).toBe(false);
  });
});

it("keeps a legacy runtime's account quota without adding model rows", () => {
  const [runtime] = runtimesFrom({ runtimes: [{ name: "atlas", quota: { utilization: 0.24 } }] }).runtimes;
  expect(modelLimits(runtime!, 100)).toEqual([]);
  expect(runtime!.quota?.utilization).toBe(0.24);
});

it("separates held, timed and unmetered model windows without holding the login", () => {
  const [runtime] = runtimesFrom({
    runtimes: [
      {
        name: "atlas",
        state: "ok",
        model_limits: [
          { model: "Fable", held: true, resets_at: 200, utilization: 1 },
          { model: "Opus", held: false, resets_at: 400, utilization: 0 },
          { model: "Sonnet", utilization: null },
          null,
        ],
      },
    ],
  }).runtimes;
  const rows = modelLimits(runtime!, 100);
  expect(rows[0]).toMatchObject({ pct: 100, detail: expect.stringMatching(/^Fable · out until /) });
  expect(rows[1]).toMatchObject({ pct: 0, detail: "Opus · resets in 5m" });
  expect(rows[2]).toMatchObject({ pct: null, detail: "Sonnet" });
  expect(rows).toHaveLength(3);
  expect(modelLimits(runtime!, 201)[0]?.detail).not.toContain("out until");
  expect(runtime!.state).toBe("ok");
});
