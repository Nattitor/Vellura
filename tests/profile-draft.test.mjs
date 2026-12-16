import test from "node:test";
import assert from "node:assert/strict";
import { importTypeScript } from "./import-typescript.mjs";

const { MAX_PROFILE_DRAFT_LENGTH, profileDraftKey, readProfileDraft, writeProfileDraft } = await importTypeScript("utils/profile-draft.ts");
const { getProfileDraftCopy } = await importTypeScript("utils/i18n/profile-draft-copy.ts");

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test("restores without writing first and isolates users and preview", () => {
  const store = storage();
  assert.equal(writeProfileDraft(store, "user/a", "CV español 👩‍💻", "saved"), true);
  const snapshot = store.getItem(profileDraftKey("user/a"));
  assert.deepEqual(readProfileDraft(store, "user/a", "saved"), { text: "CV español 👩‍💻", available: true });
  assert.equal(store.getItem(profileDraftKey("user/a")), snapshot);
  for (const scope of ["user/b", "local-preview", "user%2Fa"]) {
    assert.equal(readProfileDraft(store, scope, "saved").text, null);
  }
});

test("empty draft is valid and explicit discard removes only its scope", () => {
  const store = storage();
  writeProfileDraft(store, "a", "", "saved");
  writeProfileDraft(store, "b", "other draft", "saved");
  assert.equal(readProfileDraft(store, "a", "saved").text, "");
  writeProfileDraft(store, "a", "saved", "saved");
  assert.equal(store.getItem(profileDraftKey("a")), null);
  assert.equal(readProfileDraft(store, "b", "saved").text, "other draft");
});

test("a completed server save does not restore a redundant draft", () => {
  const store = storage();
  writeProfileDraft(store, "a", "submitted", "old saved");
  assert.equal(readProfileDraft(store, "a", "submitted").text, null);
});

test("rejects unsupported versions, malformed values and oversized input", () => {
  const store = storage();
  const invalid = [null, [], {}, { version: 2, text: "newer" }, { version: 1, text: 2 }, { version: 1, text: "x".repeat(MAX_PROFILE_DRAFT_LENGTH + 1) }];
  for (const value of invalid) {
    store.setItem(profileDraftKey("a"), JSON.stringify(value));
    assert.equal(readProfileDraft(store, "a", "saved").text, null);
  }
  store.setItem(profileDraftKey("a"), "{corrupt");
  assert.equal(readProfileDraft(store, "a", "saved").text, null);
  assert.equal(writeProfileDraft(store, "a", "x".repeat(MAX_PROFILE_DRAFT_LENGTH + 1), "saved"), false);
  assert.equal(store.getItem(profileDraftKey("a")), "{corrupt");
  assert.equal(writeProfileDraft(store, "a", "x".repeat(MAX_PROFILE_DRAFT_LENGTH), "saved"), true);
  assert.equal(readProfileDraft(store, "a", "saved").text.length, MAX_PROFILE_DRAFT_LENGTH);
});

test("blocked storage and quota errors never claim protection", () => {
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("quota"); }, removeItem() { throw new Error("blocked"); } };
  assert.deepEqual(readProfileDraft(blocked, "a", "saved"), { text: null, available: false });
  assert.equal(writeProfileDraft(blocked, "a", "draft", "saved"), false);
  assert.equal(writeProfileDraft(blocked, "a", "saved", "saved"), false);
});

test("all four locales expose every draft recovery action", () => {
  const keys = Object.keys(getProfileDraftCopy("English"));
  for (const language of ["English", "Spanish", "French", "Portuguese"]) {
    const copy = getProfileDraftCopy(language);
    assert.deepEqual(Object.keys(copy), keys);
    for (const text of Object.values(copy)) assert.ok(text.length > 0);
  }
  assert.deepEqual(getProfileDraftCopy("unknown"), getProfileDraftCopy("English"));
});
