export type AIProviderId =
  | "google"
  | "vertex"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "groq"
  | "deepseek"
  | "nvidia"
  | "mistral"
  | "xai"
  | "custom";

export interface AIModelDefinition {
  id: string;
  name: string;
  provider: AIProviderId;
  description: string;
  isFree?: boolean;
  // Platform funding policy is separate from a provider's advertised zero price.
  platformAvailable?: boolean;
  badge?: string;
  recommendedFor?: "speed" | "reasoning" | "creative";
}

export interface AIProviderDefinition {
  id: AIProviderId;
  name: string;
  description: string;
  iconColor: string;
  placeholder: string;
  helpUrl: string;
}

export interface CustomAPIPreset {
  id: string;
  name: string;
  baseURL: string;
  placeholderModel?: string;
}

export const CUSTOM_API_PRESETS: readonly CustomAPIPreset[] = [
  {
    id: "cerebras",
    name: "Cerebras",
    baseURL: "https://api.cerebras.ai/v1",
    placeholderModel: "llama-3.3-70b",
  },
  {
    id: "together",
    name: "Together AI",
    baseURL: "https://api.together.xyz/v1",
    placeholderModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
  },
  {
    id: "fireworks",
    name: "Fireworks AI",
    baseURL: "https://api.fireworks.ai/inference/v1",
    placeholderModel: "accounts/fireworks/models/llama-v3p3-70b-instruct",
  },
  {
    id: "perplexity",
    name: "Perplexity",
    baseURL: "https://api.perplexity.ai",
    placeholderModel: "sonar-pro",
  },
  {
    id: "huggingface",
    name: "Hugging Face",
    baseURL: "https://router.huggingface.co/v1",
  },
  {
    id: "sambanova",
    name: "SambaNova",
    baseURL: "https://api.sambanova.ai/v1",
  },
] as const;

export const AI_PROVIDERS: Record<AIProviderId, AIProviderDefinition> = {
  google: {
    id: "google",
    name: "Google AI Studio",
    description: "Gemini and Gemma models via Google AI Studio.",
    iconColor: "text-foreground",
    placeholder: "AIzaSy...",
    helpUrl: "https://aistudio.google.com/app/apikey",
  },
  vertex: {
    id: "vertex",
    name: "Google Vertex AI",
    description: "Enterprise Gemini on Google Cloud (Express API Key or Service Account).",
    iconColor: "text-foreground",
    placeholder: "AQ.Ab8RN...",
    helpUrl: "https://console.cloud.google.com/vertex-ai",
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    description: "GPT and o-series models by OpenAI.",
    iconColor: "text-foreground",
    placeholder: "sk-proj-...",
    helpUrl: "https://platform.openai.com/api-keys",
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic Claude",
    description: "Claude models by Anthropic.",
    iconColor: "text-foreground",
    placeholder: "sk-ant-...",
    helpUrl: "https://console.anthropic.com/settings/keys",
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    description: "Unified access to 400+ hosted models with automatic free routing.",
    iconColor: "text-foreground",
    placeholder: "sk-or-v1-...",
    helpUrl: "https://openrouter.ai/keys",
  },
  groq: {
    id: "groq",
    name: "Groq",
    description: "Low-latency inference with an independent free tier.",
    iconColor: "text-foreground",
    placeholder: "gsk_...",
    helpUrl: "https://console.groq.com/keys",
  },
  deepseek: {
    id: "deepseek",
    name: "DeepSeek",
    description: "DeepSeek Chat and Reasoner models.",
    iconColor: "text-foreground",
    placeholder: "sk-...",
    helpUrl: "https://platform.deepseek.com/api_keys",
  },
  nvidia: {
    id: "nvidia",
    name: "NVIDIA NIM",
    description: "Hosted open and frontier models on NVIDIA NIM.",
    iconColor: "text-foreground",
    placeholder: "nvapi-...",
    helpUrl: "https://build.nvidia.com/explore/discover",
  },
  mistral: {
    id: "mistral",
    name: "Mistral AI",
    description: "Mistral Large, Medium, and Small models with strong multilingual prose.",
    iconColor: "text-foreground",
    placeholder: "...",
    helpUrl: "https://console.mistral.ai/api-keys/",
  },
  xai: {
    id: "xai",
    name: "xAI Grok",
    description: "Grok models by xAI.",
    iconColor: "text-foreground",
    placeholder: "xai-...",
    helpUrl: "https://console.x.ai/",
  },
  custom: {
    id: "custom",
    name: "Custom API",
    description: "Any other OpenAI-compatible HTTPS endpoint (Cerebras, Together, AMD/vLLM, etc.).",
    iconColor: "text-foreground",
    placeholder: "API key",
    helpUrl: "",
  },
};

