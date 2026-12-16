import { decryptSecret, encryptSecret, isEncryptedEnvelope } from "./crypto";
import { AI_PROVIDERS } from "./ai-models";
import { readCustomAPIConfig } from "./custom-api-config";
import { readVertexConfig } from "./vertex-config";

/**
 * Parses whatever is currently stored in `profiles.byok_key` into a
 * provider -> key map.
 *
 * The stored value is expected to be an encrypted envelope (see
 * `utils/crypto.ts`) wrapping either:
 *   - a JSON object of provider -> key pairs (multi-provider BYOK), or
 *   - a single raw key string (legacy single-provider format, treated as Google).
 *
 * Defense in depth: if a stored value is NOT a recognized encrypted envelope
 * (e.g. a row that predates the encryption migration and hasn't been
 * migrated yet), it is treated as legacy plaintext instead of being
 * discarded, so existing users are never locked out. Run
 * `scripts/migrate-byok-encryption.mjs` once to eliminate this case entirely.
 */
export function parseStoredUserKeys(rawStored: string | null | undefined, strict = false): Record<string, string> {
  if (!rawStored || !rawStored.trim()) return {};
  try {
    if (/^v\d+:/.test(rawStored) && !isEncryptedEnvelope(rawStored)) throw new Error("Unreadable encrypted envelope");
    const plaintext = isEncryptedEnvelope(rawStored) ? decryptSecret(rawStored) : rawStored;
    const trimmed = plaintext.trim();
    if (!trimmed) return {};
    if (!trimmed.startsWith("{")) {
      if (trimmed.startsWith("[") || trimmed.length > 4096 || /[\x00-\x1f\x7f]/.test(trimmed)) throw new Error("Invalid legacy key");
      return { google: trimmed };
    }
    const parsed: unknown = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid key map");
    const valid = (provider: string, key: unknown): key is string => Object.hasOwn(AI_PROVIDERS, provider) && typeof key === "string" && key.trim() !== "" &&
      (provider === "custom"
        ? readCustomAPIConfig(key) !== null
        : provider === "vertex"
          ? readVertexConfig(key) !== null
          : key.length <= 4096 && !/[\x00-\x1f\x7f]/.test(key));
    const entries = Object.entries(parsed);
    if (strict && entries.some(([provider, key]) => !valid(provider, key) && !(Object.hasOwn(AI_PROVIDERS, provider) && typeof key === "string" && !key.trim()))) throw new Error("Invalid stored key entry");
    return Object.fromEntries(entries.filter(([provider, key]) => valid(provider, key))) as Record<string, string>;
  } catch {
    // Writes must not silently erase other keys when existing data cannot be read.
    if (strict) throw new Error("No se pudieron leer las claves guardadas. No se modificó la configuración.");
    return {};
  }
}

/**
 * Serializes and encrypts a provider -> key map for storage in
 * `profiles.byok_key`. Returns an empty string if there are no keys left
 * (matches the previous "clear the column" behavior).
 */
export function encryptUserKeys(keys: Record<string, string>): string {
  const cleaned = Object.fromEntries(
    Object.entries(keys).filter(([, v]) => !!v && v.trim() !== "")
  );
  if (Object.keys(cleaned).length === 0) return "";
  return encryptSecret(JSON.stringify(cleaned));
}

/**
 * Returns just the list of provider IDs that have a configured key, without
 * ever exposing the actual key values. This is the only BYOK-derived data
 * that should ever be sent to a client component.
 */
export function getConfiguredProviders(rawStored: string | null | undefined): string[] {
  const keys = parseStoredUserKeys(rawStored);
  return Object.keys(keys).filter((k) => !!keys[k]?.trim());
}
