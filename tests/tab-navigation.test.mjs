import test from "node:test";
import assert from "node:assert/strict";
import { importTypeScript } from "./import-typescript.mjs";

const { getNextTabIndex } = await importTypeScript("utils/tab-navigation.ts");

test("manual tabs wrap with arrows and support Home/End", () => {
  assert.equal(getNextTabIndex("ArrowRight", 0, 3), 1);
  assert.equal(getNextTabIndex("ArrowRight", 2, 3), 0);
  assert.equal(getNextTabIndex("ArrowLeft", 0, 3), 2);
  assert.equal(getNextTabIndex("ArrowLeft", 2, 3), 1);
  assert.equal(getNextTabIndex("Home", 2, 3), 0);
  assert.equal(getNextTabIndex("End", 0, 7), 6);
  assert.equal(getNextTabIndex("ArrowRight", 0, 1), 0);
});

test("manual tabs leave activation, vertical scrolling and Tab to the browser", () => {
  for (const key of ["Enter", " ", "Tab", "ArrowDown", "ArrowUp", "Escape"]) {
    assert.equal(getNextTabIndex(key, 0, 3), null);
  }
  assert.equal(getNextTabIndex("ArrowRight", -1, 3), null);
  assert.equal(getNextTabIndex("ArrowRight", 3, 3), null);
  assert.equal(getNextTabIndex("End", 0, 0), null);
});
