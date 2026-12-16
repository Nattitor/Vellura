import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { importTypeScript } from "./import-typescript.mjs";

const actions = await importTypeScript("app/actions/profile.ts", {
  "next/cache": "export const revalidatePath = (...args) => globalThis.__resumeState.revalidated.push(args);",
  "@/utils/supabase/server": "export const createClient = async () => globalThis.__resumeClient;",
});

function fixture({ authenticated = true, result, throws = false, error } = {}) {
  const state = { updates: 0, revalidated: [], queries: [] };
  globalThis.__resumeState = state;
  globalThis.__resumeClient = {
    auth: {
      getUser: async () => ({ data: { user: authenticated ? { id: "current-user" } : null }, error: null }),
    },
    from(table) {
      assert.equal(table, "profiles");
      const query = {
        payload: null,
        filter: null,
        selection: null,
        single: false,
        update(payload) { query.payload = payload; return query; },
        eq(column, value) { query.filter = [column, value]; return query; },
        select(columns) { query.selection = columns; return query; },
        single() { query.single = true; return query; },
        then(resolve, reject) {
          state.updates++;
          state.queries.push({ payload: query.payload, filter: query.filter, selection: query.selection, single: query.single });
          return Promise.resolve()
            .then(() => {
              if (throws) throw error ?? new Error("network down");
              return typeof result === "function" ? result() : result;
            })
            .then(resolve, reject);
        },
      };
      return query;
    },
  };
  return state;
}

test("success confirms the affected single row for the user before revalidation", async () => {
  const state = fixture({ result: { data: { id: "current-user" }, error: null } });
  assert.deepEqual(await actions.updateResume("CV actualizado"), { success: true });
  assert.equal(state.updates, 1);
  assert.deepEqual(state.queries[0].payload, { resume_text: "CV actualizado" });
  assert.deepEqual(state.queries[0].filter, ["id", "current-user"]);
  assert.equal(state.queries[0].selection, "id");
  assert.equal(state.queries[0].single, true);
  assert.deepEqual(state.revalidated, [["/dashboard", "layout"]]);
});

test("database error or thrown update returns error without revalidation", async () => {
  for (const settings of [
    { result: { data: null, error: { message: "permission denied" } } },
    { result: { data: { id: "current-user" }, error: { message: "partial" } } },
    { throws: true },
  ]) {
    const state = fixture(settings);
    const outcome = await actions.updateResume("borrador");
    assert.match(outcome.error, /permission denied|partial|network down/);
    assert.equal("success" in outcome, false);
    assert.equal(state.revalidated.length, 0);
  }
});

test("empty error messages still return a non-empty error without revalidation", async () => {
  for (const settings of [
    { result: { data: null, error: { message: "" } } },
    { result: { data: null, error: { message: "   " } } },
    { result: { data: null, error: {} } },
    { throws: true, error: new Error("") },
  ]) {
    const state = fixture(settings);
    const outcome = await actions.updateResume("borrador");
    assert.equal(outcome.error, "No se pudo confirmar el guardado del currículum.");
    assert.equal("success" in outcome, false);
    assert.equal(state.revalidated.length, 0);
  }
});

test("zero rows (null, empty or foreign id) returns error without revalidation", async () => {
  for (const result of [
    { data: null, error: null },
    { data: [], error: null },
    { data: { id: "other-user" }, error: null },
  ]) {
    const state = fixture({ result });
    const outcome = await actions.updateResume("borrador");
    assert.match(outcome.error, /No se pudo confirmar/);
    assert.equal("success" in outcome, false);
    assert.equal(state.revalidated.length, 0);
  }
});

test("authentication and validation failures never reach the database", async () => {
  const unauthenticated = fixture({ authenticated: false, result: { data: null, error: null } });
  assert.deepEqual(await actions.updateResume("borrador"), { error: "Not authenticated" });
  assert.equal(unauthenticated.updates, 0);
  assert.equal(unauthenticated.revalidated.length, 0);

  const invalid = fixture({ result: { data: null, error: null } });
  assert.deepEqual(await actions.updateResume("x".repeat(60_001)), { error: "Resume text exceeds maximum allowed length." });
  assert.equal(invalid.updates, 0);
  assert.equal(invalid.revalidated.length, 0);
});

test("UI retains the draft unless the save succeeds without error", async () => {
  const ui = await readFile(new URL("../components/dashboard/ProfileForm.tsx", import.meta.url), "utf8");
  const saveStart = ui.indexOf("const handleSave = () =>");
  assert.notEqual(saveStart, -1, "handleSave must exist");
  const saveBlock = ui.slice(saveStart);
  const finallyAt = saveBlock.indexOf("} finally {");
  assert.notEqual(finallyAt, -1, "handleSave must have a finally block");
  const saveTry = saveBlock.slice(saveBlock.indexOf("startTransition(async () => {"), finallyAt);
  assert.match(saveTry, /const result = await updateResume\(submittedResume\);/);
  assert.match(saveTry, /if \(result\.error\) \{\s*setStatus\("error"\)/);
  assert.match(saveTry, /\} else \{\s*setSavedResume\(submittedResume\);\s*persistDraft\(submittedResume, submittedResume\);/);
  const successBranch = saveTry.slice(saveTry.indexOf("if (result.error)"));
  assert.notEqual(successBranch.indexOf("persistDraft(submittedResume, submittedResume)"), -1);
  assert.ok(successBranch.indexOf("persistDraft(submittedResume, submittedResume)") > successBranch.indexOf("if (result.error)"));
  assert.ok(successBranch.indexOf("persistDraft(submittedResume, submittedResume)") > successBranch.indexOf("} else {"));
});

test.after(() => { delete globalThis.__resumeState; delete globalThis.__resumeClient; });
