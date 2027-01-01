import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { Dimensions } from "react-native";
import { session } from "./session";
import { findBox, getBox } from "./test/box";
import { NOW, Server, SHA } from "./test/server";

const { kept } = SecureStore as unknown as { kept: Map<string, string> };
const original = Dimensions.get("window");
const resize = (width: number) => act(() => Dimensions.set({ window: { ...original, width } }));
let server: Server;
let hour = 0;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW + ++hour * 3_600_000, advanceTimers: true });
  kept.clear();
  server = new Server().install();
  kept.set("axe.server", JSON.stringify({ url: server.origin, key: server.key }));
});
afterEach(async () => {
  await act(() => session.disconnect());
  await resize(original.width);
  jest.useRealTimers();
});

const tap = async (name: string, role: "button" | "menuitem" | "tab" = "button") => fireEvent.press(await screen.findByRole(role, { name }));
const hold = (el: ReturnType<typeof screen.getByText>) => fireEvent(el, "longPress", { nativeEvent: { pageY: 200 } });

test("the phone returns to the same draft and a second copy of an overview keeps its own filters", async () => {
  await resize(390);
  await renderRouter("./src/app", { initialUrl: "/chat/2" });
  const input = await findBox("Message harbor");
  await fireEvent.changeText(input, "Still writing");
  await tap("Canvas");
  await fireEvent.changeText(await screen.findByLabelText("Search Canvas"), "spend");
  await tap("Cost & Usage");
  await tap("30d", "tab");
  await tap("New tab");
  await tap("Cost & Usage");
  expect(screen.getByRole("tab", { name: "7d" }).props.accessibilityState.selected).toBe(true);
  await tap("Close tab, Cost & Usage");
  await fireEvent.press(screen.getByTestId("canvas-back"));
  expect(getBox("Message harbor") === input).toBe(true);
  expect(input.props.value).toBe("Still writing");
  await tap("Canvas");
  expect(screen.getByRole("tab", { name: "30d" }).props.accessibilityState.selected).toBe(true);
  await waitFor(() => expect(kept.get("axe.canvas")).toContain("30d"));
  await act(() => session.disconnect());
  expect(kept.has("axe.canvas")).toBe(false);
});

test("a held link and a nested preview open beside the same thread, then fold to the selected pane", async () => {
  await resize(1200);
  server.says("bot:harbor", 21, "Check [the booking calendar](task:418).");
  await renderRouter("./src/app", { initialUrl: "/chat/21?parent=2" });
  const box = await findBox("Reply in thread");
  expect(screen.getAllByRole("button", { name: "Canvas" })).toHaveLength(1);
  await fireEvent.changeText(box, "Keep this");
  await hold(await screen.findByRole("link", { name: "the booking calendar" }));
  await tap("New tab", "menuitem");
  await screen.findByRole("header", { name: "#418" });
  expect(screen.queryByRole("button", { name: "Canvas" })).toBeNull();
  expect(getBox("Reply in thread") === box).toBe(true);
  await fireEvent.press(await screen.findByRole("link", { name: "the checklist" }));
  await tap("More");
  await tap("Open in pane", "menuitem");
  await screen.findByLabelText("First pane width");
  expect(getBox("Reply in thread") === box).toBe(true);
  expect(box.props.value).toBe("Keep this");
  for (const name of ["Canvas width", "First pane width"]) {
    await fireEvent(screen.getByRole("adjustable", { name }), "accessibilityAction", { nativeEvent: { actionName: "increment" } });
  }
  const split = session.canvas.get();
  expect(split.width).toBeGreaterThan(0.65);
  expect(split.tabs[0].ratio).toBeGreaterThan(0.5);
  await resize(390);
  expect(screen.queryByRole("header", { name: "#418" })).toBeNull();
  await tap("#418", "tab");
  expect(await screen.findByRole("header", { name: "#418" })).toBeTruthy();
  expect(screen.queryByText("The calendar fix is live", { exact: false })).toBeNull();
  await resize(1200);
  expect(screen.getByLabelText("First pane width")).toBeTruthy();
  expect(getBox("Reply in thread") === box).toBe(true);
  await fireEvent.press(screen.getByTestId("canvas-back"));
  expect(getBox("Reply in thread") === box).toBe(true);
  expect(screen.getAllByTestId("messages")).toHaveLength(2);
});

