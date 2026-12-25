import { describe, it, expect, vi } from "vitest";
import { VoiceInput, type Device } from "./voice";
import type { Draft } from "./model";

function setup() {
  const device = {
    language: () => "en" as const,
    begin: vi.fn<Device["begin"]>().mockResolvedValue(undefined),
    cancel: vi.fn<Device["cancel"]>().mockResolvedValue(undefined),
    stop: vi.fn<Device["stop"]>().mockResolvedValue(undefined),
    transcribe: vi.fn<Device["transcribe"]>().mockResolvedValue(undefined),
  };
  const values: Record<string, Draft> = {
    "chat-1": { text: "Main", attachments: [] },
    "chat-2": { text: "Thread\n", attachments: [], key: "retry", error: "failed" },
    "reply-3": { text: "", attachments: [] },
  };
  const drafts = {
    get: (key: string) => values[key],
    set: vi.fn((key: string, d: Draft) => {
      values[key] = d;
    }),
  };
  const voice = new VoiceInput(device);
  function start(key = "chat-1", action: Parameters<VoiceInput["begin"]>[2] = "record") {
    voice.begin(key, drafts, action);
    return device.begin.mock.lastCall![0];
  }
  return { voice, device, values, drafts, start };
}
describe("voice input", () => {
  it.each(["starting", "options", "download", "recording", "stopping", "transcribing"])(
    "ignores late events after cancelling %s",
    (phase) => {
      const { voice, device, drafts, start } = setup();
      const id = start("chat-1", phase === "options" || phase === "download" ? phase : "record");
      if (phase === "download") voice.receive({ id, type: "progress", progress: 0.5 });
      if (["recording", "stopping", "transcribing"].includes(phase)) voice.receive({ id, type: "recording" });
      if (["stopping", "transcribing"].includes(phase)) voice.done();
      if (phase === "transcribing") voice.receive({ id, type: "stopped", ms: 1600, peak: 1 });
      voice.cancel();
      expect(device.cancel).toHaveBeenCalledWith(id);
      voice.receive({ id, type: "recording" });
      voice.receive({ id, type: "model", status: "installed" });
      voice.receive({ id, type: "result", text: "late" });
      expect(voice.snapshot("chat-1")).toBeUndefined();
      expect(drafts.set).not.toHaveBeenCalled();
    },
  );
  it.each([
    [999, 1, "Too short"],
    [1000, 0.019, "No sound"],
    [1200, 0.5, "No speech"],
  ] as const)("checks duration %d and level %f", (ms, peak, message) => {
    const { voice, device, drafts, start } = setup();
    const id = start();
    voice.receive({ id, type: "recording" });
    voice.done();
    voice.receive({ id, type: "stopped", ms, peak });
    if (message === "No speech") voice.receive({ id, type: "result", text: "  " });
    expect(device.transcribe).toHaveBeenCalledTimes(message === "No speech" ? 1 : 0);
    expect(voice.snapshot("chat-1")).toMatchObject({ message: expect.stringContaining(message) });
    expect(drafts.set).not.toHaveBeenCalled();
  });
  it.each([
    ["chat-1", "Main hello"],
    ["chat-2", "Thread\nhello"],
    ["reply-3", "hello"],
  ])("appends only to %s", (key, text) => {
    const { voice, values, drafts, start, device } = setup();
    const old = start("chat-1");
    const id = start(key);
    expect(device.cancel).toHaveBeenCalledWith(old);
    voice.receive({ id, type: "recording" });
    voice.receive({ id, type: "meter", ms: 297000, level: 0.8 });
    voice.done();
    expect(device.stop).toHaveBeenCalledTimes(1);
    voice.receive({ id, type: "stopped", ms: 297000, peak: 0.8 });
    voice.receive({ id: old, type: "result", text: "wrong" });
    voice.receive({ id, type: "result", text: " hello " });
    expect(drafts.set).toHaveBeenCalledTimes(1);
    expect(values[key]).toEqual({ text, attachments: [] });
    expect(voice.activeKey()).toBeUndefined();
  });
  it("discards interrupted recording and keeps the draft", () => {
    const { voice, start, device, values } = setup();
    const id = start();
    voice.receive({ id, type: "recording" });
    voice.receive({ id, type: "interrupted" });
    voice.done();
    expect(device.cancel).toHaveBeenCalledWith(id);
    expect(device.transcribe).not.toHaveBeenCalled();
    expect(values["chat-1"].text).toBe("Main");
  });
  it("waits for explicit consent and does not record after installation", () => {
    const { voice, start, device } = setup();
    const id = start();
    voice.receive({ id, type: "model", status: "available" });
    expect(device.begin).toHaveBeenCalledTimes(1);
    const next = start("chat-1", "download");
    voice.receive({ id: next, type: "progress", progress: 0.6 });
    expect(voice.snapshot("chat-1")).toMatchObject({ phase: "options", progress: 0.6 });
    voice.receive({ id: next, type: "model", status: "installed", removable: true });
    expect(voice.snapshot("chat-1")).toMatchObject({ phase: "options", status: "installed" });
    expect(device.begin).toHaveBeenCalledTimes(2);
    voice.cancel();
  });
});
