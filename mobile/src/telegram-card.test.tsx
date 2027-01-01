import { fireEvent, render, screen } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { TelegramCard } from "./ui/markdown";

test("a Telegram answer hides spoilers and copies the exact code", async () => {
  await render(<TelegramCard text={"<tg-spoiler>next week</tg-spoiler><pre>  x &lt; 4</pre>"} />);
  expect(screen.queryByText("next week")).toBeNull();
  await fireEvent.press(screen.getByLabelText("Reveal spoiler"));
  expect(screen.getByText("next week")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Copy code"));
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith("  x < 4");
});