test("opening from a card while writing in the parent keeps the parent editor, even after blur", async () => {
  await resize(820);
  server.says("bot:harbor", 2, "See the work.", { refs: [{ kind: "task", id: "418" }] as never });
  await renderRouter("./src/app", { initialUrl: "/chat/21?parent=2" });
  const box = await findBox("Message harbor");
  await fireEvent(box, "focus");
  await hold(await screen.findByRole("button", { name: /Speed up the booking calendar/ }));
  await tap("Open in pane", "menuitem");
  await fireEvent(box, "blur");
  expect(getBox("Message harbor") === box).toBe(true);
  expect(screen.getAllByTestId("messages")).toHaveLength(1);
  expect(await screen.findByRole("header", { name: "#418" })).toBeTruthy();
});

test("a search result sheet returns through Search to the same home, with the saved widget filters", async () => {
  await resize(390);
  await renderRouter("./src/app");
  const home = await screen.findByTestId("home");
  await fireEvent.press(screen.getByRole("search", { name: "Search" }));
  await fireEvent.changeText(await screen.findByTestId("search-input"), "board");
  await fireEvent.press(await screen.findByTestId("result-open-tasks-view"));
  await tap("More");
  await tap("New tab", "menuitem");
  await screen.findByTestId("canvas-back");
  await fireEvent.press(await screen.findByRole("button", { name: /^Owner: / }));
  await tap("harbor", "menuitem");
  await fireEvent.press(screen.getByTestId("canvas-back"));
  expect(screen.getByTestId("home") === home).toBe(true);
  await tap("Canvas");
  expect(await screen.findByRole("button", { name: "Owner: harbor" })).toBeTruthy();
});

test("relaunch resolves saved links against this server and skips obsolete presets", async () => {
  const names = ["tasks", "fleet", "runs", "services", "goals", "attention", "cost", "pulse", "constructor"];
  const tabs = names.map((id) => ({ panes: [{ id, target: "axe." + id, filters: { widget: { q: id }, range: "24h" } }], focus: 0, ratio: 0.6 }));
  kept.set("axe.canvas", JSON.stringify({ tabs, active: 6, server: server.origin, width: 0.67 }));
  await resize(390);
  await renderRouter("./src/app");
  await tap("Canvas");
  expect((await screen.findByRole("tab", { name: "24h" })).props.accessibilityState.selected).toBe(true);
  expect(session.canvas.get()).toEqual({ tabs: tabs.slice(0, -1), active: 6, width: 0.67 });
  await tap("Tasks", "tab");
  expect(await screen.findByDisplayValue("tasks")).toBeTruthy();
});

test("a typed run and a file use the same viewers as a sheet, and hidden tabs stop reading", async () => {
  await resize(390);
  await renderRouter("./src/app");
  await tap("Canvas");
  const pick = async (target: string) => {
    await fireEvent.changeText(await screen.findByLabelText("Search Canvas"), target);
    await fireEvent(screen.getByLabelText("Search Canvas"), "submitEditing");
  };
  await pick("run:task/77");
  expect(await screen.findByText("I time the calendar on a copy.")).toBeTruthy();
  await tap("New tab");
  await pick(`/b/${SHA.note}/notes.txt`);
  expect(await screen.findByText("Ring the school first.")).toBeTruthy();
  const from = server.requests.length;
  await act(async () => server.touch("*"));
  await act(async () => jest.advanceTimersByTime(30_000));
  expect(server.requests.slice(from).filter((r) => r.url.includes("/runs/77"))).toEqual([]);
  await tap("Run #77", "tab");
  expect(screen.queryByTestId("text")).toBeNull();
  expect(await screen.findByText("I time the calendar on a copy.")).toBeTruthy();
});

test("six references wrap behind a toggle and still offer pane actions", async () => {
  server.says("bot:harbor", 2, "See the work.", { refs: [418, 419, 420, 421, 422, 423].map((id) => ({ kind: "task", id: String(id) })) as never });
  await renderRouter("./src/app", { initialUrl: "/chat/2" });
  await tap("+2 more");
  await tap("Show less");
  await hold(await screen.findByRole("button", { name: /Speed up the booking calendar/ }));
  await tap("Open in pane", "menuitem");
  expect(await screen.findByRole("header", { name: "#418" })).toBeTruthy();
});
