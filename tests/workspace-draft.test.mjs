import test from "node:test";
import assert from "node:assert/strict";
import { importTypeScript } from "./import-typescript.mjs";

const {
  buildOfferWorkspaceHref,
  buildOriginalDraftHref,
  getWorkspaceDraftKey,
  getWorkspaceSessionStorage,
  hasSavedWorkspaceDraft,
  normalizeOfferId,
  prepareReusedOfferDraft,
  readWorkspaceDraft,
  writeWorkspaceDraft,
} = await importTypeScript("utils/workspace-draft.ts");

const { dictionaries } = await importTypeScript("utils/i18n/dictionaries.ts");

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test("reusing an offer isolates it from the previous letter, identity, metadata, and autosave while preserving the original draft", () => {
  const store = memoryStorage();
  const scope = "user-123";
  const originalKey = getWorkspaceDraftKey(scope, null);

  const originalDraft = {
    jobDescription: "Original company posting",
    tone: "executive",
    editedContent: "Dear Original Hiring Team, here is my previous cover letter.",
    document: {
      id: "11111111-1111-1111-1111-111111111111",
      revision: 3,
      content: "Dear Original Hiring Team, here is my previous cover letter.",
      outputLanguage: "English",
    },
    documentLanguage: "English",
    documentTitle: "Original Corp • Staff Engineer",
    model: "openai/gpt-oss-120b",
    reusedFromOfferId: null,
  };

  assert.deepEqual(writeWorkspaceDraft(store, originalKey, originalDraft), {
    ok: true,
    key: originalKey,
  });

  const offerId = "doc-offer-42";
  const offerPosting = "Empresa: Estudio Norte. Puesto: Frontend Developer.";
  const reuseResult = prepareReusedOfferDraft(store, {
    draftScope: scope,
    offerId,
    jobDescription: offerPosting,
  });

  assert.equal(reuseResult.ok, true);
  assert.equal(reuseResult.offerId, offerId);
  assert.equal(reuseResult.reusedExisting, false);
  assert.notEqual(reuseResult.key, originalKey);

  // Isolated offer draft has zero prior letter, identity, language, title, or model metadata
  const offerRead = readWorkspaceDraft(store, reuseResult.key);
  assert.equal(offerRead.ok, true);
  assert.deepEqual(offerRead.draft, {
    jobDescription: offerPosting,
    tone: "professional",
    editedContent: "",
    document: null,
    documentLanguage: null,
    documentTitle: "",
    model: null,
    reusedFromOfferId: offerId,
  });

  // Original draft remains intact and recoverable after reload
  assert.equal(hasSavedWorkspaceDraft(store, scope), true);
  const originalRead = readWorkspaceDraft(store, originalKey);
  assert.equal(originalRead.ok, true);
  assert.deepEqual(originalRead.draft, originalDraft);
});

test("reopening the same offer preserves existing isolated work and allocates a new isolated ID when edited", () => {
  const store = memoryStorage();
  const scope = "user-123";
  const offerId = "doc-offer-42";
  const originalPosting = "Empresa: Estudio Norte. Puesto: Frontend Developer.";

  // User already drafted a letter in the isolated offer space without changing the posting
  const existingOfferDraft = {
    jobDescription: originalPosting,
    tone: "confident",
    editedContent: "Generated letter for offer 42",
    document: {
      id: "22222222-2222-2222-2222-222222222222",
      revision: 1,
      content: "Generated letter for offer 42",
      outputLanguage: "Spanish",
    },
    documentLanguage: "Spanish",
    documentTitle: "Estudio Norte",
    model: "qwen/qwen3-8-27b",
    reusedFromOfferId: offerId,
  };
  const firstKey = getWorkspaceDraftKey(scope, offerId);
  writeWorkspaceDraft(store, firstKey, existingOfferDraft);

  // Reopening the same unmodified offer preserves the user's draft and reuses the same ID
  const reopenSame = prepareReusedOfferDraft(store, {
    draftScope: scope,
    offerId,
    jobDescription: originalPosting,
  });
  assert.deepEqual(reopenSame, {
    ok: true,
    key: firstKey,
    offerId,
    reusedExisting: true,
  });
  assert.deepEqual(readWorkspaceDraft(store, firstKey).draft, existingOfferDraft);

  // If the user edited the offer text in that isolated space, reopening allocates a fresh isolated ID
  const editedOfferDraft = {
    ...existingOfferDraft,
    jobDescription: "Edited posting text by user",
  };
  writeWorkspaceDraft(store, firstKey, editedOfferDraft);

  const reopenEdited = prepareReusedOfferDraft(store, {
    draftScope: scope,
    offerId,
    jobDescription: originalPosting,
  });
  assert.equal(reopenEdited.ok, true);
  assert.equal(reopenEdited.offerId, `${offerId}~2`);
  assert.equal(reopenEdited.reusedExisting, false);
  assert.notEqual(reopenEdited.key, firstKey);

  // Both the edited space and the fresh reused space remain isolated
  assert.deepEqual(readWorkspaceDraft(store, firstKey).draft, editedOfferDraft);
  const freshRead = readWorkspaceDraft(store, reopenEdited.key);
  assert.equal(freshRead.ok, true);
  assert.equal(freshRead.draft.jobDescription, originalPosting);
  assert.equal(freshRead.draft.editedContent, "");
  assert.equal(freshRead.draft.document, null);
  assert.equal(freshRead.draft.reusedFromOfferId, `${offerId}~2`);
});

