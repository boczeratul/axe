import { describe, expect, it } from "vitest";
import { anchoredOffset, needsToggle, previewCap } from "./collapse";

describe("message previews", () => {
  it("adapts to the pane between the landscape and tall-screen limits", () => {
    expect([300, 650, 1000].map(previewCap)).toEqual([200, 273, 360]);
  });
  it("keeps short and slightly oversize content whole and rechecks growth", () => {
    expect([23, 240, 260, 288, 289, 900].map((h) => needsToggle(h, 240))).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
    ]);
  });
  it("anchors expansion and returns a clipped start to the viewport on collapse", () => {
    expect(anchoredOffset(0, 60, -440, true)).toBe(500);
    expect(anchoredOffset(620, 60, 560, false)).toBe(120);
    expect(anchoredOffset(420, -140, 360, false)).toBe(60);
    expect(anchoredOffset(0, -400, 100, false)).toBe(0);
  });
});
