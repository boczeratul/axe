import { vi, describe, expect, it } from "vitest";
import { decode, grants } from "./widgetBridge";
import type { WidgetManifest } from "../../../desktop/src/shared/canvas/contract";

vi.mock("../native", () => ({ native: {} }));
describe("untrusted widget messages", () => {
  const server = "https://example.org";
  const allowed = grants({
    requestedCapabilities: [
      { view: "services.list", access: "read" },
      { view: "chat.messages", access: "read" },
      { view: "tasks.list", access: "write" },
    ],
  } as unknown as WidgetManifest);
  const read = (value: unknown) => decode(JSON.stringify(value), allowed, server);
  const subscribe = (kind: string) => read({ type: "hub_subscribe", subId: "s_1", spec: { kind } });
  it("intersects the manifest with read-only views", () => {
    expect(subscribe("services.list")?.type).toBe("subscribe");
    for (const kind of ["nodes.list", "tasks.list", "chat.messages"])
      expect(subscribe(kind)?.type).toBe("denied");
  });
  it("rejects writes, invalid envelopes and oversized messages", () => {
    for (const raw of ["{", "null", "[]", JSON.stringify({ type: "ready_port", x: "x".repeat(65536) })])
      expect(decode(raw, allowed, server)).toBeUndefined();
    for (const message of [
      { type: "hub_action" },
      { type: "hub_touch", scope: "tasks" },
      { type: "hub_subscribe", spec: {} },
      { type: "set_state", next: { x: "x".repeat(17000) } },
    ])
      expect(read(message)).toBeUndefined();
  });
  it("opens internal resources only", () => {
    const open = (kind: string, resource: unknown) =>
      read({ type: "open_resource", ref: { kind, resource } });
    expect(open("task", { taskId: 7 })).toEqual({ type: "open", href: "task:7" });
    expect(open("task", { taskId: -1 })).toBeUndefined();
    expect(open("doc", { path: "../escape" })).toBeUndefined();
    expect(open("browser", { url: "https://example.net" })).toBeUndefined();
  });
});
