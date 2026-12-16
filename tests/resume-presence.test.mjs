import test from "node:test";
import assert from "node:assert/strict";
import { importTypeScript } from "./import-typescript.mjs";

const { hasResumeContent } = await importTypeScript("utils/resume-presence.ts");

test("hasResumeContent requires non-empty text after trim without a minimum length", () => {
  assert.equal(hasResumeContent(""), false);
  assert.equal(hasResumeContent(null), false);
  assert.equal(hasResumeContent(undefined), false);
  assert.equal(hasResumeContent(" \t\n "), false);
  assert.equal(hasResumeContent("1"), true);
  assert.equal(hasResumeContent("x".repeat(20)), true);
  assert.equal(hasResumeContent("x".repeat(21)), true);
});
