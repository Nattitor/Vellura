import test from "node:test";
import assert from "node:assert/strict";
import { ModelCatalogCache, normalizeProviderModels, readModelListResponse, selectStandardModels } from "../utils/model-discovery.ts";
import { normalizeCustomBaseURL, normalizeManualModelIds, validateCustomAPIConfig, publicCustomAPIConfig } from "../utils/custom-api-config.ts";

const model = (id, provider = "google", extra = {}) => ({ id, name: id, provider, description: "", isFree: true, ...extra });
const google = (id, extra = {}) => ({ name: `models/${id}`, supportedGenerationMethods: ["generateContent"], ...extra });

test("fresh discovery replaces seeds and retains provider-scoped metadata only", () => {
  const seeds = [model("retired"), model("kept"), model("new", "openai")];
  const result = normalizeProviderModels("google", { models: [google("kept"), google("new")] }, seeds);
  assert.deepEqual(result.map((m) => m.id), ["kept", "new"]);
  assert.equal(result.find((m) => m.id === "kept").platformAvailable, true);
  assert.equal(result.find((m) => m.id === "new").platformAvailable, false);
});

test("capabilities, lifecycle and non-chat exclusions; instruct chat models remain eligible", () => {
  const result = normalizeProviderModels("google", { models: [google("text"), google("embed", { supportedGenerationMethods: ["embedContent"] }), google("retired", { lifecycle: "retired" }), google("old", { retires_at: "2020-01-01" }), google("image-maker"), google("audio"), google("offline", { active: false })] }, []);
  assert.deepEqual(result.map((m) => m.id), ["text"]);
  const compatible = normalizeProviderModels("custom", { data: [{ id: "org/llama-instruct" }, { id: "not-text", output_modalities: ["image"] }, { id: "no-text-input", input_modalities: ["audio"] }] }, []);
  assert.deepEqual(compatible.map((m) => m.id), ["org/llama-instruct"]);
});

test("OpenRouter free requires all advertised charges zero; platform also requires a free route", () => {
  const zero = { prompt: "0", completion: "0", request: "0" };
  const result = normalizeProviderModels("openrouter", { data: [
    { id: "genuine:free", pricing: zero }, { id: "temporary-zero", pricing: zero },
    { id: "unverified:free" }, { id: "paid:free", pricing: { ...zero, completion: "0.00001" } },
    { id: "search:free", pricing: { ...zero, web_search: "0.01" } },
    { id: "conditional:free", pricing: { ...zero, overrides: [{ prompt: "1" }] } },
    { id: "unknown:free", pricing: { prompt: "", completion: "0" } },
  ] }, []);
  const byId = Object.fromEntries(result.map((m) => [m.id, m]));
  assert.equal(byId["genuine:free"].platformAvailable, true);
  assert.equal(byId["temporary-zero"].isFree, true);
  assert.equal(byId["temporary-zero"].platformAvailable, false);
  for (const id of ["unverified:free", "paid:free", "search:free", "conditional:free", "unknown:free"]) assert.equal(byId[id].isFree, false, id);
});

test("malformed lists reject; legitimate empty/no-text lists stay empty", () => {
  for (const payload of [{}, { data: {} }, { data: [null, { nope: "x" }] }, { data: [{ id: "unsafe\nheader" }] }]) assert.throws(() => normalizeProviderModels("openai", payload, []));
  assert.deepEqual(normalizeProviderModels("openai", { data: [] }, [model("fallback")]), []);
  assert.deepEqual(normalizeProviderModels("openai", { data: [{ id: "embedding-only" }] }, []), []);
  assert.throws(() => normalizeProviderModels("google", { models: [{ name: "models/missing-methods" }] }, []));
});

test("list reader rejects errors, bad JSON and oversized metadata without retaining raw errors", async () => {
  assert.deepEqual(await readModelListResponse(Response.json({ data: [] })), { data: [] });
  await assert.rejects(readModelListResponse(new Response("private provider detail", { status: 401 })), /401/);
  await assert.rejects(readModelListResponse(new Response("not-json")));
  await assert.rejects(readModelListResponse(new Response("{}", { headers: { "content-length": String(5 * 1024 * 1024) } })), /large/);
  await assert.rejects(readModelListResponse(new Response(new Uint8Array(4 * 1024 * 1024 + 1))), /large/);
});

