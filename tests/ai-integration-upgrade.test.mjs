import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { importTypeScript } from "./import-typescript.mjs";

const vertexModule = await importTypeScript("utils/vertex-config.ts");
const { getModelCatalog, invalidateProviderCatalog } = await importTypeScript("utils/model-catalog.ts");
const { resolveAIModel } = await importTypeScript("utils/ai-providers.ts");
const { supportsTemperature, getPlatformProviderOrder, parsePlatformModelOverrides, ModelHealthTracker } = await importTypeScript("utils/model-health.ts");
const { generationTextStream, openGenerationStream } = await importTypeScript("utils/generation-stream.ts");
const { parseStoredUserKeys, encryptUserKeys } = await importTypeScript("utils/byok.ts");
const actions = await importTypeScript("app/actions/profile.ts", {
  "next/cache": "export const revalidatePath = () => {};",
  "@/utils/supabase/server": "export const createClient = async () => globalThis.__vertexSettingsClient;",
});

const { privateKey: ephemeralTestPem } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

const sampleServiceAccountJson = JSON.stringify({
  type: "service_account",
  project_id: "vellura-demo-prod",
  client_email: "vertex-bot@vellura-demo-prod.iam.gserviceaccount.com",
  private_key: ephemeralTestPem,
  token_uri: "https://evil.invalid/must-be-ignored",
});

test("Vertex AI validates Express and Service Account configs, rejects host injection, and redacts secrets", () => {
  const express = vertexModule.validateVertexConfig({
    mode: "express",
    apiKey: "AQ.test-express-key",
    modelIds: "gemini-4-hydrogen",
  });
  assert.equal(express.mode, "express");
  assert.equal(vertexModule.getVertexBaseURL(express), "https://aiplatform.googleapis.com/v1/publishers/google");
  assert.deepEqual(vertexModule.publicVertexConfig(express), { mode: "express", modelIds: ["gemini-4-hydrogen"] });
  assert.ok(!JSON.stringify(vertexModule.publicVertexConfig(express)).includes("AQ.test-express-key"));

  const sa = vertexModule.validateVertexConfig({
    mode: "service_account",
    serviceAccountJson: sampleServiceAccountJson,
    location: "us-central1",
    modelIds: "",
  });
  assert.equal(sa.mode, "service_account");
  assert.equal(sa.projectId, "vellura-demo-prod");
  assert.equal(sa.location, "us-central1");
  assert.equal(
    vertexModule.getVertexBaseURL(sa),
    "https://us-central1-aiplatform.googleapis.com/v1/projects/vellura-demo-prod/locations/us-central1/publishers/google"
  );
  const pubSa = vertexModule.publicVertexConfig(sa);
  assert.equal(pubSa.clientEmail, "vertex-bot@vellura-demo-prod.iam.gserviceaccount.com");
  assert.ok(!JSON.stringify(pubSa).includes("BEGIN PRIVATE KEY"));

  // Global endpoint omits region host prefix
  const saGlobal = vertexModule.validateVertexConfig({
    mode: "service_account",
    serviceAccountJson: sampleServiceAccountJson,
    location: "global",
  });
  assert.equal(
    vertexModule.getVertexBaseURL(saGlobal),
    "https://aiplatform.googleapis.com/v1/projects/vellura-demo-prod/locations/global/publishers/google"
  );

  // Reject malformed project/location injection attempts
  assert.throws(() => vertexModule.normalizeVertexProjectId("bad/project/id"));
  assert.throws(() => vertexModule.normalizeVertexLocation("us-central1.attacker.com"));
  assert.throws(() => vertexModule.normalizeVertexLocation("../global"));
});

test("Vertex AI Service Account exchanges RS256 JWT strictly with Google OAuth2 endpoint and caches token", async () => {
  vertexModule.clearVertexTokenCache();
  const sa = vertexModule.validateVertexConfig({
    mode: "service_account",
    serviceAccountJson: sampleServiceAccountJson,
    location: "us-central1",
  });
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url: String(url), method: init.method, body: String(init.body) });
    return Response.json({ access_token: "ya29.test-vertex-token", expires_in: 3600 });
  };

  const t1 = await vertexModule.getVertexAccessToken(sa, { fetchImpl: mockFetch, now: () => 10_000 });
  const t2 = await vertexModule.getVertexAccessToken(sa, { fetchImpl: mockFetch, now: () => 20_000 });
  assert.equal(t1, "ya29.test-vertex-token");
  assert.equal(t2, "ya29.test-vertex-token");
  assert.equal(calls.length, 1);
  // Hardcoded Google OAuth endpoint; ignores malicious token_uri in JSON
  assert.equal(calls[0].url, "https://oauth2.googleapis.com/token");
  assert.ok(calls[0].body.includes("grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer"));

  // Verify OAuth fetch wrapper replaces x-goog-api-key with Authorization Bearer
  let capturedHeaders;
  const wrapped = vertexModule.createVertexOAuthFetch(sa, async (url, init) => {
    if (String(url) === "https://oauth2.googleapis.com/token") {
      return Response.json({ access_token: "ya29.test-vertex-token", expires_in: 3600 });
    }
    capturedHeaders = new Headers(init.headers);
    return Response.json({ ok: true });
  });
  await wrapped("https://us-central1-aiplatform.googleapis.com/v1/test", {
    headers: { "x-goog-api-key": "vertex-oauth" },
  });
  assert.equal(capturedHeaders.get("x-goog-api-key"), null);
  assert.equal(capturedHeaders.get("authorization"), "Bearer ya29.test-vertex-token");
});

