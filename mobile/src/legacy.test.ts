import { importConnection } from "./legacy";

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
