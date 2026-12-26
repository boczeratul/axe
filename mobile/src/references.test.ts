import { expect, it, vi } from "vitest";
import { dockRefs, referenceViews, stateText } from "./references";
import { route } from "./canvas/links";
vi.mock("./native", () => ({ native: {} }));

it("docks only references outside rendered prose, keeping code and link labels literal", () => {
  const refs = ["task:4", "doc:map", "task:7", "bot:cedar"];
  expect(dockRefs("TASK:#004, doc:map#ridge. `task:7` [bot:cedar](/tasks/7)", refs)).toEqual(refs.slice(2));
  expect(dockRefs("```\ntask:4\n``` https://example.com/task:4", refs)).toEqual(refs);
});
it("distinguishes unresolved, failed, unavailable and resolved references", () => {
  const views = referenceViews({
    "task:1": undefined,
    "task:2": null,
    "chat:3": { ref: "chat:3", found: false },
    "task:4": { ref: "task:4", found: true, title: "Walk", state: "in_progress", owner: "bot:cedar" },
  });
  expect(views.get("task:1")?.status).toBe("loading");
  expect(views.get("task:2")?.status).toBe("found");
  expect(views.get("chat:3")).toMatchObject({ status: "missing", note: "No access" });
  expect(stateText(views.get("task:4")!)).toBe("in progress");
  expect(views.get("task:4")?.meta).toEqual(["task:4", "bot:cedar"]);
});
it("opens portal task links in the same viewer as typed references", () => {
  const server = "https://example.test";
  for (const link of ["/tasks/4", server + "/tasks/4?tab=runs", "task:#4"])
    expect(route(link, server)).toEqual({ kind: "task", id: 4 });
  expect(route("https://other.test/tasks/4", server).kind).toBe("web");
});
