import { generateKeyPairSync, sign } from "node:crypto";
import type { ChatMessage } from "@axe-os/api-types";
import { Message } from "./ui/message";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { File } from "expo-file-system";
import { Contents } from "./app/sealed-form";
import { Answer } from "./forms";
import type { Session } from "./session";

afterEach(() => {
  jest.restoreAllMocks();
});

test("literal fields, validation, file lifetime, accidental dismissal and privacy on background", async () => {
  let change!: (value: AppStateStatus) => void;
  jest.spyOn(AppState, "addEventListener").mockImplementation(((_, cb) => {
    change = cb as typeof change;
    return { remove() {} };
  }) as typeof AppState.addEventListener);
  const answer = new Answer(
    {} as Session,
    {
      fingerprint: "SHA256:demo",
      expires: Date.now() + 60000,
      rawKey: new Uint8Array(),
      spec: {
        v: 1,
        form: "1".repeat(32),
        dispatcher: "studio",
        pubkey: "fixture",
        expires: "later",
        fields: [
          { name: "token", type: "secret", required: true, check: { min: 5 } },
          { name: "notes", type: "text" },
          { name: "pin", type: "code", check: { chars: "digits" } },
          { name: "mixed", type: "code" },
          { name: "region", type: "choice", choices: ["West", "East"] },
          { name: "certificate", type: "file", max: 12 },
        ],
      },
    },
    "https://test.example",
    () => {},
  );
  await render(<Contents answer={answer} />);
  await act(async () => change("active"));
  const token = () => screen.getByTestId("form-token");
  expect(token().props).toMatchObject({ secureTextEntry: true, autoCorrect: false, autoCapitalize: "none", spellCheck: false, accessibilityValue: { text: "Hidden" } });
  expect(screen.getByTestId("form-notes").props.multiline).toBe(true);
  expect(screen.getByTestId("form-pin").props).toMatchObject({ keyboardType: "number-pad", autoComplete: "one-time-code" });
  expect(screen.getByTestId("form-mixed").props.keyboardType).toBe("default");
  await fireEvent.changeText(token(), "t");
  expect(screen.getByRole("alert").props.children).toContain("too short");
  expect(screen.getByTestId("seal-send")).toBeDisabled();
  await fireEvent.changeText(token(), "temporary");
  await fireEvent.press(screen.getByText("West"));
  expect(answer.values.region).toBe("West");
  expect(screen.getByTestId("seal-send")).toBeEnabled();
  const remove = jest.fn();
  const file = { name: "test.bin", size: 3, arrayBuffer: async () => new Uint8Array([0, 1, 2]).buffer, delete: remove };
  jest.mocked(File.pickFileAsync).mockResolvedValue({ canceled: false, result: file } as never);
  await fireEvent.press(screen.getByText("Choose file"));
  expect(remove).toHaveBeenCalled();
  await fireEvent.press(screen.getByText("Replace file"));
  expect(remove).toHaveBeenCalledTimes(2);
  await fireEvent.press(screen.getByText("Remove file"));
  expect(answer.values.certificate).toBe("");
  await fireEvent.press(screen.getByText("Show"));
  expect(token().props.secureTextEntry).toBe(false);
  await act(async () => change("inactive"));
  expect(screen.queryByTestId("form-token")).toBeNull();
  await act(async () => change("active"));
  expect(token().props).toMatchObject({ secureTextEntry: true, value: "temporary" });
  await act(async () => answer.finish("expired"));
  expect(answer.values).toEqual({});
  expect(screen.getByText("Expired")).toBeTruthy();
});

test("a pasted signed link shows verified details in a read-only chat and refuses a changed message id", async () => {
  const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const spec = {
    v: 1,
    form: "1".repeat(32),
    dispatcher: "studio",
    purpose: "Deploy preview",
    target: { kind: "task", task: 42 },
    expires: new Date(Date.now() + 60000).toISOString(),
    pubkey: pair.publicKey.export({ type: "spki", format: "der" }).subarray(-65).toString("base64url"),
    fields: [{ name: "token", type: "secret" }],
  };
  const bytes = Buffer.from(JSON.stringify(spec));
  const signature = sign("sha256", bytes, { key: pair.privateKey, dsaEncoding: "ieee-p1363" });
  const link = "https://example.org/form/#f=" + bytes.toString("base64url") + "." + signature.toString("base64url");
  const m = { id: 1, at: new Date().toISOString(), text: "Please check " + link, sender: "bot:ada", flags: {} } as ChatMessage;
  const props = { me: "owner", onReact: jest.fn(), onHold: jest.fn() };
  await render(<Message {...props} m={m} locked />);
  expect(await screen.findByText("Deploy preview")).toBeTruthy();
  expect(screen.getByText(/For task 42/)).toBeTruthy();
  expect(screen.getByText(/token · secret/)).toBeTruthy();
  expect(screen.queryByText("Fill form")).toBeNull();
  await screen.rerender(<Message {...props} m={m} locked={false} />);
  expect(await screen.findByText("Fill form")).toBeTruthy();
  const form = { id: "2".repeat(32), link, purpose: "unverified", expires: spec.expires, state: "open" };
  await screen.rerender(<Message {...props} m={{ ...m, flags: { form } }} locked={false} />);
  expect(await screen.findByText(/Cannot verify/)).toBeTruthy();
  expect(screen.queryByText("Fill form")).toBeNull();
});
