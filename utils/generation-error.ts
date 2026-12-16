export type GenerationErrorCause =
  | "session"
  | "network"
  | "quota"
  | "invalid_key"
  | "service_busy"
  | "unknown";

export interface ClassifiedGenerationError {
  cause: GenerationErrorCause;
  detail: string | null;
}

const SESSION_PATTERNS = [
  /unauthenticated/i,
  /not signed in/i,
  /session expired/i,
  /jwt expired/i,
  /inicia sesi[oó]n/i,
  /sesi[oó]n expir/i,
  /connectez-vous/i,
  /fa[çc]a login/i,
];

const NETWORK_PATTERNS = [
  /failed to fetch/i,
  /networkerror/i,
  /load failed/i,
  /network request failed/i,
  /err_internet_disconnected/i,
  /offline/i,
  /econnreset/i,
  /etimedout/i,
  /timed out/i,
  /timeout/i,
];

const DAILY_QUOTA_PATTERNS = [
  /daily limit/i,
  /l[ií]mite diario/i,
  /5 free letters/i,
  /5 cartas/i,
  /5 lettres/i,
  /quota journalier/i,
  /cota di[aá]ria/i,
];

const KEY_OR_PROVIDER_QUOTA_PATTERNS = [
  /invalid_api_key/i,
  /incorrect api key/i,
  /api key not valid/i,
  /insufficient_quota/i,
  /billing/i,
  /credit balance/i,
  /model_not_found/i,
  /clave api/i,
  /cl[eé] api/i,
  /chave api/i,
  /unauthorized/i,
  /forbidden/i,
  /authentication/i,
];

const BUSY_PATTERNS = [
  /overloaded/i,
  /temporarily busy/i,
  /service unavailable/i,
  /too many requests/i,
  /rate limit/i,
  /alta demanda/i,
  /temporalmente ocupado/i,
  /temporairement occup/i,
  /temporariamente ocupado/i,
];

function cleanDetail(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: string | { message?: string };
        message?: string;
      };
      const extracted =
        typeof parsed.error === "string"
          ? parsed.error
          : parsed.error?.message || parsed.message;
      if (extracted && extracted.trim()) return extracted.trim();
    } catch {
      // Keep raw string if JSON is incomplete
    }
  }
  return trimmed;
}

export function classifyGenerationError({
  message,
  status,
  isUsingOwnKey,
}: {
  message?: string | null;
  status?: number | null;
  isUsingOwnKey: boolean;
}): ClassifiedGenerationError {
  const detail = cleanDetail(message);
  const text = detail ?? "";

  if (status === 401 || SESSION_PATTERNS.some((re) => re.test(text))) {
    return { cause: "session", detail };
  }

  if (NETWORK_PATTERNS.some((re) => re.test(text))) {
    return { cause: "network", detail };
  }

  if (!isUsingOwnKey && (DAILY_QUOTA_PATTERNS.some((re) => re.test(text)) || (status === 429 && !BUSY_PATTERNS.some((re) => re.test(text))))) {
    return { cause: "quota", detail };
  }

  if (
    isUsingOwnKey &&
    (status === 402 ||
      status === 403 ||
      status === 429 ||
      KEY_OR_PROVIDER_QUOTA_PATTERNS.some((re) => re.test(text)))
  ) {
    return { cause: "invalid_key", detail };
  }

  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 429 ||
    BUSY_PATTERNS.some((re) => re.test(text))
  ) {
    return { cause: "service_busy", detail };
  }

  return { cause: "unknown", detail };
}
