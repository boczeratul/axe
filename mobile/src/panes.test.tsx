import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import Storage from "expo-sqlite/kv-store";
import { Dimensions } from "react-native";
import { session } from "./session";
import { findBox, getBox } from "./test/box";
import { NOW, Server } from "./test/server";

const original = Dimensions.get("window");
const resize = (width: number) => act(() => Dimensions.set({ window: { ...original, width } }));

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  const server = new Server().install();
  (Storage as unknown as { saved: Map<string, string> }).saved.clear();
  (SecureStore as unknown as { kept: Map<string, string> }).kept.set("axe.server", JSON.stringify({ url: server.origin, key: server.key }));
});
afterEach(async () => {
  await act(() => session.disconnect());
  await resize(original.width);
  jest.useRealTimers();
});

test("a thread link becomes three panes and folds back without losing either draft", async () => {
  await resize(1200);
  await renderRouter("./src/app", { initialUrl: "/chat/21?parent=2" });
  await findBox("Reply in thread", { timeout: 4000 });
  expect(screen.queryByTestId("chat-c2")).toBeTruthy();
  await fireEvent.changeText(await findBox("Message harbor"), "For the chat");
  await fireEvent.changeText(getBox("Reply in thread"), "For the thread");
  await resize(800);
  expect(screen.queryByTestId("chat-c2")).toBeNull();
  expect(screen.getAllByTestId("messages")).toHaveLength(2);
  await resize(390);
  expect(screen.getAllByTestId("messages")).toHaveLength(1);
  expect(getBox("Reply in thread").props.value).toBe("For the thread");
  await resize(1200);
  await waitFor(() => expect(getBox("Message harbor").props.value).toBe("For the chat"));
  expect(getBox("Reply in thread").props.value).toBe("For the thread");
});

test("the list changes chats in place and both adjustable widths survive navigation", async () => {
  await resize(1200);
  await renderRouter("./src/app");
  await fireEvent.press(await screen.findByTestId("chat-c1"));
  await findBox("Message ledger");
  const width = (name: string) => screen.getByRole("adjustable", { name });
  const adjust = (name: string, actionName: string) => fireEvent(width(name), "accessibilityAction", { nativeEvent: { actionName } });
  await adjust("Bots list width", "increment");
  expect(width("Bots list width").props.accessibilityValue.text).toBe("372 points");
  await fireEvent.press(screen.getByTestId("chat-c2"));
  await findBox("Message harbor");
  await fireEvent.press(await screen.findByText("1 reply"));
  await findBox("Reply in thread");
  expect(width("Bots list width").props.accessibilityValue.text).toBe("372 points");
  await adjust("Thread width", "decrement");
  expect(width("Thread width").props.accessibilityValue.text).toBe("382 points");
  await fireEvent.press(screen.getByTestId("back"));
  await waitFor(() => expect(screen.queryByLabelText("Thread width")).toBeNull());
  await fireEvent.press(await screen.findByText("1 reply"));
  await findBox("Reply in thread");
  expect(width("Thread width").props.accessibilityValue.text).toBe("382 points");
  await adjust("Thread width", "reset");
  expect(width("Thread width").props.accessibilityValue.text).toBe("414 points");
  await fireEvent.press(screen.getByTestId("back"));
  await fireEvent.press(await screen.findByTestId("back"));
  await waitFor(() => expect(screen.queryByTestId("messages")).toBeNull());
});

test("folding while writing in the parent leaves that editor in sight", async () => {
  await resize(820);
  await renderRouter("./src/app", { initialUrl: "/chat/21" });
  const input = await findBox("Message harbor", { timeout: 4000 });
  await fireEvent(input, "focus");
  await resize(390);
  expect(screen.queryByText("Is it safe?")).toBeNull();
  expect(screen.getByTestId("thread-button")).toBeTruthy();
  await fireEvent(input, "blur");
  expect(await screen.findByText("Is it safe?")).toBeTruthy();
  expect(screen.queryByTestId("thread-button")).toBeNull();
});