test("Vertex AI server action encrypts Express & Service Account configs and protects against target changes", async () => {
  const originalKey = process.env.BYOK_ENCRYPTION_KEY;
  process.env.BYOK_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  const state = { stored: encryptUserKeys({ google: "keep-google" }), writes: 0 };
  globalThis.__vertexSettingsClient = {
    auth: { getUser: async () => ({ data: { user: { id: "vertex-user" } }, error: null }) },
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: { byok_key: state.stored }, error: null }) }) }),
      update: (values) => ({ eq: async () => { state.writes++; state.stored = values.byok_key; return { error: null }; } }),
    }),
  };

  try {
    const savedExpress = await actions.updateVertexProvider({
      mode: "express",
      apiKey: "AQ.secret-express",
      modelIds: "gemini-4-hydrogen",
    });
    assert.equal(savedExpress.success, true);
    assert.ok(!state.stored.includes("AQ.secret-express"));
    let stored = parseStoredUserKeys(state.stored, true);
    assert.equal(stored.google, "keep-google");
    assert.equal(JSON.parse(stored.vertex).mode, "express");

    // Save Service Account JSON
    const savedSa = await actions.updateVertexProvider({
      mode: "service_account",
      serviceAccountJson: sampleServiceAccountJson,
      location: "us-central1",
      modelIds: "",
    });
    assert.equal(savedSa.success, true);
    stored = parseStoredUserKeys(state.stored, true);
    assert.equal(JSON.parse(stored.vertex).mode, "service_account");
    assert.equal(JSON.parse(stored.vertex).projectId, "vellura-demo-prod");

    // Updating modelIds on identical project + location reuses stored credentials
    const reuseOk = await actions.updateVertexProvider({
      mode: "service_account",
      projectId: "vellura-demo-prod",
      location: "us-central1",
      serviceAccountJson: "",
      modelIds: "gemini-4-neon",
    });
    assert.equal(reuseOk.success, true);

    // Changing location without re-entering credentials fails closed
    const changedLoc = await actions.updateVertexProvider({
      mode: "service_account",
      projectId: "vellura-demo-prod",
      location: "europe-west4",
      serviceAccountJson: "",
      modelIds: "gemini-4-neon",
    });
    assert.ok(changedLoc.error);
  } finally {
    delete globalThis.__vertexSettingsClient;
    if (originalKey === undefined) delete process.env.BYOK_ENCRYPTION_KEY;
    else process.env.BYOK_ENCRYPTION_KEY = originalKey;
  }
});

test("NVIDIA NIM, Mistral AI, and xAI Grok discover live models and resolve Chat Completions", async () => {
  const original = globalThis.fetch;
  try {
    for (const [provider, expectedHost] of [
      ["nvidia", "integrate.api.nvidia.com"],
      ["mistral", "api.mistral.ai"],
      ["xai", "api.x.ai"],
    ]) {
      const urls = [];
      globalThis.fetch = async (input, init) => {
        urls.push(String(input));
        assert.equal(new Headers(init.headers).get("authorization"), `Bearer key-${provider}`);
        return Response.json({ data: [{ id: `${provider}-live-model` }] });
      };
      const catalog = await getModelCatalog({
        userId: `discover-${provider}`,
        userKeys: { [provider]: `key-${provider}` },
        onlyProviders: [provider],
      });
      assert.equal(catalog.providers[provider].source, "live");
      assert.ok(urls[0].includes(expectedHost), provider);
      assert.deepEqual(catalog.models.map((m) => m.id), [`${provider}-live-model`]);

      const resolved = resolveAIModel({
        providerId: provider,
        modelId: `${provider}-live-model`,
        models: catalog.models,
        userKeys: { [provider]: `key-${provider}` },
      });
      assert.equal(resolved.modelName, `${provider}-live-model`);
    }
  } finally {
    globalThis.fetch = original;
  }
});