test("keys isolate scopes, offer IDs, and URL builders carry only ID without posting text", () => {
  const k1 = getWorkspaceDraftKey("user/a", null);
  const k2 = getWorkspaceDraftKey("user%2Fa", null);
  const k3 = getWorkspaceDraftKey("user/a", "offer:1");
  const k4 = getWorkspaceDraftKey("user/a", "offer/2");
  assert.equal(new Set([k1, k2, k3, k4]).size, 4);

  const dashboardHref = buildOfferWorkspaceHref("/dashboard", "fixture-1");
  assert.equal(dashboardHref, "/dashboard?offer=fixture-1");
  assert.equal(buildOriginalDraftHref("/dashboard", "offer=fixture-1"), "/dashboard");

  const previewHref = buildOfferWorkspaceHref(
    "/ui-preview?frame=1&screen=workspace",
    "fixture-2"
  );
  assert.equal(previewHref, "/ui-preview?frame=1&screen=workspace&offer=fixture-2");
  assert.equal(
    buildOriginalDraftHref("/ui-preview", "frame=1&screen=workspace&offer=fixture-2"),
    "/ui-preview?frame=1&screen=workspace"
  );

  assert.equal(normalizeOfferId("  "), null);
  assert.equal(normalizeOfferId("  fixture-1 "), "fixture-1");
});

test("storage failures, throwing sessionStorage getter, and invalid payloads fail closed without false success", () => {
  const originalWindow = globalThis.window;
  try {
    globalThis.window = {
      get sessionStorage() {
        throw new Error("SecurityError");
      },
    };
    assert.equal(getWorkspaceSessionStorage(), null);
  } finally {
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  }

  const throwingReadStorage = {
    getItem() {
      throw new Error("SecurityError");
    },
    setItem() {},
  };
  const throwingWriteStorage = {
    getItem: () => null,
    setItem() {
      throw new Error("QuotaExceededError");
    },
  };
  const silentDropStorage = {
    getItem: () => null,
    setItem: () => {},
  };

  assert.deepEqual(
    prepareReusedOfferDraft(null, {
      draftScope: "u1",
      offerId: "o1",
      jobDescription: "Role text",
    }),
    { ok: false, error: "unavailable" }
  );
  assert.deepEqual(
    prepareReusedOfferDraft(throwingReadStorage, {
      draftScope: "u1",
      offerId: "o1",
      jobDescription: "Role text",
    }),
    { ok: false, error: "read-failed" }
  );
  assert.deepEqual(
    prepareReusedOfferDraft(throwingWriteStorage, {
      draftScope: "u1",
      offerId: "o1",
      jobDescription: "Role text",
    }),
    { ok: false, error: "write-failed" }
  );
  assert.deepEqual(
    prepareReusedOfferDraft(silentDropStorage, {
      draftScope: "u1",
      offerId: "o1",
      jobDescription: "Role text",
    }),
    { ok: false, error: "write-failed" }
  );
  assert.deepEqual(
    prepareReusedOfferDraft(memoryStorage(), {
      draftScope: "u1",
      offerId: "o1",
      jobDescription: "   ",
    }),
    { ok: false, error: "invalid-input" }
  );

  assert.deepEqual(readWorkspaceDraft(throwingReadStorage, "k"), {
    ok: false,
    error: "read-failed",
  });
  const corruptStore = memoryStorage();
  corruptStore.setItem("k", "{not-json");
  assert.deepEqual(readWorkspaceDraft(corruptStore, "k"), {
    ok: false,
    error: "corrupt",
  });
  assert.equal(hasSavedWorkspaceDraft(throwingReadStorage, "u1"), false);
});

test("readWorkspaceDraft discards document identity if editedContent is empty", () => {
  const store = memoryStorage();
  const key = getWorkspaceDraftKey("u1", null);
  store.setItem(
    key,
    JSON.stringify({
      jobDescription: "Some posting",
      tone: "professional",
      editedContent: "   ",
      document: {
        id: "11111111-1111-1111-1111-111111111111",
        revision: 2,
        content: "stale",
        outputLanguage: "Spanish",
      },
      documentLanguage: "Spanish",
      documentTitle: "Old title",
      model: "old-model",
    })
  );
  const res = readWorkspaceDraft(store, key);
  assert.equal(res.ok, true);
  assert.equal(res.draft.editedContent, "");
  assert.equal(res.draft.document, null);
});

test("all four languages provide reuse button and isolated workspace recovery copy", () => {
  const workspaceKeys = [
    "reusedOfferActive",
    "reusedOfferSeparate",
    "backToOriginalDraft",
    "reusedOfferUnavailable",
    "draftStorageReadError",
    "draftStorageWriteError",
  ];
  const historyKeys = ["reuseInWorkspace", "reusedNotice", "reuseStorageError"];

  for (const lang of ["English", "Spanish", "French", "Portuguese"]) {
    const dict = dictionaries[lang];
    for (const k of workspaceKeys) {
      assert.equal(typeof dict.workspace[k], "string");
      assert.ok(dict.workspace[k].trim().length > 0, `${lang}.workspace.${k} empty`);
    }
    for (const k of historyKeys) {
      assert.equal(typeof dict.history[k], "string");
      assert.ok(dict.history[k].trim().length > 0, `${lang}.history.${k} empty`);
    }
  }
  assert.equal(dictionaries.Spanish.history.reuseInWorkspace, "Reutilizar oferta");
});
