import { createHash } from "node:crypto";
import { AI_MODELS, AI_PROVIDERS, type AIModelDefinition, type AIProviderId } from "./ai-models";
import { readCustomAPIConfig } from "./custom-api-config";
import { createCustomAPIFetch } from "./custom-api-transport";
import { ModelCatalogCache, normalizeProviderModels, readModelListResponse, type ModelCatalog, type ProviderCatalogSnapshot } from "./model-discovery";
import { getVertexAccessToken, getVertexPublisherModelsURL, readVertexConfig, type VertexAPIConfig } from "./vertex-config";

const cache = new ModelCatalogCache();

const endpoints: Partial<Record<AIProviderId, string>> = {
  google: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
  openai: "https://api.openai.com/v1/models",
  anthropic: "https://api.anthropic.com/v1/models?limit=1000",
  deepseek: "https://api.deepseek.com/models",
  openrouter: "https://openrouter.ai/api/v1/models?output_modalities=text&limit=500&offset=0",
  groq: "https://api.groq.com/openai/v1/models",
  nvidia: "https://integrate.api.nvidia.com/v1/models",
  mistral: "https://api.mistral.ai/v1/models",
  xai: "https://api.x.ai/v1/models",
};

/**
 * Invalidates cached discovery snapshots for a provider (for instance after a
 * live 404 model-not-found error during generation).
 */
export function invalidateProviderCatalog(provider: AIProviderId, scope: string = "platform") {
  cache.invalidate(`${scope}:${provider}:`);
}

