import test from "node:test";
import assert from "node:assert/strict";
import { parseGenerationRequest, InvalidGenerationRequestError } from "../utils/generation-request.ts";
import { openGenerationStream } from "../utils/generation-stream.ts";
import { saveGeneratedDocument, GenerationPersistenceError } from "../utils/generation-persistence.ts";

const candidate = (provider, modelName = `${provider}-model`, isFallback = false) => ({ provider, modelName, isFallback });
const validRequest = { prompt: "Build an excellent application" };
const rejected = (fn) => assert.throws(fn, InvalidGenerationRequestError);
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const streamOf = (...items) => new ReadableStream({
  start(controller) {
    for (const item of items) {
      if (item instanceof Error) { controller.error(item); return; }
      controller.enqueue(item);
    }
    controller.close();
  },
});
const until = async (predicate, message = "condition not reached") => {
  for (let i = 0; i < 100; i++) { if (predicate()) return; await new Promise(setImmediate); }
  assert.fail(message);
};

test("request parser rejects malformed, oversized, and invalid requests", () => {
  for (const body of [null, [], "x", 3]) rejected(() => parseGenerationRequest(body));
  for (const prompt of [undefined, null, 1, " \n "]) rejected(() => parseGenerationRequest({ prompt }));
  rejected(() => parseGenerationRequest({ ...validRequest, prompt: "x".repeat(50001) }));
  rejected(() => parseGenerationRequest({ ...validRequest, prompt: "x".repeat(50000) + " " }));
  rejected(() => parseGenerationRequest({ ...validRequest, customDirectives: "x".repeat(10001) }));
  rejected(() => parseGenerationRequest({ ...validRequest, tone: "x".repeat(121) }));
  for (const mode of [null, 0, false, "", "fast", "EXPERT"]) rejected(() => parseGenerationRequest({ ...validRequest, modelPreference: mode }));
  rejected(() => parseGenerationRequest({ ...validRequest, tone: null }));
  for (const temperature of [NaN, Infinity, -Infinity, -0.01, 2.01, "0.7", null]) rejected(() => parseGenerationRequest({ ...validRequest, temperature }));
  for (const value of [undefined, null, 1, " "]) rejected(() => parseGenerationRequest({ ...validRequest, expertProviderId: value, modelPreference: "expert", expertModelId: "x" }));
  for (const value of [undefined, null, 1, "x".repeat(201)]) rejected(() => parseGenerationRequest({ ...validRequest, expertProviderId: "openai", modelPreference: "expert", expertModelId: value }));
  rejected(() => parseGenerationRequest({ ...validRequest, modelPreference: "expert" }));
  rejected(() => parseGenerationRequest({ ...validRequest, modelPreference: "expert", expertProviderId: "bogus", expertModelId: "x" }));
  rejected(() => parseGenerationRequest({ ...validRequest, modelPreference: "expert", expertProviderId: "google", expertModelId: " " }));
});

test("request parser preserves defaults and accepts valid expert options", () => {
  assert.deepEqual(parseGenerationRequest(validRequest), {
    jobDescription: validRequest.prompt, modelPreference: "speed", expertProviderId: undefined,
    expertModelId: undefined, temperature: 0.7, tone: "Professional & Polished", customDirectives: "",
  });
  assert.deepEqual(parseGenerationRequest({ ...validRequest, prompt: "  role  ", modelPreference: "reasoning", temperature: 2, tone: "  Kind ", customDirectives: "  concise  " }), {
    jobDescription: "role", modelPreference: "reasoning", expertProviderId: undefined,
    expertModelId: undefined, temperature: 2, tone: "Kind", customDirectives: "concise",
  });
  assert.deepEqual(parseGenerationRequest({ ...validRequest, modelPreference: "expert", expertProviderId: " groq ", expertModelId: " model-x " }), {
    jobDescription: validRequest.prompt, modelPreference: "expert", expertProviderId: "groq",
    expertModelId: "model-x", temperature: 0.7, tone: "Professional & Polished", customDirectives: "",
  });
  assert.equal(parseGenerationRequest({ ...validRequest, modelPreference: "expert", expertProviderId: "google", expertModelId: "x" }).expertModelId, "x");
});

