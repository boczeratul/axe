import { expect, it } from "vitest";
import { textFormat } from "./fileType";

it("recognizes Markdown names and parameterized media types", () => {
  expect(textFormat("行程.MD", "application/octet-stream")).toBe("markdown");
  expect(textFormat("行程.markdown", "text/plain")).toBe("markdown");
  expect(textFormat("notes", "text/markdown; charset=utf-8")).toBe("markdown");
});

it("keeps text and source literal when uploads omit a useful type", () => {
  for (const ext of ["txt", "log", "json", "csv", "tsx", "py", "swift", "cpp", "go", "rs", "sh"])
    expect(textFormat("範例." + ext, "application/octet-stream")).toBe("plain");
  expect(textFormat("report", "application/problem+json")).toBe("plain");
  expect(textFormat("log", "text/plain; charset=utf-8")).toBe("plain");
  expect(textFormat("report.md.zip", "application/zip")).toBeUndefined();
});
