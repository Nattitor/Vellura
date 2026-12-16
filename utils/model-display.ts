export type ModelProviderTag =
  | "google"
  | "vertex"
  | "openai"
  | "anthropic"
  | "deepseek"
  | "openrouter"
  | "groq"
  | "nvidia"
  | "mistral"
  | "xai"
  | "other";

export interface ModelDisplayInfo {
  label: string;
  provider: ModelProviderTag;
  badgeColor: string;
}

const NEUTRAL_BADGE = "border-border bg-secondary text-secondary-foreground";

/**
 * Maps a raw model identifier (as returned by the backend cascade via the
 * `X-AI-Model` header, or stored in `documents.ai_model_used`) to a
 * human-friendly label, provider tag, and consistent editorial pill token.
 */
export function getModelDisplayInfo(modelName: string = ""): ModelDisplayInfo {
  const isFallback = /\(fallback\)\s*$/i.test(modelName);
  const cleanName = modelName.replace(/\s*\(fallback\)\s*$/i, "").trim();
  const lower = cleanName.toLowerCase();
  const suffix = isFallback ? " (Fallback)" : "";
  const make = (label: string, provider: ModelProviderTag): ModelDisplayInfo => ({
    label: `${label}${suffix}`,
    provider,
    badgeColor: NEUTRAL_BADGE,
  });

  if (/\bgpt-5\.6-terra\b/.test(lower) || lower === "terra") return make("GPT-5.6 Terra", "openai");
  if (/\bgpt-5\.6-luna\b/.test(lower) || lower === "luna") return make("GPT-5.6 Luna", "openai");
  if (/\bgpt-5\.6-sol\b/.test(lower) || lower === "sol") return make("GPT-5.6 Sol", "openai");
  if (lower.includes("claude") && lower.includes("opus")) return make("Claude Opus", "anthropic");
  if (lower.includes("claude") && lower.includes("sonnet")) return make("Claude Sonnet", "anthropic");
  if (lower.includes("claude") && lower.includes("haiku")) return make("Claude Haiku", "anthropic");
  if (lower.includes("claude") && lower.includes("fable")) return make("Claude Fable", "anthropic");
  if (lower.includes("deepseek-v4-pro") || lower.includes("deepseek-v3.2")) return make("DeepSeek V4", "deepseek");
  if (lower.includes("deepseek-reasoner")) return make("DeepSeek Reasoner", "deepseek");
  if (lower.includes("deepseek-chat")) return make("DeepSeek Chat", "deepseek");
  if (lower.includes("qwen3.8") || lower.includes("qwen3-32b") || lower === "qwen/qwen3-32b") return make("Qwen3.8 27B (Groq)", "groq");
  if (lower.includes("llama-3.3-70b")) return make("Llama 3.3 70B", lower.startsWith("meta/") ? "nvidia" : "groq");
  if (lower.includes("gpt-oss-120b")) return make("GPT-OSS 120B (Groq)", "groq");
  if (lower.includes("gpt-oss")) return make("GPT-OSS (Groq)", "groq");
  if (lower.includes("nemotron-3-ultra")) return make("Nemotron 3 Ultra 550B", "openrouter");
  if (lower.includes("nemotron-3-super")) return make("Nemotron 3 Super 120B", "openrouter");
  if (lower.includes("nemotron-3.5")) return make("Nemotron 3.5 Lightning", "openrouter");
  if (lower.includes("gemma-4-26b")) return make("Gemma 4 26B", "openrouter");
  if (lower.includes("gemma-4-31b")) return make("Gemma 4 31B", "google");
  if (lower.includes("gemma")) return make("Gemma", "google");
  if (lower.includes("laguna-xs")) return make("Laguna XS 2.1", "openrouter");
  if (lower.includes("laguna-s")) return make("Laguna S 2.1", "openrouter");
  if (lower.includes("inkling-small")) return make("Inkling Small", "openrouter");
  if (lower.includes("inkling")) return make("Inkling", "openrouter");
  if (lower.includes("ling-3.0")) return make("Ling 3.0 Flash Fin", "openrouter");
  if (lower.includes("glm-5.2")) return make("GLM 5.2", "openrouter");
  if (lower.includes("glm-5.3")) return make("GLM 5.3 Flash", "openrouter");
  if (lower.includes("gemini-4-hydrogen")) return make("Gemini 4 Flash", "google");
  if (lower.includes("gemini-4-neon")) return make("Gemini 4 Pro", "google");
  if (lower.includes("gemini-4-carbon")) return make("Gemini 4 Carbon", "google");
  if (lower.includes("gemini-3.7-flash")) return make("Gemini 3.7 Flash", "google");
  if (lower.includes("gemini-3.6-flash")) return make("Gemini 3.6 Flash", "google");
  if (lower.includes("gemini-3.5-flash-lite") || lower.includes("gemini-3.5")) return make("Gemini 3.5 Flash Lite", "google");
  if (lower.includes("gemini-3.1-pro") || lower.includes("gemini-2.5-pro") || (lower.includes("gemini") && lower.includes("pro"))) {
    return make("Gemini Pro", "google");
  }
  if (lower.includes("gemini") && lower.includes("flash")) return make("Gemini Flash", "google");
  if (lower.startsWith("mistral-") || lower.includes("ministral") || lower.includes("mixtral")) return make(cleanName, "mistral");
  if (lower.startsWith("grok-")) return make(cleanName, "xai");
  if (lower === "openrouter/free") return make("OpenRouter Auto-Free", "openrouter");
  if (lower.includes("openrouter")) return make("OpenRouter", "openrouter");
  return make(cleanName.split("/").pop() || "Standard", "other");
}
