import test from "node:test";
import assert from "node:assert/strict";
import { importTypeScript } from "./import-typescript.mjs";

const { getModelCatalog } = await importTypeScript("utils/model-catalog.ts");
const customTransportStub = 'export const createCustomAPIFetch = (baseURL) => (input, init) => globalThis.__customCatalogFetch(input, init, baseURL);';
const { resolveAIModel } = await importTypeScript("utils/ai-providers.ts", { "./custom-api-transport": customTransportStub });
const entry = (id, provider, platformAvailable = false) => ({ id, provider, name: id, description: "", isFree: false, platformAvailable });

// Each test restores globals. The server catalog's credential/user-scoped keys
// deliberately differ so a prior cache hit cannot fake pagination coverage.
test("Google discovery paginates with key header, strips models/ and never returns credentials", async () => {
  const original = globalThis.fetch; const calls = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(input); calls.push({ url: url.href, key: init.headers["x-goog-api-key"] });
    return Response.json({ models: [{ name: `models/${url.searchParams.has("pageToken") ? "second" : "first"}`, supportedGenerationMethods: ["generateContent"] }], ...(calls.length === 1 ? { nextPageToken: "next-page" } : {}) });
  };
  try {
    const catalog = await getModelCatalog({ userId: "pagination-google", userKeys: { google: "test-user-google-secret" }, onlyProviders: ["google"] });
    assert.equal(calls.length, 2); assert.ok(calls[1].url.includes("pageToken=next-page"));
    assert.equal(calls[0].key, "test-user-google-secret"); assert.ok(!calls[0].url.includes("secret"));
    assert.deepEqual(catalog.models.map((m) => m.id), ["first", "second"]);
    assert.equal(catalog.providers.google.source, "live"); assert.ok(!JSON.stringify(catalog).includes("secret"));
  } finally { globalThis.fetch = original; }
});

test("Anthropic cursors use after_id and complete discovery replaces seed IDs", async () => {
  const original = globalThis.fetch; const urls = [];
  globalThis.fetch = async (input, init) => {
    urls.push(String(input)); assert.equal(init.headers["x-api-key"], "test-anthropic-secret");
    return Response.json({ data: [{ id: urls.length === 1 ? "claude-new" : "claude-other" }], has_more: urls.length === 1, last_id: "claude-new" });
  };
  try {
    const catalog = await getModelCatalog({ userId: "anthropic-paging", userKeys: { anthropic: "test-anthropic-secret" }, onlyProviders: ["anthropic"] });
    assert.equal(urls.length, 2); assert.ok(urls[1].includes("after_id=claude-new"));
    assert.deepEqual(catalog.models.map((m) => m.id), ["claude-new", "claude-other"]);
  } finally { globalThis.fetch = original; }
});

test("OpenRouter never follows provider-controlled pagination hosts", async () => {
  const original = globalThis.fetch; const urls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(input); urls.push(url);
    return Response.json({ data: [{ id: `model-${urls.length}:free`, pricing: { prompt: "0", completion: "0" } }], links: { next: urls.length === 1 ? "https://attacker.invalid/leak?offset=500" : null } });
  };
  try {
    const catalog = await getModelCatalog({ userId: "router-paging", userKeys: { openrouter: "router-pagination-secret" }, onlyProviders: ["openrouter"] });
    assert.equal(urls.length, 2); assert.equal(urls[1].origin, "https://openrouter.ai"); assert.equal(urls[1].searchParams.get("offset"), "1");
    assert.equal(catalog.models.length, 2);
  } finally { globalThis.fetch = original; }
});

test("repeated cursors fail closed without caching a partial model list", async () => {
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ data: [{ id: "partial-must-not-publish" }], has_more: true, last_id: "same" }); };
  try {
    const result = await getModelCatalog({ userId: "repeated-cursor", userKeys: { openai: "repeat-test-key" }, onlyProviders: ["openai"] });
    assert.equal(calls, 2); assert.equal(result.providers.openai.source, "fallback"); assert.ok(!result.models.some((m) => m.id === "partial-must-not-publish"));
  } finally { globalThis.fetch = original; }
});

test("paid discovery never borrows admin keys; user credentials and scopes remain separate", async () => {
  const original = globalThis.fetch, saved = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "admin-key-must-not-be-used"; let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ data: [] }); };
  try {
    const missing = await getModelCatalog({ userId: "no-own-key", userKeys: {}, onlyProviders: ["openai"] });
    assert.equal(calls, 0); assert.equal(missing.providers.openai.source, "unconfigured");
    const configured = await getModelCatalog({ userId: "own-key", userKeys: { openai: "user-key" }, onlyProviders: ["openai"] });
    assert.equal(calls, 1); assert.deepEqual(configured.models, []);
  } finally { globalThis.fetch = original; if (saved === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = saved; }
});

test("resolver rejects retired/provider-colliding models and paid platform funding", () => {
  const models = [entry("same", "openai"), entry("paid:free", "openrouter"), entry("custom", "custom")];
  assert.throws(() => resolveAIModel({ providerId: "google", modelId: "same", models }), /no longer/);
  assert.throws(() => resolveAIModel({ providerId: "openai", modelId: "retired", models, userKeys: { openai: "own" } }), /no longer/);
  assert.throws(() => resolveAIModel({ providerId: "openrouter", modelId: "paid:free", models }), /own API key/);
  assert.throws(() => resolveAIModel({ providerId: "custom", modelId: "custom", models }), /own API key/);
  assert.equal(resolveAIModel({ providerId: "openai", modelId: "same", models, userKeys: { openai: "own" } }).model.modelId, "same");
});

test("compatible providers and custom use Chat Completions; OpenAI retains Responses", async () => {
  const original = globalThis.fetch;
  const customKey = JSON.stringify({ baseURL: "https://api.example.com/v1", apiKey: "own-custom-key", modelIds: ["selected"] });
  try {
    for (const provider of ["deepseek", "openrouter", "groq", "custom"]) {
      let requestURL = "", authorization = "", payload;
      const mockFetch = async (input, init) => {
        requestURL = String(input); authorization = new Headers(init.headers).get("authorization"); payload = JSON.parse(init.body);
        return Response.json({ id: "test", object: "chat.completion", created: 1, model: "selected", choices: [{ index: 0, message: { role: "assistant", content: "test letter" }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 } });
      };
      globalThis.fetch = mockFetch; globalThis.__customCatalogFetch = mockFetch;
      const { model } = resolveAIModel({ providerId: provider, modelId: "selected", models: [entry("selected", provider)], userKeys: { [provider]: provider === "custom" ? customKey : "own-provider-key" } });
      const response = await model.doGenerate({ prompt: [{ role: "user", content: [{ type: "text", text: "test prompt" }] }] });
      assert.ok(requestURL.endsWith("/chat/completions"), provider); assert.equal(payload.model, "selected");
      assert.equal(authorization, provider === "custom" ? "Bearer own-custom-key" : "Bearer own-provider-key");
      assert.equal(response.content[0].text, "test letter");
    }
    const resolved = resolveAIModel({ providerId: "openai", modelId: "new-model", models: [entry("new-model", "openai")], userKeys: { openai: "own" } });
    assert.ok(resolved.model.provider.includes("responses"));
  } finally { globalThis.fetch = original; delete globalThis.__customCatalogFetch; }
});
