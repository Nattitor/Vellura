import type { AIProviderId } from "./ai-models";

export const MAX_JOB_DESCRIPTION_LENGTH = 50_000;
export const MAX_CUSTOM_DIRECTIVES_LENGTH = 10_000;
export const MAX_CURRENT_DRAFT_LENGTH = 60_000;

export class InvalidGenerationRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidGenerationRequestError";
  }
}

const ALL_PROVIDERS: readonly AIProviderId[] = [
  "google",
  "vertex",
  "openai",
  "anthropic",
  "openrouter",
  "groq",
  "deepseek",
  "nvidia",
  "mistral",
  "xai",
  "custom",
];
const PROVIDERS: ReadonlySet<string> = new Set(ALL_PROVIDERS);

function readString(value: unknown, field: string, maxLength: number, fallback?: string) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== "string" || value.length > maxLength) {
    throw new InvalidGenerationRequestError(`${field}: texto inválido o demasiado largo.`);
  }
  return value.trim();
}

export function parseGenerationRequest(body: unknown) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new InvalidGenerationRequestError("La solicitud debe ser un objeto JSON.");
  }
  const input = body as Record<string, unknown>;
  const jobDescription = readString(input.prompt, "Oferta laboral", MAX_JOB_DESCRIPTION_LENGTH);
  if (!jobDescription) {
    throw new InvalidGenerationRequestError("La oferta laboral no puede estar vacía.");
  }

  const modelPreference = input.modelPreference === undefined ? "speed" : input.modelPreference;
  if (modelPreference !== "speed" && modelPreference !== "reasoning" && modelPreference !== "expert") {
    throw new InvalidGenerationRequestError("El modo de generación no es válido.");
  }
  const temperature = input.temperature === undefined ? 0.7 : input.temperature;
  if (typeof temperature !== "number" || !Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    throw new InvalidGenerationRequestError("La temperatura debe estar entre 0 y 2.");
  }

  let expertProviderId: AIProviderId | undefined;
  let expertModelId: string | undefined;
  if (modelPreference === "expert") {
    const provider = readString(input.expertProviderId, "Proveedor", 30);
    expertModelId = readString(input.expertModelId, "Modelo", 200);
    if (!PROVIDERS.has(provider) || !expertModelId) {
      throw new InvalidGenerationRequestError("Selecciona un proveedor y modelo válidos.");
    }
    expertProviderId = provider as AIProviderId;
  }

  return {
    jobDescription,
    modelPreference,
    expertProviderId,
    expertModelId,
    temperature,
    tone: readString(input.tone, "Tono", 120, "Professional & Polished") || "Professional & Polished",
    customDirectives: readString(input.customDirectives, "Instrucciones", MAX_CUSTOM_DIRECTIVES_LENGTH, ""),
    ...(input.currentDraft !== undefined ? { currentDraft: readString(input.currentDraft, "Borrador", MAX_CURRENT_DRAFT_LENGTH) } : {}),
  };
}