export const MODEL_DESCRIPTIONS: Record<string, Record<string, string>> = {
  "gemini-4-hydrogen": {
    English: "Fast, reliable Google Gemini model with natural multilingual writing.",
    Spanish: "Modelo Gemini rápido y estable con redacción multilingüe natural.",
    French: "Modèle Gemini rapide et fiable avec rédaction multilingue naturelle.",
    Portuguese: "Modelo Gemini rápido e confiável com redação multilíngue natural.",
  },
  "gemini-4-neon": {
    English: "High-capability Gemini Pro model for deep analysis and nuanced prose.",
    Spanish: "Modelo Gemini Pro de alta capacidad para análisis profundo y prosa cuidada.",
    French: "Modèle Gemini Pro avancé pour une analyse approfondie et une prose soignée.",
    Portuguese: "Modelo Gemini Pro de alta capacidade para análise profunda e prosa refinada.",
  },
  "gemini-3.5-flash-lite": {
    English: "Maximum lightness and lowest latency from Google.",
    Spanish: "Máxima ligereza y baja latencia de Google.",
    French: "Légèreté maximale et latence minimale par Google.",
    Portuguese: "Máxima leveza e menor latência do Google.",
  },
  "gemma-4-31b-it": {
    English: "Deep reasoning with native chain-of-thought.",
    Spanish: "Razonamiento profundo con cadena de pensamiento nativa.",
    French: "Raisonnement approfondi avec chaîne de pensée native.",
    Portuguese: "Raciocínio profundo com cadeia de pensamento nativa.",
  },
  "gemini-3.1-pro-preview": {
    English: "Google's Pro model for complex executive analysis.",
    Spanish: "Modelo Pro de Google para análisis ejecutivos complejos.",
    French: "Modèle Pro de Google pour les analyses complexes.",
    Portuguese: "Modelo Pro do Google para análises complexas.",
  },
  "claude-sonnet-4-5": {
    English: "Leader in persuasive writing and polished executive style.",
    Spanish: "Líder en redacción persuasiva y estilo profesional pulido.",
    French: "Leader en rédaction persuasive et style professionnel soigné.",
    Portuguese: "Líder em redação persuasiva e estilo profissional polido.",
  },
  "claude-opus-4-1": {
    English: "Peak analytical intelligence and executive depth.",
    Spanish: "Máxima inteligencia analítica y profundidad ejecutiva.",
    French: "Intelligence analytique maximale et profondeur exécutive.",
    Portuguese: "Máxima inteligência analítica e profundidade executiva.",
  },
  "gpt-4o": {
    English: "Balanced flagship OpenAI model for generation and accuracy.",
    Spanish: "Modelo equilibrado de OpenAI para generación y precisión.",
    French: "Modèle équilibré d'OpenAI pour la génération et la précision.",
    Portuguese: "Modelo equilibrado da OpenAI para geração e precisão.",
  },
  "gpt-4o-mini": {
    English: "Agile speed and efficiency for quick letter drafts.",
    Spanish: "Velocidad ágil y eficiencia en borradores rápidos.",
    French: "Vitesse agile et efficacité pour les brouillons rapides.",
    Portuguese: "Velocidade ágil e eficiência para rascunhos rápidos.",
  },
  "deepseek-chat": {
    English: "Fast, capable general-purpose writing model by DeepSeek.",
    Spanish: "Modelo rápido y versátil de DeepSeek para redacción general.",
    French: "Modèle rapide et polyvalent de DeepSeek.",
    Portuguese: "Modelo rápido e versátil da DeepSeek.",
  },
  "deepseek-reasoner": {
    English: "Deep step-by-step reasoning model by DeepSeek.",
    Spanish: "Modelo de razonamiento profundo paso a paso de DeepSeek.",
    French: "Modèle de raisonnement approfondi étape par étape de DeepSeek.",
    Portuguese: "Modelo de raciocínio profundo passo a passo da DeepSeek.",
  },
  "openrouter/free": {
    English: "Auto-routes to the best available free models in real time.",
    Spanish: "Enruta automáticamente a los mejores modelos gratuitos disponibles en tiempo real.",
    French: "Achemine automatiquement vers les meilleurs modèles gratuits en temps réel.",
    Portuguese: "Roteia automaticamente para os melhores modelos gratuitos em tempo real.",
  },
  "llama-3.3-70b-versatile": {
    English: "Fast, strong multilingual instruct model on Groq LPUs.",
    Spanish: "Modelo instructivo rápido y sólido en español y varios idiomas en Groq.",
    French: "Modèle rapide et performant en plusieurs langues sur Groq.",
    Portuguese: "Modelo rápido e sólido em vários idiomas na Groq.",
  },
  "openai/gpt-oss-120b": {
    English: "Open-weight 120B reasoning model on Groq LPUs.",
    Spanish: "Modelo de razonamiento 120B en LPUs de Groq.",
    French: "Modèle de raisonnement 120B sur LPU Groq.",
    Portuguese: "Modelo de raciocínio 120B em LPUs da Groq.",
  },
};

