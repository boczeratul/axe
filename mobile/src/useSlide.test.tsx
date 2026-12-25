// @vitest-environment jsdom
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { expect, test, vi } from "vitest";
import { useSlide } from "./useSlide";
import { motion } from "./tokens";

// Use the same React instance as the workspace DOM test renderer.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom"))("react");
});

const runs = vi.hoisted(
  () =>
    [] as {
      duration: number;
      toValue: number;
      finish: () => void;
      stop: () => void;
      value: { setValue: ReturnType<typeof vi.fn> };
    }[],
);

vi.mock("react-native", () => ({
  Easing: { bezier: vi.fn() },
  Animated: {
    Value: class {
      setValue = vi.fn();
      interpolate = vi.fn();
    },
    timing(value: (typeof runs)[number]["value"], config: { duration: number; toValue: number }) {
      const stop = vi.fn();
      return {
        stop,
        start(done?: (result: { finished: boolean }) => void) {
          runs.push({ ...config, value, stop, finish: () => done?.({ finished: true }) });
        },
      };
    },
  },
}));

function Pane({ open, bounds, reduce }: { open: boolean; bounds: string; reduce: boolean }) {
  const { content } = useSlide(open ? "Chats" : undefined, bounds, reduce, -310);
  return content ?? "Chat";
}

function fixture() {
  runs.length = 0;
  const node = document.createElement("div");
  const root = createRoot(node);
  function render(open: boolean, bounds = "wide", reduce = false) {
    flushSync(() => root.render(<Pane open={open} bounds={bounds} reduce={reduce} />));
    return node.textContent;
  }
  render(false);
  return { render, node, root };
}

test("rapid reversal leaves the native value intact and ignores late close completions", () => {
  const { render, node, root } = fixture();
  expect(render(true)).toBe("Chats");
  expect(runs.map((r) => r.duration)).toEqual([motion.scrim, motion.rail]);
  const value = runs[1].value;
  value.setValue.mockClear();
  expect(render(false)).toBe("Chats");
  expect(render(true)).toBe("Chats");
  expect(runs[5].value).toBe(value);
  expect(value.setValue).not.toHaveBeenCalled();
  flushSync(runs[3].finish);
  expect(node.textContent).toBe("Chats");
  render(false);
  flushSync(runs[7].finish);
  expect(node.textContent).toBe("Chat");
  root.unmount();
});

test("Reduce Motion applies both endpoints without starting a transition", () => {
  const { render, root } = fixture();
  expect(render(true, "wide", true)).toBe("Chats");
  expect(render(false, "wide", true)).toBe("Chat");
  expect(runs).toHaveLength(0);
  root.unmount();
});

test("folding during entry or exit cancels the slide and resolves the new layout immediately", () => {
  const { render, root } = fixture();
  render(true);
  expect(render(false, "folded")).toBe("Chat");
  expect(runs[1].stop).toHaveBeenCalled();
  expect(render(true, "wide")).toBe("Chats");
  render(false);
  expect(render(false, "folded")).toBe("Chat");
  expect(runs[3].stop).toHaveBeenCalled();
  expect(runs).toHaveLength(4);
  root.unmount();
});