async function discover(provider: AIProviderId, apiKey: string, baseURL?: string) {
  const request = baseURL ? createCustomAPIFetch(baseURL) : fetch;
  const initial = provider === "custom" ? `${baseURL}/models` : endpoints[provider];
  if (!initial) throw new Error(`No discovery endpoint for provider ${provider}`);
  const url = new URL(initial);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (provider === "google") headers["x-goog-api-key"] = apiKey;
  else if (provider === "anthropic") {
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const signal = AbortSignal.timeout(6000);
  const entries: unknown[] = [];
  const cursors = new Set<string>();
  for (let page = 0; page < 8; page++) {
    const raw = await readModelListResponse(await request(url, { headers, signal, redirect: "error", cache: "no-store" }));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid model list");
    const data = raw as Record<string, unknown>;
    const items = provider === "google" ? data.models : data.data;
    if (!Array.isArray(items)) throw new Error("Invalid model list");
    entries.push(...items);
    if (entries.length > 5000) throw new Error("Model catalog too large");
    let cursor: string | null = null;
    if (provider === "google" && data.nextPageToken) {
      if (typeof data.nextPageToken !== "string") throw new Error("Invalid model cursor");
      cursor = data.nextPageToken;
      url.searchParams.set("pageToken", cursor);
    } else if (data.has_more === true) {
      if (typeof data.last_id !== "string" || !data.last_id) throw new Error("Invalid model cursor");
      cursor = data.last_id;
      url.searchParams.set(provider === "anthropic" ? "after_id" : "after", cursor);
    } else if (provider === "openrouter" && data.links && typeof data.links === "object" && (data.links as Record<string, unknown>).next) {
      // Derive the offset ourselves. Never follow a provider-supplied URL with credentials.
      if (!items.length) throw new Error("Invalid model pagination");
      cursor = String(entries.length);
      url.searchParams.set("offset", cursor);
    }
    if (!cursor) return normalizeProviderModels(provider, provider === "google" ? { models: entries } : { data: entries }, AI_MODELS);
    if (cursors.has(cursor)) throw new Error("Repeated model cursor");
    cursors.add(cursor);
  }
  throw new Error("Model pagination limit reached");
}

async function discoverVertex(config: VertexAPIConfig): Promise<AIModelDefinition[]> {
  if (config.mode === "service_account") {
    const token = await getVertexAccessToken(config);
    const url = new URL(getVertexPublisherModelsURL(config));
    const signal = AbortSignal.timeout(6000);
    const entries: unknown[] = [];
    const cursors = new Set<string>();
    for (let page = 0; page < 4; page++) {
      const raw = await readModelListResponse(
        await fetch(url, {
          headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          signal,
          redirect: "error",
          cache: "no-store",
        })
      );
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid Vertex model list");
      const data = raw as Record<string, unknown>;
      const items = data.publisherModels ?? data.models;
      if (!Array.isArray(items)) throw new Error("Invalid Vertex model list");
      entries.push(...items);
      if (entries.length > 2000) throw new Error("Vertex model catalog too large");
      if (typeof data.nextPageToken === "string" && data.nextPageToken) {
        if (cursors.has(data.nextPageToken)) throw new Error("Repeated Vertex model cursor");
        cursors.add(data.nextPageToken);
        url.searchParams.set("pageToken", data.nextPageToken);
      } else {
        break;
      }
    }
    const normalized = normalizeProviderModels("vertex", { publisherModels: entries }, AI_MODELS);
    if (normalized.length > 0) return normalized;
  }

  // Vertex Express mode does not expose a full publisher model listing endpoint;
  // fall back cleanly to curated Vertex Gemini models (manual IDs are merged below).
  throw new Error("Vertex live listing unavailable");
}

export async function getModelCatalog(params: {
  userId: string;
  userKeys: Record<string, string>;
  force?: boolean;
  onlyProviders?: AIProviderId[];
}): Promise<ModelCatalog> {
  const custom = readCustomAPIConfig(params.userKeys.custom);
  const vertex = readVertexConfig(params.userKeys.vertex);
  const providers = params.onlyProviders ?? Object.keys(AI_PROVIDERS) as AIProviderId[];
  const snapshots = await Promise.all(providers.map(async (provider): Promise<[AIProviderId, ProviderCatalogSnapshot]> => {
    const manual: AIModelDefinition[] = provider === "custom" && custom
      ? custom.modelIds.map((id) => ({
          id, name: id, provider: "custom", description: "", isFree: false, platformAvailable: false, badge: "BYOK",
        }))
      : provider === "vertex" && vertex
        ? vertex.modelIds.map((id) => ({
            id, name: id, provider: "vertex", description: "", isFree: false, platformAvailable: false, badge: "BYOK",
          }))
        : [];

    const fallback = provider === "custom" ? manual : AI_MODELS.filter((model) => model.provider === provider);

    if (provider === "vertex") {
      if (!vertex) return [provider, { models: fallback, source: "unconfigured", updatedAt: null }];
      const identity = createHash("sha256").update(JSON.stringify(vertex)).digest("hex");
      const snapshot = await cache.get(
        `${params.userId}:vertex:${identity}`,
        () => discoverVertex(vertex),
        fallback,
        params.force
      );
      if (manual.length) {
        const ids = new Set(snapshot.models.map((model) => model.id));
        snapshot.models = [...snapshot.models, ...manual.filter((model) => !ids.has(model.id))];
        if (snapshot.source === "fallback" && vertex.mode === "express") snapshot.source = "manual";
      }
      return [provider, snapshot];
    }

    const ownKey = provider === "custom" ? custom?.apiKey : params.userKeys[provider];
    // Paid providers NEVER use an administrator's key, not even for discovery.
    const apiKey = ownKey || (provider === "google" ? process.env.GOOGLE_GENERATIVE_AI_API_KEY :
      provider === "groq" ? process.env.GROQ_API_KEY : provider === "openrouter" ? process.env.OPENROUTER_API_KEY : "") || "";
    if (!apiKey && provider !== "openrouter") return [provider, { models: fallback, source: "unconfigured", updatedAt: null }];
    if (provider === "custom" && !custom) return [provider, { models: [], source: "unconfigured", updatedAt: null }];
    const identity = createHash("sha256").update(JSON.stringify([apiKey, custom && provider === "custom" ? custom : null])).digest("hex");
    const scope = ownKey ? params.userId : "platform";
    const snapshot = await cache.get(`${scope}:${provider}:${identity}`, () => discover(provider, apiKey, provider === "custom" ? custom?.baseURL : undefined), fallback, params.force);
    // Manual IDs are an explicit user allow-list, not fabricated provider discoveries.
    // Keep them even when /models is unavailable or does not expose a private deployment.
    if (provider === "custom" && manual.length) {
      const ids = new Set(snapshot.models.map((model) => model.id));
      snapshot.models = [...snapshot.models, ...manual.filter((model) => !ids.has(model.id))];
      if (snapshot.source === "fallback") snapshot.source = "manual";
    }
    return [provider, snapshot];
  }));
  return {
    models: snapshots.flatMap(([, snapshot]) => snapshot.models),
    providers: Object.fromEntries(snapshots.map(([provider, { source, updatedAt }]) => [provider, { source, updatedAt }])),
  };
}