export const PROVIDER_DESCRIPTIONS: Record<AIProviderId, Record<string, string>> = {
  google: {
    English: "Google AI Studio (Gemini & Gemma) with API key.",
    Spanish: "Google AI Studio (Gemini y Gemma) con clave API.",
    French: "Google AI Studio (Gemini et Gemma) avec clé API.",
    Portuguese: "Google AI Studio (Gemini e Gemma) com chave de API.",
  },
  vertex: {
    English: "Google Cloud Vertex AI via Express API Key or Service Account JSON.",
    Spanish: "Google Cloud Vertex AI mediante clave Express o JSON de cuenta de servicio.",
    French: "Google Cloud Vertex AI via clé Express ou compte de service JSON.",
    Portuguese: "Google Cloud Vertex AI via chave Express ou JSON de conta de serviço.",
  },
  openai: {
    English: "OpenAI models discovered live from your account.",
    Spanish: "Modelos de OpenAI descubiertos automáticamente desde tu cuenta.",
    French: "Modèles OpenAI détectés automatiquement depuis votre compte.",
    Portuguese: "Modelos da OpenAI descobertos automaticamente da sua conta.",
  },
  anthropic: {
    English: "Anthropic Claude models discovered live from your account.",
    Spanish: "Modelos Claude de Anthropic descubiertos automáticamente.",
    French: "Modèles Claude d'Anthropic détectés automatiquement.",
    Portuguese: "Modelos Claude da Anthropic descobertos automaticamente.",
  },
  openrouter: {
    English: "Unified access to 400+ models from multiple providers.",
    Spanish: "Acceso unificado a más de 400 modelos de distintos proveedores.",
    French: "Accès unifié à plus de 400 modèles de plusieurs fournisseurs.",
    Portuguese: "Acesso unificado a mais de 400 modelos de vários provedores.",
  },
  groq: {
    English: "Ultra-fast inference with Groq models.",
    Spanish: "Inferencia ultrarrápida con modelos de Groq.",
    French: "Inférence ultrarapide avec les modèles Groq.",
    Portuguese: "Inferência ultrarrápida com modelos da Groq.",
  },
  deepseek: {
    English: "DeepSeek models discovered live.",
    Spanish: "Modelos de DeepSeek descubiertos automáticamente.",
    French: "Modèles DeepSeek détectés automatiquement.",
    Portuguese: "Modelos da DeepSeek descobertos automaticamente.",
  },
  nvidia: {
    English: "NVIDIA NIM catalog (Llama, Nemotron, Qwen, DeepSeek, Mistral).",
    Spanish: "Catálogo NVIDIA NIM (Llama, Nemotron, Qwen, DeepSeek, Mistral).",
    French: "Catalogue NVIDIA NIM (Llama, Nemotron, Qwen, DeepSeek, Mistral).",
    Portuguese: "Catálogo NVIDIA NIM (Llama, Nemotron, Qwen, DeepSeek, Mistral).",
  },
  mistral: {
    English: "Mistral AI models discovered live.",
    Spanish: "Modelos de Mistral AI descubiertos automáticamente.",
    French: "Modèles Mistral AI détectés automatiquement.",
    Portuguese: "Modelos da Mistral AI descobertos automaticamente.",
  },
  xai: {
    English: "xAI Grok models discovered live.",
    Spanish: "Modelos Grok de xAI descubiertos automáticamente.",
    French: "Modèles Grok de xAI détectés automatiquement.",
    Portuguese: "Modelos Grok da xAI descobertos automaticamente.",
  },
  custom: {
    English: "Any other OpenAI-compatible HTTPS API (Cerebras, Together, AMD/vLLM, gateways).",
    Spanish: "Cualquier otra API HTTPS compatible con OpenAI (Cerebras, Together, AMD/vLLM, gateways).",
    French: "Toute autre API HTTPS compatible OpenAI (Cerebras, Together, AMD/vLLM, passerelles).",
    Portuguese: "Qualquer outra API HTTPS compatível com OpenAI (Cerebras, Together, AMD/vLLM, gateways).",
  },
};

