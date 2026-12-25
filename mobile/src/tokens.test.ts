import { expect, it } from "vitest";
import { dark, light, metrics } from "./tokens";

it("keeps all phone type sizes legible", () => {
  for (const [role, points] of Object.entries(metrics)) {
    if (/^text|Font/.test(role)) {
      expect(points, role).toBeGreaterThanOrEqual(role === "monogramFont" ? 11 : 12);
    }
  }
  expect(metrics.textBody).toBeGreaterThanOrEqual(16);
  expect(metrics.touch).toBeGreaterThanOrEqual(44);
});

function luminance(rgb: string) {
  const linear = [1, 3, 5].map((i) => {
    const v = parseInt(rgb.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}
it("keeps secondary text at 4.5:1 across both palettes", () => {
  for (const c of [light, dark]) {
    for (const fg of [c.secondary, c.sub]) {
      for (const bg of [c.bg, c.surface, c.nav, c.overlay, c.inset, c.bot, c.own, c.selected, c.tile, c.tint]) {
        const a = luminance(fg),
          b = luminance(bg);
        expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), fg + " on " + bg).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});

it("uses Desktop's pre background for chat in both themes", () => {
  for (const c of [light, dark]) {
    expect(c.code).toBe(c.tile);
    expect(c.code).not.toBe(c.own);
  }
  expect(luminance(dark.code)).toBeGreaterThan(luminance(dark.bot));
});