test("stream delivers exactly one probed first chunk as UTF-8 and persists once at clean EOF", async () => {
  const calls = []; let finishes = 0;
  const result = await openGenerationStream({ candidates: [candidate("google")], signal: new AbortController().signal,
    openStream(c) { calls.push(c); return streamOf("ascii", "-chunk"); }, onFinish: async (text, c) => { finishes++; assert.equal(text, "ascii-chunk"); assert.equal(c.provider, "google"); } });
  assert.equal(calls.length, 1);
  assert.ok(result.stream instanceof ReadableStream);
  assert.equal(result.stream.locked, false);
  const bytes = new Uint8Array(await new Response(result.stream).arrayBuffer());
  assert.deepEqual([...bytes], [...new TextEncoder().encode("ascii-chunk")]);
  assert.equal(finishes, 1);
});

test("fallback skips empty streams/deltas and exhausts 403/429 providers across positions", async () => {
  const events = [], skippedErrors = [];
  const cs = [candidate("groq", "g1"), candidate("google", "a"), candidate("groq", "g2"), candidate("openrouter", "r1"), candidate("openai", "o"), candidate("openrouter", "r2")];
  const res = await openGenerationStream({ candidates: cs, signal: new AbortController().signal,
    openStream(c) { events.push(c.modelName); if (c.modelName === "g1" || c.modelName === "r1") return new ReadableStream({ start(controller) { controller.error(Object.assign(new Error("no"), { statusCode: c.modelName === "g1" ? 429 : 403 })); } }); if (c.modelName === "a") return new ReadableStream({ start(controller) { controller.close(); } }); if (c.modelName === "o") return new ReadableStream({ start(controller) { controller.enqueue(""); controller.enqueue("ok"); controller.close(); } }); },
    onCandidateError: c => skippedErrors.push(c.modelName), onFinish: async () => {} });
  assert.deepEqual(events, ["g1", "a", "r1", "o"]);
  assert.deepEqual(skippedErrors, ["g1", "a", "r1"]);
  assert.equal(await new Response(res.stream).text(), "ok");
  await assert.rejects(() => openGenerationStream({ candidates: [candidate("groq", "tail")], signal: new AbortController().signal, openStream: () => new ReadableStream({ start(controller) { controller.error(Object.assign(new Error("quota"), { statusCode: 403 })); } }), onFinish: async () => {} }), e => e.name === "GenerationUnavailableError" && e.exhaustedProviders.has("groq"));
});

test("stream errors after first text do not cascade to candidates", async () => {
  let opens = 0; const failure = new Error("midstream"); const sourceGate = deferred();
  const result = await openGenerationStream({ candidates: [candidate("google"), candidate("openai")], signal: new AbortController().signal,
    openStream: () => { opens++; return new ReadableStream({ start(c) { c.enqueue("first"); sourceGate.resolve(c); } }); }, onFinish: async () => {} });
  const sourceController = await sourceGate.promise;
  const reader = result.stream.getReader();
  assert.equal(new TextDecoder().decode((await reader.read()).value), "first");
  sourceController.error(failure);
  await assert.rejects(reader.read(), e => e === failure);
  assert.equal(opens, 1);
});

test("connect timeout only applies to probing; established live stream remains readable", async () => {
  let sourceController;
  const firstChunk = deferred();
  const result = await openGenerationStream({ candidates: [candidate("google")], signal: new AbortController().signal, connectTimeoutMs: 15,
    openStream: () => new ReadableStream({ start(c) { sourceController = c; c.enqueue("first"); firstChunk.resolve(); } }), onFinish: async () => {} });
  await new Promise(resolve => setTimeout(resolve, 35));
  sourceController.enqueue("alive"); sourceController.close();
  assert.equal(await new Response(result.stream).text(), "firstalive");
});

test("disconnect and consumer cancellation abort production without persisting partial output", async () => {
  for (const kind of ["request", "consumer"]) {
    const ac = new AbortController(), stopped = deferred(); let finishes = 0, sourceController;
    const result = await openGenerationStream({ candidates: [candidate("google")], signal: ac.signal,
      openStream: (_, signal) => new ReadableStream({ start(c) { sourceController = c; c.enqueue("partial"); signal.addEventListener("abort", () => stopped.resolve(), { once: true }); } }),
      onFinish: async () => { finishes++; } });
    const reader = result.stream.getReader();
    assert.equal(new TextDecoder().decode((await reader.read()).value), "partial");
    if (kind === "request") ac.abort(new Error("disconnect")); else await reader.cancel("consumer cancelled");
    await stopped.promise;
    assert.equal(finishes, 0);
    assert.ok(sourceController);
  }
});