export function getModelDescription(modelId: string, lang: string = "Spanish"): string {
  const model = MODEL_DESCRIPTIONS[modelId];
  if (model) {
    return model[lang] || model["Spanish"] || model["English"] || "";
  }
  const fallback = AI_MODELS.find((m) => m.id === modelId);
  return fallback?.description || "";
}

export function getProviderDescription(providerId: AIProviderId, lang: string = "Spanish"): string {
  const prov = PROVIDER_DESCRIPTIONS[providerId];
  if (prov) {
    return prov[lang] || prov["Spanish"] || prov["English"] || "";
  }
  return AI_PROVIDERS[providerId]?.description || "";
}

// Emergency fallback and curated metadata/platform-access policy, NOT the live catalog.
// Discovery replaces each provider's list; old IDs are not merged back into a successful refresh.
export const AI_MODELS: AIModelDefinition[] = [
  // Google AI Studio (Gemini & Gemma)
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Flash",
    provider: "google",
    description: "Modelo Gemini rápido y estable con redacción multilingüe natural.",
    isFree: true,
    platformAvailable: true,
    badge: "Default Speed",
    recommendedFor: "speed",
  },
  {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash Lite",
    provider: "google",
    description: "Máxima ligereza y baja latencia de Google.",
    isFree: true,
    platformAvailable: true,
    badge: "Free Tier",
    recommendedFor: "speed",
  },
  {
    id: "gemma-4-31b-it",
    name: "Gemma 4 31B",
    provider: "google",
    description: "Razonamiento profundo con cadena de pensamiento nativa.",
    isFree: true,
    platformAvailable: true,
    badge: "Default Reasoning",
    recommendedFor: "reasoning",
  },
  {
    id: "gemini-4-neon",
    name: "Gemini 4 Pro",
    provider: "google",
    description: "Modelo Gemini Pro de alta capacidad para análisis profundo y prosa cuidada.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK / Pro",
    recommendedFor: "reasoning",
  },

  // Google Vertex AI (BYOK — Express API Key or Service Account)
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Flash (Vertex)",
    provider: "vertex",
    description: "Modelo Gemini rápido en Google Cloud Vertex AI.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK",
    recommendedFor: "speed",
  },
  {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash Lite (Vertex)",
    provider: "vertex",
    description: "Baja latencia en Google Cloud Vertex AI.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK",
    recommendedFor: "speed",
  },
  {
    id: "gemini-4-neon",
    name: "Gemini 4 Pro (Vertex)",
    provider: "vertex",
    description: "Máxima capacidad Gemini en Google Cloud Vertex AI.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK / Pro",
    recommendedFor: "reasoning",
  },

  // OpenAI (BYOK — live discovery replaces this fallback when key is connected)
  {
    id: "gpt-4o",
    name: "GPT-4o",
    provider: "openai",
    description: "Modelo equilibrado de OpenAI para generación y precisión.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK",
    recommendedFor: "reasoning",
  },
  {
    id: "gpt-4o-mini",
    name: "GPT-4o Mini",
    provider: "openai",
    description: "Velocidad ágil y eficiencia en borradores rápidos.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK",
    recommendedFor: "speed",
  },

  // Anthropic Claude (BYOK — live discovery replaces this fallback when key is connected)
  {
    id: "claude-sonnet-4-5",
    name: "Claude Sonnet",
    provider: "anthropic",
    description: "Líder en redacción persuasiva y estilo profesional pulido.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK",
    recommendedFor: "reasoning",
  },
  {
    id: "claude-opus-4-1",
    name: "Claude Opus",
    provider: "anthropic",
    description: "Máxima inteligencia analítica y profundidad ejecutiva.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK / Pro",
    recommendedFor: "reasoning",
  },

  // DeepSeek (BYOK)
  {
    id: "deepseek-chat",
    name: "DeepSeek Chat",
    provider: "deepseek",
    description: "Modelo rápido y versátil de DeepSeek.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK",
    recommendedFor: "speed",
  },
  {
    id: "deepseek-reasoner",
    name: "DeepSeek Reasoner",
    provider: "deepseek",
    description: "Razonamiento paso a paso de DeepSeek.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK",
    recommendedFor: "reasoning",
  },

  // NVIDIA NIM (BYOK)
  {
    id: "meta/llama-3.3-70b-instruct",
    name: "Llama 3.3 70B Instruct (NVIDIA)",
    provider: "nvidia",
    description: "Modelo instructivo 70B alojado en NVIDIA NIM.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK",
    recommendedFor: "speed",
  },

  // Mistral AI (BYOK)
  {
    id: "mistral-large-latest",
    name: "Mistral Large",
    provider: "mistral",
    description: "Modelo insignia de Mistral AI con excelente prosa multilingüe.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK",
    recommendedFor: "reasoning",
  },
  {
    id: "mistral-small-latest",
    name: "Mistral Small",
    provider: "mistral",
    description: "Modelo ágil y eficiente de Mistral AI.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK",
    recommendedFor: "speed",
  },

  // xAI Grok (BYOK)
  {
    id: "grok-3-mini",
    name: "Grok 3 Mini",
    provider: "xai",
    description: "Modelo rápido de xAI.",
    isFree: false,
    platformAvailable: false,
    badge: "BYOK",
    recommendedFor: "speed",
  },

  // OpenRouter Free / Auto-Router (live discovery replaces with real zero-pricing models)
  {
    id: "openrouter/free",
    name: "Auto-Router (Best Free Model)",
    provider: "openrouter",
    description: "Enruta automáticamente a los mejores modelos gratuitos disponibles en tiempo real.",
    isFree: true,
    platformAvailable: true,
    badge: "Default Speed",
    recommendedFor: "speed",
  },
  {
    id: "google/gemma-4-31b-it:free",
    name: "Gemma 4 31B (OpenRouter Free)",
    provider: "openrouter",
    description: "Acceso gratuito mediante OpenRouter con razonamiento integrado.",
    isFree: true,
    platformAvailable: true,
    badge: "Free Tier",
    recommendedFor: "reasoning",
  },

  // Groq direct (independent free tier fallback; live discovery populates active models)
  {
    id: "llama-3.3-70b-versatile",
    name: "Llama 3.3 70B (Groq Free)",
    provider: "groq",
    description: "Modelo instructivo rápido y sólido en español y varios idiomas en Groq.",
    isFree: true,
    platformAvailable: true,
    badge: "Free Tier",
    recommendedFor: "speed",
  },
  {
    id: "openai/gpt-oss-120b",
    name: "GPT-OSS 120B (Groq Free)",
    provider: "groq",
    description: "Modelo de razonamiento 120B en LPUs de Groq.",
    isFree: true,
    platformAvailable: true,
    badge: "Free Tier",
    recommendedFor: "reasoning",
  },
];

// System defaults for standard non-expert users (Google AI Studio primary, Groq & OpenRouter fallbacks)
export const DEFAULT_STANDARD_PROVIDER: AIProviderId = "google";
export const DEFAULT_SPEED_MODEL = "gemini-4-hydrogen";
export const DEFAULT_REASONING_MODEL = "gemma-4-31b-it";
