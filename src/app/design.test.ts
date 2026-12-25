import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Colours can be changed in one file; this keeps text readable (WCAG AA, 4.5 to 1). */
const css = readFileSync("src/app/globals.css", "utf8");
const dark = css.indexOf("@media (prefers-color-scheme: dark)");
const read = (part: string) =>
  Object.fromEntries([...part.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
const theme = css.indexOf("@theme");
const light = read(css.slice(0, dark));
const modes = { light, dark: { ...light, ...read(css.slice(dark, theme)) } };

const luminance = (hex: string) =>
  [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const PAIRS = [
  ["ink", "page"],
  ["ink", "surface"],
  ["muted", "page"],
  ["muted", "surface"],
  ["link", "page"],
  ["link", "surface"],
  ["on-brand", "brand"],
  ["on-brand", "brand-strong"],
  ["brand-ink", "brand-soft"],
  ["menu-text", "menu"],
  ["menu-selected-text", "menu"],
  ["menu-selected-text", "menu-selected"],
] as const;

describe("colours (US-126)", () => {
  for (const [mode, colours] of Object.entries(modes))
    it(`are readable in ${mode} mode`, () => {
      const unreadable = PAIRS.filter(([text, on]) => contrast(colours[text], colours[on]) < 4.5);
      expect(unreadable).toEqual([]);
    });
});