test("abort before or during probe does not start fallback", async () => {
  const before = new AbortController(); before.abort(new Error("already gone")); let opens = 0;
  await assert.rejects(() => openGenerationStream({ candidates: [candidate("google"), candidate("openai")], signal: before.signal, openStream: () => { opens++; return streamOf("x"); }, onFinish: async () => {} }));
  assert.equal(opens, 0);
  const during = new AbortController(), entered = deferred(); opens = 0;
  const attempt = openGenerationStream({ candidates: [candidate("google"), candidate("openai")], signal: during.signal, connectTimeoutMs: 100,
    openStream: (_, signal) => { opens++; entered.resolve(); return new ReadableStream({ start() { signal.addEventListener("abort", () => {}, { once: true }); } }); }, onFinish: async () => {} });
  await entered.promise; during.abort(new Error("gone"));
  await assert.rejects(attempt); assert.equal(opens, 1);
});

test("backpressure does not drain an unconsumed producer", async () => {
  let pulls = 0;
  let cancelled = false;
  const result = await openGenerationStream({ candidates: [candidate("google")], signal: new AbortController().signal,
    openStream: () => new ReadableStream({
      pull(controller) {
        pulls++;
        if (pulls <= 1000) controller.enqueue(`chunk-${pulls}`);
        else controller.close();
      },
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 }), onFinish: async () => {} });
  await new Promise(setImmediate);
  assert.ok(pulls <= 2, `unconsumed response drained ${pulls} chunks`);
  await result.stream.cancel("not needed");
  await until(() => cancelled);
});

test("clean EOF waits for persistence; persistence failure rejects output rather than successful EOF", async () => {
  const gate = deferred(); let finished = 0;
  const ok = await openGenerationStream({ candidates: [candidate("google")], signal: new AbortController().signal, openStream: () => streamOf("saved"), onFinish: async () => { finished++; await gate.promise; } });
  const readPromise = new Response(ok.stream).text(); await until(() => finished === 1);
  let settled = false; readPromise.then(() => { settled = true; }); await new Promise(setImmediate); assert.equal(settled, false);
  gate.resolve(); assert.equal(await readPromise, "saved");
  const bad = await openGenerationStream({ candidates: [candidate("google")], signal: new AbortController().signal, openStream: () => streamOf("unsaved"), onFinish: async () => { throw new Error("db failed"); } });
  await assert.rejects(new Response(bad.stream).text(), /db failed/);
});

test("persistence makes exactly one atomic RPC call with exact payload and validates result", async () => {
  const input = { p_company_name: "Acme", p_job_description: "role", p_generated_content: "CV", p_ai_model_used: "model", p_is_using_own_key: true };
  const calls = []; const client = { rpc: async (...args) => { calls.push(args); return { data: { success: true, document_id: "doc-123", remaining_limit: 4 }, error: null }; }, from() { assert.fail("must not use table writes"); } };
  assert.deepEqual(await saveGeneratedDocument(client, input), { documentId: "doc-123", remainingLimit: 4 });
  assert.deepEqual(calls, [["consume_limit_and_save_document", input]]);
  for (const code of ["QUOTA", "AUTH", "NETWORK", "PGRST202"]) {
    let invoked = 0; const failing = { rpc: async () => { invoked++; return { data: null, error: { code } }; }, from() { assert.fail("fallback writes forbidden"); }, update() { assert.fail("fallback updates forbidden"); }, insert() { assert.fail("fallback inserts forbidden"); } };
    await assert.rejects(saveGeneratedDocument(failing, input), e => e instanceof GenerationPersistenceError && e.code === code);
    assert.equal(invoked, 1);
  }
  for (const data of [null, {}, { success: false, document_id: "x", remaining_limit: 1 }, { success: true, document_id: "", remaining_limit: 1 }, { success: true, document_id: "x", remaining_limit: NaN }, { success: true, document_id: "x", remaining_limit: -1 }]) {
    await assert.rejects(saveGeneratedDocument({ rpc: async () => ({ data, error: null }) }, input), e => e instanceof GenerationPersistenceError && e.code === "INVALID_RPC_RESULT");
  }
});
