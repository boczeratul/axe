import { importConnection, importDrafts } from "./legacy";

test("migrates just the address and key, including explicitly saved local HTTP", async () => {
  for (const url of ["https://example.test", "http://127.0.0.1:8800"]) {
    const save = jest.fn();
    const server = await importConnection(async () => ({ url: url + "/", key: "sample", cookie: "unused" }), save);
    expect(server).toEqual({ url, key: "sample" });
    expect(save).toHaveBeenCalledWith(server);
  }
});
test("rejects ambiguous origins, external HTTP and invalid credentials", async () => {
  const save = jest.fn();
  for (const url of ["http://example.test", "example.test", "https://example.test/path", "https://a@b"]) {
    expect(await importConnection(async () => ({ url, key: "sample" }), save)).toBeNull();
  }
  expect(await importConnection(async () => ({ url: "https://example.test", key: "a\nb" }), save)).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

test("imports only safe plain text into empty chat, thread and question boxes", () => {
  const writing = { has: (box: string | number) => box === 9, setDraft: jest.fn(), flush: jest.fn() };
  const plain = { text: "Still writing", attachments: [] };
  importDrafts(JSON.stringify({
    "chat-9": plain, "chat-8": plain, "todo-m42": plain, "reply-8": plain,
    "chat-1": { ...plain, key: "sent" }, "chat-2": { ...plain, quote: {} }, "chat-3": { ...plain, attachments: [{}] },
  }), writing);
  expect(writing.setDraft.mock.calls).toEqual([[8, plain.text], ["todo.m42", plain.text]]);
  expect(writing.flush).toHaveBeenCalled();
});
