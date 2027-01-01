import { withTiming } from "react-native-reanimated";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { Linking, Share } from "react-native";
import { nativeWeb } from "../modules/axe-web";
import { follow } from "./links";
import { session } from "./session";
import { NOW, Server, SHA } from "./test/server";

jest.mock("../modules/axe-web", () => {
  const { useImperativeHandle } = require("react");
  const { View } = require("react-native");
  const command = jest.fn(async () => {});
  return {
    command,
    nativeWeb: {
      activate: jest.fn(async () => "profile"),
      disconnect: jest.fn(async () => {}),
      tunnel: jest.fn(async () => "https://t-demo.example/__axe_tunnel_auth?code=sample"),
    },
    BrowserView: ({ ref, ...props }: { ref: never }) => {
      useImperativeHandle(ref, () => ({ command }));
      return <View {...props} />;
    },
  };
});

const { command } = jest.requireMock("../modules/axe-web");
const { kept } = SecureStore as unknown as { kept: Map<string, string> };
let server: Server;
let hour = 0;
beforeEach(() => {
  jest.useFakeTimers({ now: NOW + ++hour * 3_600_000, advanceTimers: true });
  jest.clearAllMocks();
  kept.clear();
  server = new Server().install();
  kept.set("axe.server", JSON.stringify({ url: server.origin, key: server.key }));
});
afterEach(async () => {
  await act(() => session.disconnect());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const page = () => screen.findByTestId("web-page");
const later = () => act(async () => jest.advanceTimersByTime(600));
const tap = async (name: string | RegExp) => {
  await later();
  await fireEvent.press(await screen.findByRole("button", { name }));
};
const status = async (nativeEvent: object) => fireEvent(await page(), "change", { nativeEvent });

test("Server opens the portal with a handle, signs out independently and routes blobs back into the sheet", async () => {
  await renderRouter("./src/app", { initialUrl: "/server" });
  await tap("Control Plane");
  expect((await page()).props.source).toEqual({ url: server.origin + "/", profile: "profile" });
  await tap("More");
  await fireEvent.press(screen.getByText("Sign out"));
  expect(command).toHaveBeenCalledWith("signOut");
  await status({ signIn: true });
  await status({ url: server.origin + "/" });
  expect(session.getState().server?.url).toBe(server.origin);
  await tap("Sign in");
  expect(command).toHaveBeenCalledWith("signIn");
  await later();
  await fireEvent(await page(), "link", { nativeEvent: { url: server.origin + "/api/blobs/" + SHA.note } });
  expect(await screen.findByText("Ring the school first.")).toBeTruthy();
  await tap("Back");
  expect((await page()).props.source.profile).toBe("profile");
  await act(() => session.disconnect());
  expect(nativeWeb!.disconnect).toHaveBeenCalledTimes(1);
});

test("Search opens the Control Plane and a browser with no profile, with history and actions on the current address", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "dismissedAction", activityType: undefined });
  const safari = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await renderRouter("./src/app", { initialUrl: "/" });
  await fireEvent.press(await screen.findByRole("search", { name: "Search" }));
  const input = () => screen.getByTestId("search-input");
  await fireEvent.changeText(await screen.findByTestId("search-input"), "control");
  await tap(/Control Plane/);
  expect((await page()).props.source.profile).toBe("profile");
  await tap("Close");
  await fireEvent.changeText(input(), "example.org");
  await tap(/example.org/);
  expect((await page()).props.source).toEqual({ url: "https://example.org/" });
  const url = "https://example.org/next";
  await status({ url, back: true, forward: true });
  for (const label of ["Go back", "Go forward", "Reload"]) await tap(label);
  expect(command.mock.calls).toEqual([["back"], ["forward"], ["reload"]]);
  await tap("More");
  expect(screen.queryByText("Sign out")).toBeNull();
  await fireEvent.press(screen.getByText("Share"));
  expect(share).toHaveBeenCalledWith({ url });
  await tap("More");
  await fireEvent.press(screen.getByText("Open in Safari"));
  expect(safari).toHaveBeenCalledWith(url);
  await status({ error: true });
  await status({ url });
  await tap("Retry");
  expect(command).toHaveBeenLastCalledWith("retry");
  await later();
  await act(() => follow("/form/#sealed"));
  expect(safari).toHaveBeenCalledWith(server.origin + "/form/#sealed");
});