test("cache deduplicates, honors TTL/refresh cooldown and replaces retired IDs", async () => {
  let time = 0, calls = 0;
  const cache = new ModelCatalogCache({ now: () => time, ttl: 100, retryDelay: 10 });
  let release;
  const load = () => { calls++; return new Promise((resolve) => { release = resolve; }); };
  const a = cache.get("user:key", load, []), b = cache.get("user:key", load, [], true);
  await Promise.resolve();
  release([model("old")]);
  assert.equal((await a).source, "live"); await b; assert.equal(calls, 1);
  const newer = async () => { calls++; return [model("new")]; };
  time = 5; await cache.get("user:key", newer, [], true); assert.equal(calls, 1);
  time = 20; await cache.get("user:key", newer, []); assert.equal(calls, 1);
  const refreshed = await cache.get("user:key", newer, [], true);
  assert.deepEqual(refreshed.models.map((m) => m.id), ["new"]); assert.equal(calls, 2);
  time = 121; await cache.get("user:key", newer, []); assert.equal(calls, 3);
});

test("failed refresh retains last good list; valid empty list never resurrects fallback", async () => {
  let time = 0;
  const cache = new ModelCatalogCache({ now: () => time, ttl: 10, retryDelay: 1 });
  await cache.get("a", async () => [model("good")], [model("fallback")]);
  time = 11;
  const failed = await cache.get("a", async () => { throw new Error("Bearer private-secret"); }, []);
  assert.equal(failed.source, "stale"); assert.equal(failed.models[0].id, "good"); assert.equal(failed.updatedAt, new Date(0).toISOString());
  assert.ok(!JSON.stringify(failed).includes("private-secret"));
  time = 13;
  assert.deepEqual((await cache.get("a", async () => [], [model("fallback")])).models, []);
  time = 24;
  const emptyStale = await cache.get("a", async () => { throw new Error(); }, [model("fallback")]);
  assert.equal(emptyStale.source, "stale"); assert.deepEqual(emptyStale.models, []);
});

test("synchronous loader errors are retryable; users/credentials are isolated; cache is bounded", async () => {
  let time = 0;
  const cache = new ModelCatalogCache({ now: () => time, retryDelay: 1, maxEntries: 2 });
  assert.equal((await cache.get("first", () => { throw new Error("sync"); }, [model("seed")])).source, "fallback");
  time = 2;
  assert.equal((await cache.get("first", async () => [model("fixed")], [])).source, "live");
  await cache.get("second", async () => [model("other-user")], []);
  await cache.get("third", async () => [], []);
  assert.equal((await cache.get("first", async () => [model("reloaded")], [])).models[0].id, "reloaded");
  assert.equal((await cache.get("second", async () => [model("isolated")], [])).models[0].id, "isolated");
});

test("standard cascade is bounded, platform-only, Google-first and preference-aware", () => {
  const result = selectStandardModels([
    model("paid", "groq", { isFree: true, platformAvailable: false }),
    model("fast", "groq", { recommendedFor: "speed" }),
    model("reason", "groq", { recommendedFor: "reasoning" }),
    model("google"),
    model("router:free", "openrouter"),
    model("own", "custom"),
  ], "reasoning");
  assert.deepEqual(result.map((m) => m.id), ["google", "reason", "fast", "router:free"]);
});

test("dynamic Google and Groq discovery admits new free-tier text models without seed edits", () => {
  const googleLive = normalizeProviderModels("google", {
    models: [
      google("gemini-4-hydrogen"),
      google("gemini-4.5-flash"),
      google("gemini-4-neon"),
      google("gemini-3.5-pro"),
      google("gemini-2.0-flash"),
      google("gemma-4-27b-it"),
    ],
  }, []);
  const byGoogleId = Object.fromEntries(googleLive.map((m) => [m.id, m]));
  assert.equal(byGoogleId["gemini-4-hydrogen"].platformAvailable, true);
  assert.equal(byGoogleId["gemini-4.5-flash"].platformAvailable, true);
  assert.equal(byGoogleId["gemma-4-27b-it"].platformAvailable, true);
  assert.equal(byGoogleId["gemini-4-neon"].platformAvailable, false);
  assert.equal(byGoogleId["gemini-3.5-pro"].platformAvailable, false);
  assert.equal(byGoogleId["gemini-2.0-flash"], undefined);

  const groqLive = normalizeProviderModels("groq", {
    data: [
      { id: "llama-3.3-70b-versatile" },
      { id: "qwen/qwen4-32b" },
      { id: "compound-beta" },
      { id: "whisper-large-v3" },
    ],
  }, []);
  const byGroqId = Object.fromEntries(groqLive.map((m) => [m.id, m]));
  assert.equal(byGroqId["llama-3.3-70b-versatile"].platformAvailable, true);
  assert.equal(byGroqId["qwen/qwen4-32b"].platformAvailable, true);
  assert.equal(byGroqId["compound-beta"].platformAvailable, false);
  assert.equal(byGroqId["whisper-large-v3"], undefined);
});

