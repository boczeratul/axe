import * as SecureStore from "expo-secure-store";
import { beside, pair } from "./layout";
import { edit, empty, place, restore, without } from "./state";
import { CanvasStore } from "./store";

const server = "https://example.test";
const two = edit(place(place(empty, "task:418", false), "doc:plan.md", false), { focus: 0, ratio: 0.6 });
const three = place(two, "run:task/77", true);
const saved = { ...three, server, width: 0.7 };

test("the third pane replaces the selected one, closing a tab returns to the pair", () => {
  const changed = place(two, "axe.fleet", false);
  expect(changed.tabs[0].panes.map((p) => p.target)).toEqual(["axe.fleet", "doc:plan.md"]);
  expect(without(three, (p) => p.target.startsWith("run:"))).toEqual(two);
  expect(without(two, (p) => p.target === "task:418").tabs[0]).toMatchObject({ focus: 0, panes: [{ target: "doc:plan.md" }] });
  expect(without(three, () => true)).toEqual(empty);
});

test("only well-formed local layouts are restored, with their focus and both widths", () => {
  const raw = JSON.stringify(saved);
  expect(restore(raw, server)).toEqual({ ...three, width: 0.7 });
  expect(restore(raw, server + ":444")).toEqual(empty);
  expect(restore("{", server)).toEqual(empty);
  const t = two.tabs[0];
  const p = t.panes[0];
  for (const patch of [{ active: -1 }, { width: 2 }, { tabs: [] }, ...[
    { focus: -1 }, { ratio: "1" }, { panes: [p, p] }, { panes: [...t.panes, p] }, { panes: [{ ...p, filters: { by: "bad" } }] }, { panes: [{ ...p, target: 7 }] },
  ].map((broken) => ({ tabs: [t, { ...t, ...broken }] }))]) expect(restore(JSON.stringify({ ...saved, ...patch }), server)).toEqual(empty);
});

test("folding does not change the saved split or put a handle on a hinge", () => {
  const t = two.tabs[0];
  expect(pair(t, 643)).toBeUndefined();
  expect(pair(t, 644)?.x).toBe(324);
  expect(pair(t, 820)?.x).toBe(492);
  expect(beside(20, 639).writing).toBeUndefined();
  expect(beside(20, 640).canvas).toEqual({ left: 340, width: 320 });
  expect(beside(0, 1200, { x: 388, y: 0, width: 28, height: 850 })).toEqual({ writing: { left: 0, width: 388 }, canvas: { left: 416, width: 784 }, max: 0 });
  expect(beside(0, 1200, undefined, 0.7).canvas.width).toBe(840);
});

test("removal changes only the saved layout, preserving a neighbour and the active tab", async () => {
  const store = new CanvasStore();
  await store.load(server);
  const gone = "widget:school-map";
  store.show("chat", gone, true);
  store.show("chat", gone, true);
  store.show("chat", "axe.tasks");
  store.missing(gone, true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const next = new CanvasStore();
  await next.load(server);
  expect(store.get().tabs).toHaveLength(2);
  expect(next.get()).toMatchObject({ active: 0, tabs: [{ focus: 0, panes: [{ target: "axe.tasks" }] }] });
  store.missing(gone, false);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await next.load(server);
  expect(next.get()).toEqual(store.get());
  await store.clear();
});

test("disconnect drains an in-flight write and rejects a late event from the viewer", async () => {
  const store = new CanvasStore();
  await store.load(server);
  let finish!: () => void;
  const write = SecureStore.setItemAsync;
  const real = jest.mocked(write).getMockImplementation()!;
  jest.mocked(write).mockImplementationOnce((k, v) => new Promise((resolve) => { finish = () => resolve(real(k, v)); }));
  store.show("chat", "task:418");
  await Promise.resolve();
  const done = store.clear();
  store.show("chat", "axe.pulse");
  finish();
  await done;
  expect(await SecureStore.getItemAsync("axe.canvas")).toBeNull();
  expect(store.get()).toEqual(empty);
});

test("older layouts and separate Pulse and Goals filters restore, unknown metrics do not", () => {
  const old = JSON.parse(JSON.stringify(saved));
  expect(restore(JSON.stringify(old), server).tabs).toEqual(saved.tabs);
  const first = old.tabs[0].panes[0];
  first.filters = { pulseBot: "harbor", pulseMetric: "you", goalTab: "routines" };
  expect(restore(JSON.stringify(old), server).tabs[0].panes[0].filters).toEqual(first.filters);
  first.filters.pulseMetric = "unknown";
  expect(restore(JSON.stringify(old), server)).toEqual(empty);
});
