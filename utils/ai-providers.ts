import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import type { LanguageModel } from "ai";
import type { AIModelDefinition, AIProviderId } from "./ai-models";
import { readCustomAPIConfig } from "./custom-api-config";
import { createCustomAPIFetch } from "./custom-api-transport";
import { createVertexOAuthFetch, getVertexBaseURL, readVertexConfig } from "./vertex-config";

export interface ProviderResolutionParams {
  providerId?: AIProviderId;
  modelId?: string;
  // Obtained on the server; NEVER accept a model definition/free flag from the client.
  models: readonly AIModelDefinition[];
  mode?: "expert";
  userKeys?: Record<string, string>;
  systemGoogleKey?: string;
}

export function resolveAIModel(params: ProviderResolutionParams) {
  const { providerId, modelId, models, mode = "expert", userKeys = {}, systemGoogleKey } = params;
  if (mode !== "expert") throw new Error("Unsupported model resolution mode.");
  const target = models.find((model) => model.id === modelId && model.provider === providerId);
  if (!target) throw new Error("Selected model is no longer in this provider's catalog. Refresh and select another model.");
  const provider = target.provider;
  const custom = provider === "custom" ? readCustomAPIConfig(userKeys.custom) : null;
  const vertex = provider === "vertex" ? readVertexConfig(userKeys.vertex) : null;
  const ownKey =
    provider === "custom"
      ? custom?.apiKey
      : provider === "vertex"
        ? (vertex ? (vertex.mode === "express" ? vertex.apiKey : vertex.privateKey) : undefined)
        : userKeys[provider];
  const platformProvider = provider === "google" || provider === "groq" || provider === "openrouter";
  if (!ownKey && (!platformProvider || !(target.platformAvailable ?? target.isFree))) {
    throw new Error("This model requires your own API key. Add it in Settings > Advanced.");
  }
  const result = (model: LanguageModel) => ({ model, modelName: target.id, provider });
  switch (provider) {
    case "custom": {
      if (!custom) throw new Error("Configure a custom API before selecting its models.");
      return result(createOpenAI({ baseURL: custom.baseURL, apiKey: custom.apiKey, fetch: createCustomAPIFetch(custom.baseURL) }).chat(target.id));
    }
    case "vertex": {
      if (!vertex) throw new Error("Configure Google Vertex AI before selecting its models.");
      const baseURL = getVertexBaseURL(vertex);
      if (vertex.mode === "express") {
        return result(createGoogleGenerativeAI({ baseURL, apiKey: vertex.apiKey })(target.id));
      }
      return result(createGoogleGenerativeAI({
        baseURL,
        apiKey: "vertex-oauth",
        fetch: createVertexOAuthFetch(vertex),
      })(target.id));
    }
    case "openai": return result(createOpenAI({ apiKey: ownKey! })(target.id));
    case "anthropic": return result(createAnthropic({ apiKey: ownKey! })(target.id));
    case "deepseek": return result(createOpenAI({ baseURL: "https://api.deepseek.com/v1", apiKey: ownKey! }).chat(target.id));
    case "nvidia": return result(createOpenAI({ baseURL: "https://integrate.api.nvidia.com/v1", apiKey: ownKey! }).chat(target.id));
    case "mistral": return result(createOpenAI({ baseURL: "https://api.mistral.ai/v1", apiKey: ownKey! }).chat(target.id));
    case "xai": return result(createOpenAI({ baseURL: "https://api.x.ai/v1", apiKey: ownKey! }).chat(target.id));
    case "openrouter": {
      const apiKey = ownKey || process.env.OPENROUTER_API_KEY;
      if (!apiKey) throw new Error("OpenRouter API key is required.");
      return result(createOpenAI({ baseURL: "https://openrouter.ai/api/v1", apiKey, headers: {
        "HTTP-Referer": "https://vellura-ai.vercel.app", "X-Title": "Vellura AI Workspace",
      } }).chat(target.id));
    }
    case "groq": {
      const apiKey = ownKey || process.env.GROQ_API_KEY;
      if (!apiKey) throw new Error("Groq API key is required.");
      return result(createOpenAI({ baseURL: "https://api.groq.com/openai/v1", apiKey }).chat(target.id));
    }
    case "google": {
      const apiKey = ownKey || systemGoogleKey || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      if (!apiKey) throw new Error("Google API key is required.");
      return result(createGoogleGenerativeAI({ apiKey })(target.id));
    }
  }
}