test("custom configuration canonicalizes and bounds URLs, models and secrets", () => {
  assert.equal(normalizeCustomBaseURL("https://API.EXAMPLE.COM/v1///"), "https://api.example.com/v1");
  for (const url of ["http://api.example.com/v1", "https://localhost/v1", "https://node.internal/v1", "https://127.0.0.1", "https://2130706433", "https://[::1]", "https://user:secret@api.example.com", "https://api.example.com?key=x", "https://api.example.com/#x", "https://api.example.com\\@localhost"]) assert.throws(() => normalizeCustomBaseURL(url), url);
  assert.deepEqual(normalizeManualModelIds("org/model, org/model\nsecond"), ["org/model", "second"]);
  assert.throws(() => normalizeManualModelIds(Array(51).fill("model")));
  assert.throws(() => normalizeManualModelIds("model with spaces"));
  assert.throws(() => validateCustomAPIConfig({ baseURL: "https://api.example.com", apiKey: "key\r\ninjected" }));
  const config = validateCustomAPIConfig({ baseURL: "https://api.example.com/v1/", apiKey: "user-only-secret", modelIds: "private-id" });
  assert.deepEqual(publicCustomAPIConfig(config), { baseURL: "https://api.example.com/v1", modelIds: ["private-id"] });
  assert.ok(!JSON.stringify(publicCustomAPIConfig(config)).includes(config.apiKey));
});

test("standard selection prefers stable Google Flash, openrouter/free, and respects health cooldown", async () => {
  const { ModelHealthTracker } = await import("../utils/model-discovery.ts");
  const health = new ModelHealthTracker(() => 1000);
  const catalog = [
    model("gemini-3.5-flash-preview", "google", { recommendedFor: "speed", badge: "Free Tier" }),
    model("gemini-4-hydrogen", "google", { recommendedFor: "speed", badge: "Default Speed" }),
    model("z-ai/glm-5.2:free", "openrouter", { recommendedFor: "speed", badge: "Free Tier" }),
    model("openrouter/free", "openrouter", { recommendedFor: "speed", badge: "Free Tier" }),
  ];
  const initial = selectStandardModels(catalog, "speed", { health });
  assert.equal(initial[0].id, "gemini-4-hydrogen");
  assert.equal(initial.filter((m) => m.provider === "openrouter")[0].id, "openrouter/free");

  health.recordFailure("google", "gemini-4-hydrogen", 404);
  const degraded = selectStandardModels(catalog, "speed", { health });
  assert.equal(degraded[0].id, "gemini-3.5-flash-preview");
  assert.equal(degraded.at(-1).id, "gemini-4-hydrogen");

  const overridden = selectStandardModels(catalog, "speed", {
    health: new ModelHealthTracker(() => 1000),
    envOverrides: "openrouter:openrouter/free,google:gemini-4-hydrogen",
  });
  assert.equal(overridden[0].id, "openrouter/free");
});

test("getModelDisplayInfo avoids substring collisions and preserves Fallback tag", async () => {
  const { getModelDisplayInfo } = await import("../utils/model-display.ts");
  assert.notEqual(getModelDisplayInfo("company/prod-llm").label, "Gemini Pro");
  assert.notEqual(getModelDisplayInfo("upstage/solar-10.7b").label, "Gemini 3.7 Flash");
  assert.notEqual(getModelDisplayInfo("qwen/qwen3-next-80b").label, "Qwen 3 32B");
  assert.equal(getModelDisplayInfo("gemini-3.7-flash (Fallback)").label, "Gemini 3.7 Flash (Fallback)");
  assert.equal(getModelDisplayInfo("gemini-4-hydrogen").label, "Gemini 4 Flash");
});
