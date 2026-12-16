import type { AIModelDefinition, AIProviderId } from "./ai-models";

export type ModelCatalogSource = "live" | "stale" | "fallback" | "manual" | "unconfigured";
export interface ProviderCatalogStatus { source: ModelCatalogSource; updatedAt: string | null }
export interface ProviderCatalogSnapshot extends ProviderCatalogStatus { models: AIModelDefinition[] }
export interface ModelCatalog {
  models: AIModelDefinition[];
  providers: Partial<Record<AIProviderId, ProviderCatalogStatus>>;
}

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const nonText = /(?:embed|whisper|transcrib|\btts\b|dall-e|image|realtime|audio|moderation|sora|rerank|safeguard|prompt-guard|babbage|davinci|gpt-3\.5-turbo-instruct)/i;
const hasText = (value: unknown) => !Array.isArray(value) || value.includes("text");
const textOutput = (value: unknown) => !Array.isArray(value) || value.length > 0 && value.every((modality) => modality === "text");
const zeroPrice = (value: unknown) => (typeof value === "string" && value.trim() !== "" || typeof value === "number") && Number(value) === 0;
const zeroPricing = (pricing: Record<string, unknown>) => zeroPrice(pricing.prompt) && zeroPrice(pricing.completion) &&
  Object.entries(pricing).every(([key, value]) => key === "discount" || (key === "overrides" ? Array.isArray(value) && value.length === 0 : zeroPrice(value)));

/** Metadata capabilities win over names. APIs without capabilities use a conservative exclusion filter. */
export function normalizeProviderModels(provider: AIProviderId, payload: unknown, seeds: readonly AIModelDefinition[]): AIModelDefinition[] {
  const data = record(payload);
  const entries = provider === "google" ? data.models : data.data;
  if (!Array.isArray(entries) || entries.length > 5000) throw new Error("Invalid model-list response");
  const curated = new Map(seeds.filter((model) => model.provider === provider).map((model) => [model.id, model]));
  const models = new Map<string, AIModelDefinition>();
  let validEntries = 0;
  for (const entry of entries) {
    const raw = record(entry);
    const idValue = provider === "google" ? raw.name : raw.id;
    if (typeof idValue !== "string") continue;
    const id = provider === "google" ? idValue.replace(/^models\//, "") : idValue;
    if (!id || id.length > 200 || !/^[a-z0-9][a-z0-9._:/@+\-]*$/i.test(id)) continue;
    if (provider === "google" && !Array.isArray(raw.supportedGenerationMethods)) continue;
    validEntries++;
    if (raw.active === false || raw.lifecycle === "retired" || nonText.test(id)) continue;
    const retirement = raw.retires_at ?? raw.shutdown_date;
    if (typeof retirement === "string" && new Date(retirement).getTime() <= Date.now()) continue;
    if (provider === "google" && !(raw.supportedGenerationMethods as unknown[]).includes("generateContent")) continue;
    const architecture = record(raw.architecture);
    if (!hasText(architecture.input_modalities ?? raw.input_modalities) || !textOutput(architecture.output_modalities ?? raw.output_modalities)) continue;
    const seed = curated.get(id);
    const pricing = record(raw.pricing);
    // Unknown/missing prices are NOT free. :free alone is also not sufficient.
    const free = provider === "openrouter"
      ? zeroPricing(pricing)
      : (provider === "google" || provider === "groq") && seed?.isFree === true;
    const platformAvailable = provider === "openrouter"
      ? free && (id.endsWith(":free") || id === "openrouter/free")
      : (provider === "google" || provider === "groq") && seed?.isFree === true;
    const title = raw.displayName ?? raw.display_name ?? raw.name;
    models.set(id, {
      id, provider,
      name: typeof title === "string" && title.trim() ? title.trim().slice(0, 160) : seed?.name ?? id,
      description: typeof raw.description === "string" ? raw.description.slice(0, 500) : seed?.description ?? "",
      isFree: free,
      platformAvailable,
      badge: free ? "Free Tier" : "BYOK",
      recommendedFor: seed?.recommendedFor ?? (/reason|thinking|\br1\b|120b|70b/i.test(id) ? "reasoning" : "speed"),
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

export function selectStandardModels(models: readonly AIModelDefinition[], mode: "speed" | "reasoning"): AIModelDefinition[] {
  const candidates: AIModelDefinition[] = [];
  const defaultPriority = (model: AIModelDefinition) => {
    const badge = (model.badge || "").toLowerCase();
    if (mode === "speed" && badge.includes("default speed")) return 2;
    if (mode === "reasoning" && (badge.includes("default thorough") || badge.includes("default reasoning"))) return 2;
    if (badge.includes("default")) return 1;
    return 0;
  };
  for (const provider of ["groq", "google", "openrouter"] as const) {
    candidates.push(
      ...models
        .filter((model) => model.provider === provider && (model.platformAvailable ?? model.isFree))
        .sort((a, b) =>
          Number(b.recommendedFor === mode) - Number(a.recommendedFor === mode) ||
          defaultPriority(b) - defaultPriority(a) ||
          b.id.localeCompare(a.id, undefined, { numeric: true })
        )
        .slice(0, 2)
    );
  }
  return candidates;
}
