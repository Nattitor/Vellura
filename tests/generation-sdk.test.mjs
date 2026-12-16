import test from "node:test";
import assert from "node:assert/strict";
import { streamText, callCompletionApi } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { generationTextStream, openGenerationStream } from "../utils/generation-stream.ts";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
const parts = (text, finish = "stop") => [
  { type: "stream-start", warnings: [] },
  { type: "text-start", id: "text" },
  { type: "text-delta", id: "text", delta: text },
  { type: "text-end", id: "text" },
  { type: "finish", usage, finishReason: { unified: finish, raw: finish } },
];
const fromParts = (items) => new ReadableStream({
  start(controller) {
    for (const item of items) controller.enqueue(item);
    controller.close();
  },
});
const mock = (items) => new MockLanguageModelV4({ doStream: async () => ({ stream: fromParts(items) }) });
const candidate = (model, provider = "google", modelName = "synthetic") => ({ model, provider, modelName, isFallback: false });
const sdkStream = (model, signal) => generationTextStream(streamText({
  model,
  prompt: "Synthetic test only. No personal data or external provider.",
  maxRetries: 0,
  abortSignal: signal,
  onError: () => undefined,
}).fullStream);
const open = (candidates, options = {}) => openGenerationStream({
  candidates,
  signal: new AbortController().signal,
  openStream: (c, signal) => sdkStream(c.model, signal),
  onFinish: async () => {},
  ...options,
});

const consumeCompletion = (stream, callbacks = {}) => callCompletionApi({
  api: "/synthetic-generation-test",
  prompt: "Synthetic completion",
  body: {},
  streamProtocol: "text",
  setCompletion: () => {},
  setLoading: () => {},
  setError: () => {},
  setAbortController: () => {},
  fetch: async () => new Response(stream),
  ...callbacks,
});

test("SDK completion client cannot report success before atomic persistence", async () => {
  let beginSave;
  let confirmSave;
  const saving = new Promise((resolve) => { beginSave = resolve; });
  const saved = new Promise((resolve) => { confirmSave = resolve; });
  let finishes = 0;
  const result = await open([candidate(mock(parts("synthetic letter")))], {
    onFinish: async () => { beginSave(); await saved; },
  });
  const consuming = consumeCompletion(result.stream, { onFinish: () => { finishes++; } });
  await saving;
  assert.equal(finishes, 0);
  confirmSave();
  assert.equal(await consuming, "synthetic letter");
  assert.equal(finishes, 1);
});

test("SDK completion client reports save failure instead of successful completion", async () => {
  const failure = new Error("Synthetic atomic save failed");
  let finishes = 0;
  const errors = [];
  const result = await open([candidate(mock(parts("synthetic letter")))], {
    onFinish: async () => { throw failure; },
  });
  await consumeCompletion(result.stream, {
    onFinish: () => { finishes++; },
    onError: (error) => { errors.push(error); },
  });
  assert.equal(finishes, 0);
  assert.deepEqual(errors, [failure]);
});

test("real AI SDK 7 fullStream preserves multilingual text and completion", async () => {
  const text = "¡Hola! Candidature française — experiência em português 🌎";
  const saves = [];
  const result = await open([candidate(mock(parts(text)))], {
    onFinish: async (value) => { saves.push(value); },
  });
  assert.equal(await new Response(result.stream).text(), text);
  assert.deepEqual(saves, [text]);
});

test("SDK error parts retain 429 status and skip every exhausted provider candidate", async () => {
  const quotaError = Object.assign(new Error("Synthetic quota failure"), { statusCode: 429 });
  const badModel = mock([{ type: "error", error: quotaError }]);
  const skippedModel = mock(parts("must not run"));
  const goodModel = mock(parts("fallback result"));
  const errors = [];
  const result = await open([
    candidate(badModel, "openrouter", "bad"),
    candidate(skippedModel, "openrouter", "skip"),
    candidate(goodModel, "google", "good"),
  ], { onCandidateError: (_, error) => errors.push(error) });
  assert.equal(await new Response(result.stream).text(), "fallback result");
  assert.equal(skippedModel.doStreamCalls.length, 0);
  assert.equal(goodModel.doStreamCalls.length, 1);
  assert.equal(errors.length, 1);
  assert.equal(errors[0], quotaError);
});

test("SDK startup exceptions also reach fallback without hiding their status", async () => {
  const forbidden = Object.assign(new Error("Synthetic access restriction"), { statusCode: 403 });
  const model = new MockLanguageModelV4({ doStream: async () => { throw forbidden; } });
  const skipped = mock(parts("must not run"));
  const result = await open([
    candidate(model, "groq"), candidate(skipped, "groq"), candidate(mock(parts("works"))),
  ]);
  assert.equal(await new Response(result.stream).text(), "works");
  assert.equal(skipped.doStreamCalls.length, 0);
});

test("SDK midstream error must not save or mix a fallback into partial output", async () => {
  const failure = new Error("Synthetic transport error");
  const badParts = parts("partial letter").slice(0, 3);
  badParts.push({ type: "error", error: failure });
  const fallback = mock(parts("must not run"));
  let saves = 0;
  const result = await open([candidate(mock(badParts)), candidate(fallback)], {
    onFinish: async () => { saves++; },
  });
  await assert.rejects(new Response(result.stream).text(), (error) => error === failure);
  assert.equal(saves, 0);
  assert.equal(fallback.doStreamCalls.length, 0);
});

for (const finish of ["length", "content-filter", "error", "tool-calls"]) {
  test(`SDK finish reason ${finish} cannot turn an incomplete letter into success`, async () => {
    let saves = 0;
    const result = await open([candidate(mock(parts("partial letter", finish)))], {
      onFinish: async () => { saves++; },
    });
    await assert.rejects(new Response(result.stream).text(), /did not finish normally/);
    assert.equal(saves, 0);
  });
}

test("consumer cancellation reaches the real SDK provider abort signal", { timeout: 2000 }, async () => {
  let providerSignal;
  let notifyAbort;
  const providerAborted = new Promise((resolve) => { notifyAbort = resolve; });
  let saves = 0;
  const model = new MockLanguageModelV4({
    doStream: async ({ abortSignal }) => {
      providerSignal = abortSignal;
      return { stream: new ReadableStream({
        start(controller) {
          for (const item of parts("first").slice(0, 3)) controller.enqueue(item);
          abortSignal.addEventListener("abort", () => {
            controller.error(abortSignal.reason);
            notifyAbort();
          }, { once: true });
        },
      }) };
    },
  });
  const result = await open([candidate(model)], { onFinish: async () => { saves++; } });
  const reader = result.stream.getReader();
  assert.equal(new TextDecoder().decode((await reader.read()).value), "first");
  await reader.cancel("user stopped");
  // pipeThrough propagates cancellation asynchronously to the upstream source.
  await providerAborted;
  assert.equal(providerSignal.aborted, true);
  assert.equal(saves, 0);
});

test("probe timeout cancels even a producer that ignores abort and moves to fallback", async () => {
  let firstSignal;
  const stalled = new MockLanguageModelV4({
    doStream: async ({ abortSignal }) => {
      firstSignal = abortSignal;
      return { stream: new ReadableStream({ start() {} }) };
    },
  });
  const result = await open([candidate(stalled), candidate(mock(parts("next")))], { connectTimeoutMs: 20 });
  assert.equal(firstSignal.aborted, true);
  assert.equal(await new Response(result.stream).text(), "next");
});
