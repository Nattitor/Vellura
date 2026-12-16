import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { importTypeScript } from "./import-typescript.mjs";
import { isSaveDocumentRevisionInput } from "../utils/document-revisions.ts";
import { parseGenerationRequest } from "../utils/generation-request.ts";
import { saveGeneratedDocument, supportsDocumentRevisions, GenerationCapabilityError } from "../utils/generation-persistence.ts";

const actions = await importTypeScript("app/actions/documents.ts", {
  "next/cache": "export const revalidatePath = () => {};",
  "@/utils/supabase/server": "export const createClient = async () => globalThis.__revisionClient;",
});
const id = "12345678-1234-4234-8234-123456789012";
const valid = { documentId: id, content: "  My refined letter\n", expectedRevision: 1, outputLanguage: "Spanish" };
function fixture({ authenticated = true, authError = null, rpcError = null, result, document = { id }, rows = [], queryError = null, throws = false } = {}) {
  const calls = [];
  globalThis.__revisionClient = {
    auth: { getUser: async () => ({ data: { user: authenticated ? { id: "current-owner" } : null }, error: authError }) },
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (throws) throw new Error("private SQL/network details");
      return { data: result === undefined ? { documentId: id, content: args.p_content, revision: args.p_expected_revision + 1, outputLanguage: args.p_output_language } : result, error: rpcError };
    },
    from: table => {
      calls.push(["from", table]);
      const chain = {
        select: columns => { calls.push(["select", columns]); return chain; },
        eq: (column, value) => { calls.push(["eq", column, value]); return chain; },
        maybeSingle: async () => ({ data: document, error: queryError }),
        order: async (column, options) => { calls.push(["order", column, options]); return { data: rows, error: queryError }; },
      };
      return chain;
    },
  };
  return calls;
}
test("revision validation rejects malformed IDs, languages, revisions and excessive/empty content", async () => {
  assert.equal(isSaveDocumentRevisionInput(valid), true);
  assert.equal(isSaveDocumentRevisionInput({ ...valid, content: "x".repeat(60000) }), true);
  for (const input of [null, [], {}, { ...valid, documentId: "bad" }, { ...valid, outputLanguage: "es" }, { ...valid, outputLanguage: null }, ...["", " \n ", null, 4, "x".repeat(60001)].map(content => ({ ...valid, content })), ...[0, -1, 1.5, NaN, Infinity, "1", Number.MAX_SAFE_INTEGER].map(expectedRevision => ({ ...valid, expectedRevision }))]) {
    assert.equal(isSaveDocumentRevisionInput(input), false);
    const calls = fixture();
    assert.equal((await actions.saveDocumentRevision(input)).code, "INVALID");
    assert.equal(calls.length, 0);
  }
});
test("save authenticates and sends exact ownership-free atomic RPC args; restore creates a new version", async () => {
  const calls = fixture();
  assert.deepEqual(await actions.saveDocumentRevision({ ...valid, user_id: "attacker", owner: "attacker" }), { success: true, documentId: id, content: valid.content, revision: 2, outputLanguage: "Spanish" });
  assert.deepEqual(calls, [["save_document_revision", { p_document_id: id, p_content: valid.content, p_expected_revision: 1, p_output_language: "Spanish" }]]);
  fixture();
  assert.equal((await actions.saveDocumentRevision({ ...valid, expectedRevision: 8, content: "Earlier snapshot" })).revision, 9);
  for (const auth of [{ authenticated: false }, { authError: { message: "expired" } }]) {
    const denied = fixture(auth);
    assert.equal((await actions.saveDocumentRevision(valid)).code, "AUTH");
    assert.equal((await actions.getDocumentRevisions(id)).code, "AUTH");
    assert.equal(denied.length, 0);
  }
});
test("conflicts and SQL/network/missing RPC errors are typed and never leak details or fallback write", async () => {
  for (const [sqlCode, code] of [["VR409", "CONFLICT"], ["VR401", "AUTH"], ["VR400", "INVALID"], ["VR404", "UNAVAILABLE"], ["PGRST202", "UNAVAILABLE"], ["42501", "UNAVAILABLE"]]) {
    const calls = fixture({ rpcError: { code: sqlCode, message: "secret SQL" } });
    const result = await actions.saveDocumentRevision(valid);
    assert.equal(result.code, code); assert.ok(!result.error.includes("secret")); assert.equal(calls.length, 1);
  }
  fixture({ throws: true }); assert.equal((await actions.saveDocumentRevision(valid)).code, "UNAVAILABLE");
  for (const result of [null, {}, { documentId: id, revision: 99, content: valid.content, outputLanguage: "Spanish" }]) {
    fixture({ result }); assert.equal((await actions.saveDocumentRevision(valid)).code, "UNAVAILABLE");
  }
});
test("history requires ownership and returns canonical revision snapshots with descending order", async () => {
  fixture(); assert.equal((await actions.getDocumentRevisions("bad")).code, "INVALID");
  let calls = fixture({ document: null });
  assert.equal((await actions.getDocumentRevisions(id)).code, "UNAVAILABLE");
  assert.ok(!calls.some(call => call[1] === "document_revisions"));
  calls = fixture({ rows: [{ document_id: id, revision: 2, content: "saved", output_language: "French", ai_model_used: "model", created_at: "2026-12-15T00:00:00Z" }] });
  assert.deepEqual(await actions.getDocumentRevisions(id), { success: true, revisions: [{ documentId: id, revision: 2, content: "saved", outputLanguage: "French", model: "model", createdAt: "2026-12-15T00:00:00Z" }] });
  assert.equal(calls.filter(call => call[0] === "eq" && call[1] === "user_id" && call[2] === "current-owner").length, 2);
  assert.deepEqual(calls.at(-1), ["order", "revision", { ascending: false }]);
  fixture({ rows: [{ document_id: id, revision: 1, content: "legacy", output_language: null, ai_model_used: "old-model", created_at: "2026-12-14T00:00:00Z" }] });
  assert.equal((await actions.getDocumentRevisions(id)).revisions[0].outputLanguage, null);
  fixture({ queryError: { message: "secret SQL" } }); assert.equal((await actions.getDocumentRevisions(id)).code, "UNAVAILABLE");
});
test("refinement parser bounds optional draft and persistence preserves server identity/language", async () => {
  assert.equal(parseGenerationRequest({ prompt: "job", currentDraft: " manuscript " }).currentDraft, "manuscript");
  assert.equal(parseGenerationRequest({ prompt: "job", currentDraft: "x".repeat(60000) }).currentDraft.length, 60000);
  for (const currentDraft of [null, 42, {}, "x".repeat(60001)]) assert.throws(() => parseGenerationRequest({ prompt: "job", currentDraft }));
  const input = { p_document_id: id, p_output_language: "French", p_company_name: "Company", p_job_description: "job", p_generated_content: "letter", p_ai_model_used: "model", p_is_using_own_key: false };
  const calls = [];
  const client = { rpc: async (...args) => { calls.push(args); return { data: { success: true, document_id: id, remaining_limit: 4 }, error: null }; } };
  assert.deepEqual(await saveGeneratedDocument(client, input), { documentId: id, remainingLimit: 4 });
  assert.deepEqual(calls, [["consume_limit_and_save_document", input]]);
  await assert.rejects(saveGeneratedDocument({ rpc: async () => ({ data: { success: true, document_id: "other", remaining_limit: 4 }, error: null }) }, input));
});
test("capability preflight accepts deployed schema, uses legacy only on concrete missing-schema codes, and fails closed otherwise", async () => {
  const calls = [];
  const client = (errors = [], throws = false) => ({ from(table) {
    calls.push(table);
    return { select(columns) {
      calls.push(columns);
      return { limit: async count => { assert.equal(count, 0); if (throws) throw new Error("network"); return { error: errors.shift() ?? null }; } };
    } };
  } });
  assert.equal(await supportsDocumentRevisions(client()), true);
  assert.deepEqual(calls, ["documents", "revision, output_language", "document_revisions", "document_id, revision, output_language"]);
  for (const code of ["42P01", "42703", "PGRST204", "PGRST205"]) {
    assert.equal(await supportsDocumentRevisions(client([{ code }])), false);
    assert.equal(await supportsDocumentRevisions(client([null, { code }])), false);
  }
  for (const code of ["42501", "PGRST301", "PGRST302", "NETWORK", "", undefined]) {
    await assert.rejects(supportsDocumentRevisions(client([{ code }])), GenerationCapabilityError);
  }
  await assert.rejects(supportsDocumentRevisions(client([], true)), GenerationCapabilityError);
});
test("SQL static contract: owner RLS, locked CAS, atomic snapshot, minimal grants and legacy overload removal (not DB integration)", async () => {
  for (const file of ["schema.sql", "migration_document_revisions.sql"]) {
    const sql = await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8");
    assert.match(sql, /p_document_id UUID DEFAULT NULL/); assert.match(sql, /p_output_language TEXT DEFAULT NULL/);
    assert.match(sql, /output_language TEXT CHECK \(output_language IN/);
    assert.match(sql, /ALTER TABLE public.document_revisions ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /FOR SELECT TO authenticated USING \(auth.uid\(\) = user_id/);
    const save = sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION public.save_document_revision"));
    assert.match(save, /v_user_id UUID := auth.uid\(\)/); assert.match(save, /user_id = v_user_id FOR UPDATE/);
    assert.match(save, /v_document.revision <> p_expected_revision/); assert.match(save, /ERRCODE = 'VR409'/);
    assert.match(save, /UPDATE public.documents SET generated_content = p_content/);
    assert.match(save, /INSERT INTO public.document_revisions/); assert.doesNotMatch(save.split("-- 8.")[0], /UPDATE public.profiles|daily_limit/);
    assert.match(save, /SECURITY DEFINER SET search_path = public, pg_temp/);
    assert.match(save, /REVOKE ALL ON FUNCTION public.save_document_revision\(UUID, TEXT, BIGINT, TEXT\) FROM PUBLIC, anon/);
    assert.doesNotMatch(save, /p_user_id|p_owner/);
    if (file === "migration_document_revisions.sql") assert.match(sql, /DROP FUNCTION IF EXISTS public.consume_limit_and_save_document\(TEXT, TEXT, TEXT, TEXT, BOOLEAN\)/);
    else assert.doesNotMatch(sql, /DROP FUNCTION IF EXISTS public.consume_limit_and_save_document/);
  }
  const route = await readFile(new URL("../app/api/generate/route.ts", import.meta.url), "utf8");
  assert.match(route, /const documentId = crypto.randomUUID\(\)/); assert.match(route, /"X-Document-ID": documentId/);
  assert.match(route, /"X-Document-Language": targetLanguage/); assert.match(route, /p_document_id: documentId/);
  assert.match(route, /CURRENT DRAFT/); assert.match(route, /Never invent resume facts/);
  assert.ok(route.indexOf("await supportsDocumentRevisions(supabase)") < route.indexOf("await getModelCatalog"));
  assert.match(route, /revisionsSupported \? \{ p_document_id: documentId, p_output_language: targetLanguage \} : \{\}/);
  assert.match(route, /revisionsSupported \? \{ "X-Document-ID": documentId, "X-Document-Language": targetLanguage \} : \{\}/);
  assert.match(route, /"X-Document-Persistence": revisionsSupported \? "revisioned" : "local"/);
});
test.after(() => { delete globalThis.__revisionClient; });
