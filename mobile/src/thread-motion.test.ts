import { renderHook } from "@testing-library/react-native";
import { I18nManager } from "react-native";
import { beside } from "./canvas/layout";
import { columns, DEFAULT } from "./columns";
import { chatFrame, usePaneLayer } from "./thread-motion";

test.each([820, 1200])("the chat meets the sliding column throughout opening and closing at %i", (width) => {
  const single = columns(0, width, false, DEFAULT);
  const pair = columns(0, width, true, DEFAULT);
  const side = pair.replies!;
  for (const progress of [0, 0.5, 1, 0.5, 0]) {
    const chat = chatFrame(single.chat, pair.chat, progress);
    expect(chat.start + chat.width).toBe(side.left + side.width * (1 - progress));
  }
});

test("a saved bots width that no longer fits gives the space back continuously", () => {
  const saved = { ...DEFAULT, list: 510 };
  const single = columns(0, 1000, false, saved);
  const pair = columns(0, 1000, true, saved);
  expect(chatFrame(single.chat, pair.chat, 0.5)).toEqual({ start: 435, width: 405 });
});

test.each([false, true])("the closed layer starts offscreen, RTL %s, and a fade never translates", async (rtl) => {
  const previous = I18nManager.isRTL;
  I18nManager.isRTL = rtl;
  try {
    const { result, rerender } = await renderHook((fade: boolean) => usePaneLayer(undefined, "wide", fade, 410), { initialProps: false });
    expect(result.current.style).toMatchObject({ transform: [{ translateX: rtl ? -410 : 410 }] });
    await rerender(true);
    expect(result.current.style).toMatchObject({ opacity: 0, transform: [{ translateX: 0 }] });
  } finally {
    I18nManager.isRTL = previous;
  }
});

test.each([866, 1032, 1376])("Canvas meets both ends of the chat at %i in both directions", (width) => {
  const from = columns(0, width, false, DEFAULT).chat;
  const { canvas, writing } = beside(0, width);
  for (const progress of [0, 0.25, 0.5, 1, 0.5, 0.25, 0]) {
    const frame = chatFrame(from, writing!, progress);
    expect(frame.start).toBe(from.left * (1 - progress));
    expect(frame.start + frame.width).toBe(width - canvas.width * progress);
  }
});