test("a tunnel keeps its handoff out of page actions", async () => {
  await renderRouter("./src/app", { initialUrl: "/server" });
  await waitFor(() => expect(session.getState().server?.url).toBe(server.origin));
  await later();
  await act(() => follow("tunnel:demo"));
  expect((await page()).props.source).toEqual({ url: "https://t-demo.example/__axe_tunnel_auth?code=sample" });
  expect(nativeWeb!.tunnel).toHaveBeenCalledWith("profile", "demo", "/");
  await tap("More");
  expect(screen.queryByText("Share")).toBeNull();
  expect(screen.queryByText("Open in Safari")).toBeNull();
  expect(screen.queryByText(/__axe_tunnel_auth/)).toBeNull();
  await fireEvent.press(screen.getByText("New tab"));
  expect(JSON.stringify(session.canvas.get())).not.toContain("__axe_tunnel_auth");
  expect(await screen.findByLabelText("Tunnel · demo")).toBeTruthy();
  await status({ url: "https://t-demo.example/__axe_tunnel_auth?code=sample" });
  await tap("More");
  expect(screen.queryByText("Share")).toBeNull();
  expect(screen.queryByText("Open in Safari")).toBeNull();
  expect(screen.queryByText(/__axe_tunnel_auth/)).toBeNull();
  await fireEvent.press(screen.getByLabelText("Close menu"));
  await status({ url: "https://t-demo.example/charts" });
  await tap("More");
  expect(screen.getByText("Share")).toBeTruthy();
});

test.each(["fails", "hangs"])("disconnect clears local state when portal revocation %s", async (how) => {
  await session.open();
  await session.portal;
  session.canvas.show("home", "/", true);
  let release = () => {};
  const close = jest.mocked(nativeWeb!.disconnect);
  if (how === "fails") close.mockRejectedValueOnce(new Error("Keychain unavailable"));
  else close.mockReturnValueOnce(new Promise<void>((done) => { release = done; }));
  try {
    await session.disconnect();
    expect(close).toHaveBeenCalledTimes(1);
    expect(session.getState().server).toBeNull();
    expect(session.canvas.get().tabs).toEqual([]);
    expect(kept.has("axe.server")).toBe(false);
    expect(kept.has("axe.canvas")).toBe(false);
  } finally { release(); }
});

test("a portal pin is local and the original page survives a Canvas restart", async () => {
  await renderRouter("./src/app", { initialUrl: "/" });
  await tap("Canvas");
  await tap("Control Plane");
  expect((await page()).props.source.profile).toBe("profile");
  await tap("More");
  await fireEvent.press(screen.getByText("Pin to home"));
  await waitFor(() => expect(kept.get("axe.canvas")).toContain("shortcuts"));
  await act(() => session.canvas.load(server.origin));
  expect(session.canvas.get().shortcuts).toEqual(["/"]);
  expect(session.canvas.get().tabs[0].panes[0].target).toBe("/");
  await tap("Control Plane");
  expect((await page()).props.source.profile).toBe("profile");
});

test("reopening a closed tunnel uses its name and requests a fresh handoff on retry", async () => {
  await renderRouter("./src/app", { initialUrl: "/" });
  await tap("Canvas");
  await tap("Control Plane");
  await page();
  await act(() => session.canvas.show(session.canvas.showing().route, "tunnel:demo", true));
  await waitFor(() => expect(kept.get("axe.canvas")).toContain("tunnel:demo"));
  expect(kept.get("axe.canvas")).not.toContain("__axe_tunnel_auth");
  await act(() => session.canvas.load(server.origin));
  const tunnel = jest.mocked(nativeWeb!.tunnel);
  tunnel.mockClear().mockRejectedValueOnce(new Error("closed"));
  await tap("Canvas");
  expect(await screen.findByText("This tunnel is closed, expired or unavailable.")).toBeTruthy();
  expect(screen.getByLabelText("Tunnel · demo")).toBeTruthy();
  await tap("Retry");
  expect((await page()).props.source.url).toContain("__axe_tunnel_auth");
  expect(tunnel).toHaveBeenCalledTimes(2);
  expect(kept.get("axe.canvas")).not.toContain("__axe_tunnel_auth");
});

test("a first-page browser back swipe hides Canvas and keeps the tab", async () => {
  await renderRouter("./src/app", { initialUrl: "/" });
  await tap("Canvas");
  await tap("Control Plane");
  const browser = await page();
  expect(browser.props.inCanvas).toBe(true);
  await fireEvent(browser, "leaveCanvas");
  expect(screen.queryByTestId("canvas-back")).toBeNull();
  await tap("Canvas");
  expect((await page()).props.source.profile).toBe("profile");
});

test("Canvas tab changes do not replay the slide and a leaving web page retains its source", async () => {
  await renderRouter("./src/app");
  await tap("Canvas");
  const timing = jest.mocked(withTiming);
  const normal = timing.getMockImplementation()!;
  timing.mockClear();
  try {
    await tap("Control Plane");
    await page();
    await tap("New tab");
    await tap("Cost & Usage");
    await fireEvent.press(await screen.findByRole("tab", { name: "Control Plane" }));
    const browser = await page();
    const source = browser.props.source;
    expect(timing).not.toHaveBeenCalled();
    timing.mockImplementation(() => 0.5 as never);
    await act(() => browser.props.onLeaveCanvas());
    expect(screen.queryByTestId("web-page")).toBeNull();
    expect(screen.getByTestId("web-page", { includeHiddenElements: true }) === browser).toBe(true);
    expect(browser.props.source === source).toBe(true);
  } finally {
    timing.mockImplementation(normal);
  }
});
