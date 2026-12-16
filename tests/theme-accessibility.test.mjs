import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const block = selector => css.slice(css.indexOf(`${selector} {`)).split("}")[0];
const color = (source, token) => {
  const match = source.match(new RegExp(`--${token}:\\s*#([0-9a-f]{6})`, "i"));
  assert.ok(match, `${token} must be declared explicitly`);
  return match[1].match(/../g).map(value => parseInt(value, 16) / 255);
};
const luminance = rgb => rgb.map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);
const blend = (foreground, background, alpha) => foreground.map((value, index) => value * alpha + background[index] * (1 - alpha));

test("error text and destructive fills have separate accessible theme tokens (analytical, not rendered)", () => {
  for (const selector of [":root", ".dark"]) {
    const source = block(selector);
    const text = color(source, "destructive-text");
    const fill = color(source, "destructive");
    const foreground = color(source, "destructive-foreground");
    for (const surface of ["background", "card", "popover"]) {
      const background = color(source, surface);
      assert.ok(contrast(text, background) >= 4.5, `${selector} error on ${surface}`);
      for (const alpha of [.1, .2, .3]) assert.ok(contrast(text, blend(fill, background, alpha)) >= 4.5, `${selector} error on ${surface} with ${alpha} fill`);
    }
    assert.ok(contrast(foreground, fill) >= 4.5, `${selector} filled destructive button`);
  }
});

test("stationery focus stays dark ink in both desk themes (analytical token check)", () => {
  const ring = color(block(".stationery-sheet"), "ring");
  for (const selector of [":root", ".dark"]) assert.ok(contrast(ring, color(block(selector), "paper")) >= 3);
});

test("reduced motion suppresses spinner movement without a global timing kill", () => {
  const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(reduced, /\.animate-spin\s*\{\s*animation:\s*none/);
  assert.doesNotMatch(css, /0\.01ms/);
});
