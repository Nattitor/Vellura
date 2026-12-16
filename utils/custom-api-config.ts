export interface CustomAPIConfig {
  baseURL: string;
  apiKey: string;
  modelIds: string[];
}

export function normalizeCustomBaseURL(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048 || /[\x00-\x20\x7f\\]/.test(value)) {
    throw new Error("La URL debe ser una dirección HTTPS pública válida.");
  }
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("La URL debe ser una dirección HTTPS pública válida."); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
      !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(url.hostname) ||
      !url.hostname.includes(".") || /^\d+(\.\d+){3}$/.test(url.hostname) ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|example)$/.test(url.hostname)) {
    throw new Error("Usa HTTPS público, sin credenciales en la URL, parámetros, IPs ni direcciones locales.");
  }
  // Keep a single canonical path for SDK suffixes and credential reuse checks.
  return url.href.replace(/\/+$/, "");
}

export function normalizeManualModelIds(value: unknown): string[] {
  const raw = typeof value === "string" ? value.split(/[,\r\n]+/) : value;
  if (!Array.isArray(raw) || raw.length > 50) throw new Error("Indica como máximo 50 IDs de modelos.");
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") throw new Error("Los IDs de modelos deben ser texto.");
    const id = item.trim();
    if (!id) continue;
    if (id.length > 200 || !/^[a-z0-9][a-z0-9._:/@+\-]*$/i.test(id)) {
      throw new Error("Hay un ID de modelo inválido (máximo 200 caracteres, sin espacios).");
    }
    if (!result.includes(id)) result.push(id);
  }
  return result;
}

export function validateCustomAPIConfig(input: unknown): CustomAPIConfig {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Configuración de API inválida.");
  const data = input as Record<string, unknown>;
  const baseURL = normalizeCustomBaseURL(typeof data.baseURL === "string" ? data.baseURL.trim() : data.baseURL);
  if (typeof data.apiKey !== "string" || !data.apiKey.trim() || data.apiKey.length > 4096 || /[\x00-\x1f\x7f]/.test(data.apiKey)) {
    throw new Error("Ingresa una API key válida (máximo 4096 caracteres).");
  }
  return { baseURL, apiKey: data.apiKey.trim(), modelIds: normalizeManualModelIds(data.modelIds ?? []) };
}

// The JSON string lives INSIDE the existing encrypted BYOK envelope; no DB migration.
export function readCustomAPIConfig(stored: string | undefined): CustomAPIConfig | null {
  if (!stored) return null;
  try { return validateCustomAPIConfig(JSON.parse(stored)); } catch { return null; }
}

export function publicCustomAPIConfig(config: CustomAPIConfig | null) {
  return config ? { baseURL: config.baseURL, modelIds: config.modelIds } : null;
}
