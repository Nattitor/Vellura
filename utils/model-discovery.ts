import type { AIModelDefinition, AIProviderId } from "./ai-models";

export type ModelCatalogSource = "live" | "stale" | "fallback" | "manual" | "unconfigured";
export interface ProviderCatalogStatus { source: ModelCatalogSource; updatedAt: string | null }
export interface ProviderCatalogSnapshot extends ProviderCatalogStatus { models: AIModelDefinition[] }
export interface ModelCatalog {
  models: AIModelDefinition[];
  providers: Partial<Record<AIProviderId, ProviderCatalogStatus>>;
}

export interface ModelFailureRecord {
  status?: number;
  until: number;
  count: number;
}

const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes for transient 429/503/timeouts
const RETIRED_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes for 404/410 model-not-found
const MAX_TRACKED_MODELS = 256;

/**
 * Process-local circuit breaker so failing or retired platform candidates are
 * temporarily deprioritized without waiting for a manual code edit.
 */
export class ModelHealthTracker {
  private failures = new Map<string, ModelFailureRecord>();
  private now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  private key(provider: string, modelId: string) {
    return `${provider}:${modelId}`;
  }

  recordFailure(provider: string, modelId: string, status?: number) {
    const currentMs = this.now();
    const k = this.key(provider, modelId);
    const prev = this.failures.get(k);
    const count = (prev && prev.until > currentMs ? prev.count : 0) + 1;
    const baseCooldown =
      status === 404 || status === 410 ? RETIRED_COOLDOWN_MS : DEFAULT_COOLDOWN_MS;
    const cooldownMs = Math.min(baseCooldown * Math.min(count, 3), 30 * 60 * 1000);

    if (this.failures.size >= MAX_TRACKED_MODELS && !this.failures.has(k)) {
      const oldest = this.failures.keys().next().value;
      if (oldest) this.failures.delete(oldest);
    }
    this.failures.set(k, { status, until: currentMs + cooldownMs, count });
  }

  recordSuccess(provider: string, modelId: string) {
    this.failures.delete(this.key(provider, modelId));
  }

  isCoolingDown(provider: string, modelId: string): boolean {
    const k = this.key(provider, modelId);
    const entry = this.failures.get(k);
    if (!entry) return false;
    if (entry.until <= this.now()) {
      this.failures.delete(k);
      return false;
    }
    return true;
  }

  getFailure(provider: string, modelId: string): ModelFailureRecord | undefined {
    const k = this.key(provider, modelId);
    const entry = this.failures.get(k);
    if (!entry || entry.until <= this.now()) {
      if (entry) this.failures.delete(k);
      return undefined;
    }
    return entry;
  }

  clear() {
    this.failures.clear();
  }
}

export const modelHealth = new ModelHealthTracker();

export type PlatformProviderId = "google" | "groq" | "openrouter";

const PLATFORM_PROVIDER_SET = new Set<PlatformProviderId>(["google", "groq", "openrouter"]);

/**
 * Resolves the platform provider cascade order.
 * Defaults to Google AI Studio first (most stable free-tier models + long context),
 * followed by Groq (fast independent fallback) and OpenRouter (`openrouter/free`).
 * Can be overridden without code changes via PLATFORM_PRIMARY_PROVIDER=groq|google|openrouter.
 */
export function getPlatformProviderOrder(
  envPrimary: string | undefined = process.env.PLATFORM_PRIMARY_PROVIDER
): PlatformProviderId[] {
  const base: PlatformProviderId[] = ["google", "groq", "openrouter"];
  const normalized = envPrimary?.trim().toLowerCase() as PlatformProviderId | undefined;
  if (!normalized || !PLATFORM_PROVIDER_SET.has(normalized)) {
    return base;
  }
  return [normalized, ...base.filter((provider) => provider !== normalized)];
}

export interface PlatformModelOverride {
  provider: PlatformProviderId;
  id: string;
}

/**
 * Parses optional comma-separated env overrides of the form:
 *   PLATFORM_SPEED_MODELS="google:gemini-4-hydrogen,groq:llama-3.3-70b-versatile,openrouter:openrouter/free"
 * Invalid entries are silently ignored so misconfigured env vars never break generation.
 */
