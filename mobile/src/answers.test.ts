import { Answers, forgetAnswers } from "./answers";

test("a corrected link remembers its answer and shared identity only for this connection", async () => {
  const first = new Answers("https://one.test", "owner");
  await first.load();
  first.record("b1", { version: "one", text: "Yes" });
  first.rememberShared("b1", "1:message:3");
  const next = new Answers("https://one.test", "owner");
  await next.load();
  expect(next.answers().b1.text).toBe("Yes");
  expect(next.shared.b1).toBe("1:message:3");
  const other = new Answers("https://two.test", "owner");
  await other.load();
  expect(other.answers()).toEqual({});
  await forgetAnswers();
  first.record("b1", { version: "one", text: "Too late" });
  const fresh = new Answers("https://one.test", "owner");
  await fresh.load();
  expect(fresh.answers()).toEqual({});
});
