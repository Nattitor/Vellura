import test from "node:test";
import assert from "node:assert/strict";
import { importTypeScript } from "./import-typescript.mjs";
const { DocumentAutosaveQueue } = await importTypeScript("utils/document-autosave-queue.ts");
const identity = { id: "doc-1", revision: 1, content: "base", outputLanguage: "English" };
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const success = (input) => ({ success: true, documentId: input.documentId, revision: input.expectedRevision + 1, content: input.content, outputLanguage: input.outputLanguage });

test("serializes requests and coalesces edits while saving without overwriting the newer draft", async () => {
  const first = deferred(); const calls = []; const saved = [];
  const queue = new DocumentAutosaveQueue(async input => { calls.push(input); return calls.length === 1 ? first.promise : success(input); }, identity, "one");
  queue.onSaved = value => saved.push(value);
  queue.update(identity, "one", true);
  const pending = queue.flush();
  await Promise.resolve();
  queue.update(identity, "two", true);
  queue.update(identity, "three", true);
  assert.equal(calls.length, 1);
  first.resolve(success(calls[0]));
  assert.equal(await pending, true);
  assert.deepEqual(calls.map(c => [c.content, c.expectedRevision]), [["one", 1], ["three", 2]]);
  assert.deepEqual(saved.map(c => c.content), ["one", "three"]);
  assert.equal(queue.getSnapshot().currentRevision, 3);
  assert.equal(queue.getSnapshot().status, "saved");
});

test("conflict preserves the draft and blocks retry without silently rebasing", async () => {
  let calls = 0;
  const queue = new DocumentAutosaveQueue(async () => { calls++; return { error: "Conflict", code: "CONFLICT" }; }, identity, "draft");
  queue.update(identity, "draft", true);
  assert.equal(await queue.flush(), false);
  queue.update(identity, "newer draft", true);
  assert.equal(await queue.retry(), false);
  assert.equal(calls, 1);
  assert.equal(queue.getSnapshot().status, "conflict");
  assert.equal(queue.getSnapshot().dirty, true);
  assert.equal(queue.getSnapshot().currentRevision, 1);
});

test("thrown network errors pause until explicit retry and retry uses latest content", async () => {
  const calls = [];
  const queue = new DocumentAutosaveQueue(async input => { calls.push(input); if (calls.length === 1) throw new Error("offline"); return success(input); }, identity, "draft");
  queue.update(identity, "draft", true);
  assert.equal(await queue.flush(), false);
  queue.update(identity, "latest", true);
  assert.equal(calls.length, 1);
  assert.equal(queue.getSnapshot().status, "error");
  assert.equal(await queue.retry(), true);
  assert.deepEqual(calls.map(c => [c.content, c.expectedRevision]), [["draft", 1], ["latest", 1]]);
});

test("typed errors remain paused and local drafts are never called saved", async () => {
  let calls = 0;
  const queue = new DocumentAutosaveQueue(async () => { calls++; return { error: "No access", code: "AUTH" }; }, identity, "draft");
  queue.update(identity, "draft", true);
  assert.equal(await queue.flush(), false);
  queue.update(identity, "another edit", true);
  await Promise.resolve();
  assert.equal(calls, 1);
  const local = new DocumentAutosaveQueue(async () => assert.fail(), null, "partial");
  local.update(null, "partial", true);
  assert.equal(local.getSnapshot().status, "local");
  assert.equal(await local.flush(), false);
});

test("switching to a dirty document reschedules after the old request settles", async () => {
  const first = deferred(); const nextSave = deferred(); const calls = [];
  const queue = new DocumentAutosaveQueue(input => { calls.push(input); return calls.length === 1 ? first.promise : nextSave.promise; }, identity, "draft", 0);
  queue.update(identity, "draft", true);
  const pending = queue.flush(); await Promise.resolve();
  const next = { ...identity, id: "doc-2", revision: 7, content: "other" };
  queue.update(next, "edited other", true);
  first.resolve(success(calls[0]));
  assert.equal(await pending, false);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(calls.length, 2);
  assert.deepEqual([calls[1].documentId, calls[1].content, calls[1].expectedRevision], ["doc-2", "edited other", 7]);
  nextSave.resolve(success(calls[1]));
  assert.equal(await queue.flush(), true);
});

test("suspend cancels debounce timers and prevents new writes after an in-flight save", async () => {
  const first = deferred(); const calls = [];
  const queue = new DocumentAutosaveQueue(input => { calls.push(input); return first.promise; }, identity, "one", 0);
  queue.update(identity, "one", true);
  const pending = queue.flush(); await Promise.resolve();
  queue.update(identity, "two", true);
  queue.suspend();
  first.resolve(success(calls[0]));
  assert.equal(await pending, false);
  assert.equal(calls.length, 1);
  assert.equal(queue.getSnapshot().status, "local");
  assert.equal(queue.getSnapshot().dirty, true);
  const timerQueue = new DocumentAutosaveQueue(() => assert.fail("cancelled debounce must not save"), identity, "draft", 0);
  timerQueue.update(identity, "draft", true);
  timerQueue.suspend();
  await new Promise(resolve => setTimeout(resolve, 10));
});

test("document identity switches ignore an older in-flight completion", async () => {
  const request = deferred(); const saved = [];
  const queue = new DocumentAutosaveQueue(() => request.promise, identity, "draft");
  queue.onSaved = value => saved.push(value);
  queue.update(identity, "draft", true);
  const pending = queue.flush(); await Promise.resolve();
  const next = { ...identity, id: "doc-2", revision: 7, content: "other" };
  queue.update(next, "other", true);
  request.resolve({ success: true, documentId: identity.id, revision: 2, content: "draft", outputLanguage: "English" });
  assert.equal(await pending, false);
  assert.equal(queue.getSnapshot().currentRevision, 7);
  assert.equal(saved.length, 0);
});

test("flushOnUnmount flushes pending dirty edits before suspending the queue", async () => {
  const calls = [];
  const queue = new DocumentAutosaveQueue(async (input) => {
    calls.push(input);
    return success(input);
  }, identity, "draft", 10_000);
  queue.update(identity, "edited before nav", true);
  assert.equal(calls.length, 0);
  queue.flushOnUnmount();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].content, "edited before nav");
  assert.equal(calls[0].expectedRevision, 1);
  queue.update(identity, "after unmount", true);
  await Promise.resolve();
  assert.equal(calls.length, 1);
});