export function parsePlatformModelOverrides(raw: string | undefined): PlatformModelOverride[] {
  if (!raw || !raw.trim()) return [];
  const results: PlatformModelOverride[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const colonIndex = trimmed.indexOf(":");
    if (colonIndex <= 0) continue;
    const provider = trimmed.slice(0, colonIndex).trim().toLowerCase() as PlatformProviderId;
    const id = trimmed.slice(colonIndex + 1).trim();
    if (!PLATFORM_PROVIDER_SET.has(provider) || !id || id.length > 200) continue;
    const key = `${provider}:${id}`;
    if (!seen.has(key)) {
      seen.add(key);
      results.push({ provider, id });
    }
  }
  return results;
}

/**
 * Returns whether a model accepts standard sampling `temperature` without rejecting it.
 * Several modern reasoning models (OpenAI o1/o3/o4/gpt-5 reasoning, DeepSeek Reasoner,
 * and Gemini 4 series) reject or degrade with explicit `temperature`.
 */
export function supportsTemperature(provider: AIProviderId, modelId: string): boolean {
  const id = modelId.toLowerCase();
  if ((provider === "google" || provider === "vertex") && /^gemini-4-(?:hydrogen|neon|argon|carbon)/.test(id)) {
    return false;
  }
  if (provider === "openai" && /^(?:o1|o3|o4|gpt-5)/.test(id)) {
    return false;
  }
  if (provider === "deepseek" && id.includes("reasoner")) {
    return false;
  }
  if (/(?:^|\/)(?:o1|o3|o4)(?:-|$)|deepseek-r1|deepseek-reasoner/.test(id)) {
    return false;
  }
  return true;
}

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

const nonText = /(?:embed|whisper|transcrib|\btts\b|dall-e|image|imagen|realtime|audio|moderation|sora|rerank|safeguard|prompt-guard|llama-guard|shieldgemma|babbage|davinci|gpt-3\.5-turbo-instruct|\bveo\b|lyria|genie|decision|computer-use|codex|search-preview|gemini-[\d.]+-live|-live-translate|-transcribe-live|native-audio|playai|orpheus|aqa|robotics)/i;
const deprecatedGoogle = /^gemini-(?:1\.0|1\.5|2\.0|pro(?:-vision)?$)/i;
const hasText = (value: unknown) => !Array.isArray(value) || value.includes("text");
const textOutput = (value: unknown) => !Array.isArray(value) || value.length > 0 && value.every((modality) => modality === "text");
const zeroPrice = (value: unknown) => (typeof value === "string" && value.trim() !== "" || typeof value === "number") && Number(value) === 0;
const zeroPricing = (pricing: Record<string, unknown>) => zeroPrice(pricing.prompt) && zeroPrice(pricing.completion) &&
  Object.entries(pricing).every(([key, value]) => key === "discount" || (key === "overrides" ? Array.isArray(value) && value.length === 0 : zeroPrice(value)));

/**
 * Dynamic platform-eligibility policy for Google AI Studio.
 * Automatically admits newly released stable Flash, Flash-Lite, and Gemma text
 * models without requiring manual edits to AI_MODELS, while excluding paid-only
 * Pro/Ultra/Neon/Carbon/Argon tiers and deprecated Gemini 1.x/2.0 lines.
 */
export function isGoogleFreeTierModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (deprecatedGoogle.test(lower)) return false;
  if (/(?:^|[-/])(?:pro|ultra|neon|carbon|argon|deep-research|antigravity)(?:[-/]|$)/.test(lower)) return false;
  if (/^gemini-4-hydrogen\b/.test(lower)) return true;
  if (/^gemini-[\d.]+-flash(?:-lite)?(?:$|[-])/.test(lower)) return true;
  if (/^gemma-[34]/.test(lower) && !/shield|code/i.test(lower)) return true;
  return false;
}

/**
 * Dynamic platform-eligibility policy for Groq.
 * Automatically admits newly discovered Groq chat/instruct models while
 * excluding non-chat tools/compound wrappers.
 */
