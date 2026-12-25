import { expect, it, vi } from "vitest";
import { route } from "./links";
import { empty, place, edit, closePane, restore, geometry, type Pane } from "./state";
vi.mock("../native", () => ({ native: {} }));
const server = "https://portal.example:8443";
const hash = "a".repeat(64);
it.each([
  ["task:#9", "task"],
  ["doc:plan.md", "doc"],
  ["blob:" + hash, "blob"],
  ["chat:2", "chat"],
  ["bot:cedar", "bot"],
  ["widget:map", "widget"],
  ["tunnel:demo", "tunnel"],
  ["goal:trail", "portal"],
  ["routine:3", "portal"],
  ["service:map", "portal"],
  ["page:nodes", "portal"],
  ["page:runtimes", "portal"],
  ["/settings", "portal"],
  ["/tunnel/auth?tunnel=demo", "tunnel"],
  ["/b/" + hash + "/a.png", "blob"],
  ["/api/blobs/" + hash, "blob"],
  ["https://b.portal.example:8443/b/" + hash, "blob"],
  ["/chats/1?thread=3", "chat"],
  ["axe://thread/2", "chat"],
  ["/bots/cedar", "bot"],
  ["/tasks/2", "task"],
  ["/d/plan", "doc"],
  ["#a", "anchor"],
  ["/form/#sealed", "external"],
  ["mailto:mail@example.com", "external"],
  ["sms:1", "external"],
  ["tel:1", "external"],
  ["https://example.com", "web"],
  ["http://example.com", "web"],
  ...[
    "javascript:alert(1)",
    "data:text/html,hi",
    "file:///private",
    "blob:https://x",
    "task:0",
    "task:x",
    "chat:0",
    "tunnel:../x",
    "https://user@portal.example",
    "//evil.example",
    "/api/session",
    "/d/%zz",
    "page:unknown",
  ].map((s) => [s, "denied"]),
])("routes %s to %s", (href, kind) => expect(route(href, server).kind).toBe(kind));
it("requires the exact origin before selecting native resources or the signed-in view", () => {
  for (const host of [
    "http://portal.example:8443",
    "https://portal.example",
    "https://sub.portal.example:8443",
    "https://portal.example.evil.test:8443",
    "https://portal.example:8444",
  ]) {
    for (const path of ["/tasks/9", "/d/plan", "/chats/2", "/settings", "/b/" + hash])
      expect(route(host + path, server).kind).toBe("web");
  }
  expect(route("/d/a%20b?version=old#notes", server)).toEqual({
    kind: "doc",
    path: "a b",
    version: "old",
    anchor: "notes",
  });
  expect(route("/settings?server=https://other.example", server)).toEqual({
    kind: "portal",
    url: server + "/settings",
  });
});
it("restores a resizable pair and hidden selection without changing the tree on fold", () => {
  const pane = (id: string): Pane => ({
    id,
    resource: { kind: "task", id: +id },
    view: { section: "Runs", run: 7 },
  });
  const pair = edit(place(place(empty, pane("1")), pane("2")), { focus: 0, ratio: 0.6 });
  expect(geometry(pair.tabs[0], 466)).toBeNull();
  expect(geometry(pair.tabs[0], 820)?.panes.get("left")?.w).toBeCloseTo((820 - 44) * 0.6, 0);
  const state = place(pair, pane("3"), true);
  const raw = JSON.stringify({ ...state, server });
  expect(restore(raw, "https://other.example")).toEqual(empty);
  expect(restore("{}", server)).toEqual(empty);
  expect(closePane(restore(raw, server), 0)).toEqual(pair);
  expect(place(pair, pane("4")).tabs[0].panes.map((p) => p.id)).toEqual(["4", "2"]);
  expect(closePane(pair, 0).tabs[0].panes).toEqual([pane("2")]);
});
