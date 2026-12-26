import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { AXE_RUNS_MANIFEST } from "../shared/canvas/presets";
import { WidgetWindows } from "./widget-windows";

const bounds = { x: 80, y: 30, width: 900, height: 680 };
vi.mock("electron", () => ({
  screen: {
    getDisplayMatching: () => ({ id: 1 }),
    getPrimaryDisplay: () => ({ id: 1, workArea: bounds }),
    getAllDisplays: () => [],
  },
  BrowserWindow: class extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { id: 7, setWindowOpenHandler: vi.fn(), send: vi.fn() });
    full = false;
    getNormalBounds = () => bounds;
    isFullScreen = () => this.full;
    setFullScreen = (full: boolean) => { this.full = full; };
    isDestroyed = () => false;
    loadFile = async () => { this.emit("ready-to-show"); };
    show = vi.fn();
    destroy = () => this.emit("closed");
    close = () => { this.emit("close"); this.destroy(); };
  },
}));

it("preserves native full screen across profile switch and relaunch, forgets a user close", () => {
  const userData = mkdtempSync(join(tmpdir(), "widget-windows-"));
  let profile = "a";
  const launch = () => new WidgetWindows({
    userData, profile: () => profile, app: { rendererFile: "index.html" },
    hub: { attachWindow: () => () => {} } as never, views: {} as never, dispatch: vi.fn(),
  });
  const pane = { paneId: "pane_1", widgetId: "axe.runs", version: "1.0.0", configRev: 1, bindings: {}, config: {} };
  const widget = { pane, manifest: AXE_RUNS_MANIFEST, theme: "dark" as const };
  const first = launch();
  first.sync(profile, pane.paneId, widget, true);
  first.entries.get(7)!.win.setFullScreen(true);
  profile = "b";
  first.switchProfile(profile);
  expect(first.entries.size).toBe(0);
  first.sync("a", pane.paneId, widget, true);
  expect(first.entries.size).toBe(0);
  expect(first.ids(profile)).toEqual([]);

  profile = "a";
  const second = launch();
  second.sync(profile, pane.paneId, widget, false);
  expect(second.entries.get(7)!.win.isFullScreen()).toBe(true);
  second.switchProfile(null);
  expect(second.entries.size).toBe(0);
  second.sync(profile, pane.paneId, widget, false);
  second.entries.get(7)!.win.close();
  expect(second.ids(profile)).toEqual([]);
  second.switchProfile(null);
});