export function isGroqFreeTierModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (/compound|guard|whisper|tts|allam|playai|orpheus|distil-whisper/.test(lower)) return false;
  return true;
}

/** Metadata capabilities win over names. APIs without capabilities use a conservative exclusion filter. */
export function normalizeProviderModels(provider: AIProviderId, payload: unknown, seeds: readonly AIModelDefinition[]): AIModelDefinition[] {
  const data = record(payload);
  const entries = provider === "google" || provider === "vertex"
    ? (Array.isArray(data.models) ? data.models : Array.isArray(data.publisherModels) ? data.publisherModels : data.data)
    : data.data;
  if (!Array.isArray(entries) || entries.length > 5000) throw new Error("Invalid model-list response");
  const curated = new Map(seeds.filter((model) => model.provider === provider).map((model) => [model.id, model]));
  const models = new Map<string, AIModelDefinition>();
  let validEntries = 0;
  for (const entry of entries) {
    const raw = record(entry);
    const idValue = provider === "google" || provider === "vertex" ? (raw.name ?? raw.id) : raw.id;
    if (typeof idValue !== "string") continue;
    const id = provider === "google" || provider === "vertex"
      ? idValue.replace(/^(?:publishers\/google\/)?models\//, "")
      : idValue;
    if (!id || id.length > 200 || !/^[a-z0-9][a-z0-9._:/@+\-]*$/i.test(id)) continue;
    if (provider === "google" && !Array.isArray(raw.supportedGenerationMethods)) continue;
    validEntries++;
    if (raw.active === false || raw.lifecycle === "retired" || nonText.test(id)) continue;
    if ((provider === "google" || provider === "vertex") && deprecatedGoogle.test(id)) continue;
    const retirement = raw.retires_at ?? raw.shutdown_date;
    if (typeof retirement === "string" && new Date(retirement).getTime() <= Date.now()) continue;
    if (provider === "google" && !(raw.supportedGenerationMethods as unknown[]).includes("generateContent")) continue;
    const architecture = record(raw.architecture);
    if (!hasText(architecture.input_modalities ?? raw.input_modalities) || !textOutput(architecture.output_modalities ?? raw.output_modalities)) continue;
    const seed = curated.get(id);
    const pricing = record(raw.pricing);

    // Determine free/platform availability dynamically without forcing manual seed updates:
    // - OpenRouter: strictly verified zero pricing + free route.
    // - Google AI Studio: explicit seed policy OR automatic free-tier Flash/Gemma rule.
    // - Groq: explicit seed policy OR automatic chat-model free-tier rule.
    // - All other providers (Vertex, OpenAI, Anthropic, DeepSeek, NVIDIA, Mistral, xAI, Custom): BYOK only.
    let free = false;
    let platformAvailable = false;
    if (provider === "openrouter") {
      free = zeroPricing(pricing);
      platformAvailable = free && (id.endsWith(":free") || id === "openrouter/free");
    } else if (provider === "google") {
      free = seed ? seed.isFree === true : isGoogleFreeTierModel(id);
      platformAvailable = seed
        ? (seed.platformAvailable ?? seed.isFree) === true
        : isGoogleFreeTierModel(id);
    } else if (provider === "groq") {
      free = seed ? seed.isFree === true : isGroqFreeTierModel(id);
      platformAvailable = seed
        ? (seed.platformAvailable ?? seed.isFree) === true
        : isGroqFreeTierModel(id);
    }

    const title = raw.displayName ?? raw.display_name ?? (provider === "google" || provider === "vertex" ? undefined : raw.name);
    models.set(id, {
      id,
      provider,
      name: typeof title === "string" && title.trim() ? title.trim().slice(0, 160) : seed?.name ?? id,
      description: typeof raw.description === "string" ? raw.description.slice(0, 500) : seed?.description ?? "",
      isFree: free,
      platformAvailable,
      badge: seed?.badge ?? (free ? "Free Tier" : "BYOK"),
      recommendedFor: seed?.recommendedFor ?? (/reason|thinking|\br1\b|120b|70b|gemma-4-31b|opus|\bo[134]\b/i.test(id) ? "reasoning" : "speed"),
    });
    if (models.size > 2000) throw new Error("Model catalog exceeds safety limit");
  }
  if (entries.length && !validEntries) throw new Error("Malformed model entries");
  return [...models.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function readModelListResponse(response: Response): Promise<unknown> {
  if (!response.ok) { await response.body?.cancel(); throw new Error(`Model listing unavailable (${response.status})`); }
  const maxBytes = 4 * 1024 * 1024;
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel(); throw new Error("Model listing too large");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty model listing response");
  let length = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) { await reader.cancel(); throw new Error("Model listing too large"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

interface CacheEntry {
  models?: AIModelDefinition[];
  updatedAt?: number;
  attemptedAt: number;
  pending?: Promise<ProviderCatalogSnapshot>;
  failed: boolean;
}

/** Process-local, bounded, key-scoped cache. No credentials or provider errors enter a snapshot. */
export class ModelCatalogCache {
  private entries = new Map<string, CacheEntry>();
  private now: () => number;
  private ttl: number;
  private retryDelay: number;
  private maxEntries: number;
  constructor(options: { now?: () => number; ttl?: number; retryDelay?: number; maxEntries?: number } = {}) {
    this.now = options.now ?? Date.now;
    this.ttl = options.ttl ?? 60 * 60 * 1000;
    this.retryDelay = options.retryDelay ?? 60 * 1000;
    this.maxEntries = options.maxEntries ?? 64;
  }

  /**
   * Expires cached entries matching a prefix (e.g. "platform:google:") so the
   * next catalog lookup immediately fetches fresh IDs after a 404 retirement.
   */
  invalidate(keyPrefix: string) {
    for (const [key, entry] of this.entries.entries()) {
      if (key.startsWith(keyPrefix) && !entry.pending) {
        entry.updatedAt = 0;
        entry.attemptedAt = 0;
      }
    }
  }

  async get(key: string, load: () => Promise<AIModelDefinition[]>, fallback: AIModelDefinition[], force = false): Promise<ProviderCatalogSnapshot> {
    const time = this.now();
    let entry = this.entries.get(key);
    if (entry?.pending) return entry.pending;
    const snapshot = (item: CacheEntry): ProviderCatalogSnapshot => ({
      models: item.models ?? fallback,
      source: item.models ? item.failed ? "stale" : "live" : "fallback",
      updatedAt: item.updatedAt === undefined ? null : new Date(item.updatedAt).toISOString(),
    });
    if (entry && (time - entry.attemptedAt < this.retryDelay || (!force && !entry.failed && entry.updatedAt !== undefined && time - entry.updatedAt < this.ttl))) return snapshot(entry);
    if (!entry) {
      if (this.entries.size >= this.maxEntries) {
        const oldest = [...this.entries].find(([, item]) => !item.pending);
        if (oldest) this.entries.delete(oldest[0]);
        else return { models: fallback, source: "fallback", updatedAt: null };
      }
      entry = { attemptedAt: time, failed: false };
      this.entries.set(key, entry);
    }
    const current = entry;
    current.attemptedAt = time;
    current.pending = (async () => {
      try {
        const models = await Promise.resolve().then(load);
        // A valid empty list means no available text models, NOT permission to resurrect retired ones.
        current.models = models;
        current.updatedAt = this.now();
        current.failed = false;
      } catch {
        current.failed = true;
      } finally { current.pending = undefined; }
      return snapshot(current);
    })();
    return current.pending;
  }
}

function scoreStandardCandidate(model: AIModelDefinition, mode: "speed" | "reasoning"): number {
  const id = model.id.toLowerCase();
  const badge = (model.badge || "").toLowerCase();
  let score = 0;

  // Mode alignment
  if (model.recommendedFor === mode) score += 40;

  // Curated default hints
  if (mode === "speed" && badge.includes("default speed")) score += 25;
  if (mode === "reasoning" && (badge.includes("default thorough") || badge.includes("default reasoning"))) score += 25;
  if (badge.includes("default")) score += 10;

  // Penalize experimental/preview/dated snapshots when stable aliases exist
  if (/(?:preview|experimental|-exp\b|-alpha\b|-beta\b)/i.test(id)) score -= 20;
  if (/-\d{4}-\d{2}-\d{2}|-\d{2}-\d{4}/.test(id)) score -= 8;

  if (model.provider === "google") {
    if (id === "gemini-4-hydrogen") score += mode === "speed" ? 55 : 35;
    else if (/^gemini-[\d.]+-flash$/.test(id)) score += mode === "speed" ? 45 : 30;
    else if (/^gemini-[\d.]+-flash-lite$/.test(id)) score += mode === "speed" ? 30 : 15;
    else if (/^gemma-4-31b/.test(id)) score += mode === "reasoning" ? 50 : 20;
    else if (/^gemma-4/.test(id)) score += mode === "reasoning" ? 35 : 15;
    else if (/^gemma-3/.test(id)) score += 10;
  } else if (model.provider === "groq") {
    if (/llama-3\.3-70b|llama-4-maverick|llama-4-scout/.test(id)) score += 35;
    if (/qwen3|qwen\/qwen3/.test(id)) score += 32;
    if (/gpt-oss-120b/.test(id)) score += mode === "reasoning" ? 45 : 22;
    if (/70b|120b|32b|27b/.test(id)) score += 12;
    if (/8b|instant/.test(id)) score += mode === "speed" ? 10 : -5;
  } else if (model.provider === "openrouter") {
    // OpenRouter's official auto-router self-heals as free models rotate.
    if (id === "openrouter/free") score += 100;
    else if (/gemma-4-31b|nemotron-3|llama-3\.3-70b|qwen3|deepseek/.test(id)) score += 25;
  }

  return score;
}

export interface SelectStandardModelsOptions {
  providerOrder?: readonly PlatformProviderId[];
  envOverrides?: string;
  health?: ModelHealthTracker;
  maxPerProvider?: number;
}

export function selectStandardModels(
  models: readonly AIModelDefinition[],
  mode: "speed" | "reasoning",
  options: SelectStandardModelsOptions = {}
): AIModelDefinition[] {
  const providerOrder = options.providerOrder ?? getPlatformProviderOrder();
  const health = options.health ?? modelHealth;
  const maxPerProvider = options.maxPerProvider ?? 2;
  const rawOverrides =
    options.envOverrides !== undefined
      ? options.envOverrides
      : mode === "reasoning"
        ? process.env.PLATFORM_REASONING_MODELS
        : process.env.PLATFORM_SPEED_MODELS;

  const platformModels = models.filter((model) => (model.platformAvailable ?? model.isFree) === true);
  const byKey = new Map(platformModels.map((model) => [`${model.provider}:${model.id}`, model]));

  const picked: AIModelDefinition[] = [];
  const seen = new Set<string>();

  // 1. Honor explicit environment overrides first (if present in the live catalog)
  for (const override of parsePlatformModelOverrides(rawOverrides)) {
    const key = `${override.provider}:${override.id}`;
    const found = byKey.get(key);
    if (found && !seen.has(key)) {
      seen.add(key);
      picked.push(found);
    }
  }

  // 2. Dynamically rank top candidates per platform provider (Google -> Groq -> OpenRouter by default)
  for (const provider of providerOrder) {
    const ranked = platformModels
      .filter((model) => model.provider === provider && !seen.has(`${model.provider}:${model.id}`))
      .sort((a, b) => {
        const aCool = health.isCoolingDown(a.provider, a.id) ? 1 : 0;
        const bCool = health.isCoolingDown(b.provider, b.id) ? 1 : 0;
        return (
          aCool - bCool ||
          scoreStandardCandidate(b, mode) - scoreStandardCandidate(a, mode) ||
          b.id.localeCompare(a.id, undefined, { numeric: true })
        );
      })
      .slice(0, maxPerProvider);

    for (const model of ranked) {
      const key = `${model.provider}:${model.id}`;
      seen.add(key);
      picked.push(model);
    }
  }

  // Move any cooling-down models after healthy models so an active 404/429 does not block healthy fallbacks
  const healthy = picked.filter((model) => !health.isCoolingDown(model.provider, model.id));
  const cooling = picked.filter((model) => health.isCoolingDown(model.provider, model.id));
  return [...healthy, ...cooling];
}
