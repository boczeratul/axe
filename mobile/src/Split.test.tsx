// @vitest-environment jsdom
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { expect, test, vi } from "vitest";
import { Split, SplitPane } from "./Split";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom"))("react");
});

type Event = { x: number; moving?: boolean; cancelled?: boolean };
let send: (event: Event) => void;
vi.mock("expo", () => ({
  requireNativeView: () => (props: { onResize: (event: { nativeEvent: Event }) => void }) => {
    send = (nativeEvent) => props.onResize({ nativeEvent });
    return null;
  },
}));
vi.mock("./ui", () => ({ useColors: () => ({}) }));
vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  StyleSheet: { flatten: (style: unknown) => style },
  View: ({ children }: { children: React.ReactNode }) => children,
  Animated: {
    View: ({ style, children }: { style: { width: number }[]; children: React.ReactNode }) => (
      <div>
        {(style[1] ?? style[0]).width}
        {children}
      </div>
    ),
  },
}));

test("coalesces movement, leaves content alone and discards pending frames on cancel or release", () => {
  const node = document.createElement("div");
  const root = createRoot(node);
  const commit = vi.fn();
  const Content = vi.fn(() => null);
  const schedule = vi.fn(() => 42);
  const cancel = vi.fn();
  vi.stubGlobal("requestAnimationFrame", schedule);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  try {
    flushSync(() =>
      root.render(
        <Split
          railShift={() => 0}
          commitRail={vi.fn()}
          divider={{ min: 320, max: 480, x: 400, end: 800, space: 800 }}
          commit={commit}
          onRegion={vi.fn()}
        >
          <SplitPane style={{ width: 400 }}>
            <Content />
          </SplitPane>
          <SplitPane sidebar style={{ width: 400 }} />
        </Split>,
      ),
    );
    send({ x: 350, moving: true });
    send({ x: 370, moving: true });
    expect(schedule).toHaveBeenCalledTimes(1);
    flushSync(vi.mocked(requestAnimationFrame).mock.calls[0][0].bind(null, 0));
    expect(node.textContent).toBe("370430");
    expect(Content).toHaveBeenCalledTimes(1);
    send({ x: 360, moving: true });
    flushSync(() => send({ x: 400, cancelled: true }));
    expect(cancel).toHaveBeenCalledWith(42);
    expect(node.textContent).toBe("400400");
    expect(commit).not.toHaveBeenCalled();
    send({ x: 335, moving: true });
    flushSync(() => send({ x: 330 }));
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(commit).toHaveBeenCalledExactlyOnceWith(330);
  } finally {
    root.unmount();
    vi.unstubAllGlobals();
  }
});