test("supportsTemperature gates Gemini 4, OpenAI reasoning, and DeepSeek reasoner cleanly", () => {
  assert.equal(supportsTemperature("google", "gemini-4-hydrogen"), false);
  assert.equal(supportsTemperature("vertex", "gemini-4-neon"), false);
  assert.equal(supportsTemperature("openai", "o3-mini"), false);
  assert.equal(supportsTemperature("openai", "gpt-5.6-luna-pro"), false);
  assert.equal(supportsTemperature("deepseek", "deepseek-reasoner"), false);

  assert.equal(supportsTemperature("google", "gemini-3.5-flash-lite"), true);
  assert.equal(supportsTemperature("openai", "gpt-4o"), true);
  assert.equal(supportsTemperature("anthropic", "claude-sonnet-4-5"), true);
  assert.equal(supportsTemperature("groq", "llama-3.3-70b-versatile"), true);
});

test("platform order defaults to Google-first and supports env overrides", () => {
  assert.deepEqual(getPlatformProviderOrder(undefined), ["google", "groq", "openrouter"]);
  assert.deepEqual(getPlatformProviderOrder("groq"), ["groq", "google", "openrouter"]);
  assert.deepEqual(getPlatformProviderOrder("invalid"), ["google", "groq", "openrouter"]);
  assert.deepEqual(
    parsePlatformModelOverrides("google:gemini-4-hydrogen, openrouter:openrouter/free, bad-entry"),
    [
      { provider: "google", id: "gemini-4-hydrogen" },
      { provider: "openrouter", id: "openrouter/free" },
    ]
  );
});

test("reasoning-delta keepalive prevents premature timeout and Google 429 short-circuits", async () => {
  const reasoningStream = new ReadableStream({
    async start(controller) {
      for (let i = 0; i < 4; i++) {
        await new Promise((r) => setTimeout(r, 12));
        controller.enqueue({ type: "reasoning-delta", text: "thinking..." });
      }
      controller.enqueue({ type: "text-delta", text: "Final persuasive cover letter." });
      controller.enqueue({ type: "finish", finishReason: "stop" });
      controller.close();
    },
  });

  // Total thinking time ~48ms exceeds connectTimeoutMs (25ms), but each reasoning-delta refreshes idle probe.
  const res = await openGenerationStream({
    candidates: [{ provider: "google", modelName: "gemma-4-31b-it", isFallback: false }],
    signal: new AbortController().signal,
    connectTimeoutMs: 25,
    maxProbeTimeoutMs: 300,
    openStream: () => generationTextStream(reasoningStream),
    onFinish: async () => {},
  });
  assert.equal(await new Response(res.stream).text(), "Final persuasive cover letter.");

  // Google 429 short-circuits remaining Google candidates just like Groq and OpenRouter
  const tried = [];
  const resFallback = await openGenerationStream({
    candidates: [
      { provider: "google", modelName: "g1", isFallback: false },
      { provider: "google", modelName: "g2", isFallback: true },
      { provider: "groq", modelName: "q1", isFallback: true },
    ],
    signal: new AbortController().signal,
    openStream: (c) => {
      tried.push(c.modelName);
      if (c.provider === "google") {
        return new ReadableStream({
          start(controller) {
            controller.error(Object.assign(new Error("429"), { statusCode: 429 }));
          },
        });
      }
      return new ReadableStream({
        start(controller) {
          controller.enqueue("ok from groq");
          controller.close();
        },
      });
    },
    onFinish: async () => {},
  });
  assert.deepEqual(tried, ["g1", "q1"]);
  assert.equal(await new Response(resFallback.stream).text(), "ok from groq");
});

test("parse-resume uses live catalog selection with zero hardcoded model IDs", () => {
  const source = readFileSync("app/api/parse-resume/route.ts", "utf-8");
  assert.ok(source.includes("getModelCatalog("));
  assert.ok(source.includes("selectStandardModels("));
  assert.ok(!source.includes("qwen/qwen3.8-27b"));
  assert.ok(!source.includes("nvidia/nemotron-3-ultra"));
  assert.ok(!source.includes("gemini-3.7-flash"));
  assert.equal(typeof invalidateProviderCatalog, "function");
  const tracker = new ModelHealthTracker();
  tracker.recordFailure("google", "old-model", 404);
  assert.equal(tracker.isCoolingDown("google", "old-model"), true);
  tracker.recordSuccess("google", "old-model");
  assert.equal(tracker.isCoolingDown("google", "old-model"), false);
});
