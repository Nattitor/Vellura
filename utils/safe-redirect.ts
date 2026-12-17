const DEV_LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;

/**
 * Accepts only safe internal app paths starting with a single forward slash.
 * Rejects protocol-relative URLs, scheme prefixes, @ userinfo tricks, backslashes,
 * and ASCII control characters.
 */
export function sanitizeNextPath(next: string | null | undefined, fallback = "/dashboard"): string {
  if (typeof next !== "string") return fallback;
  const trimmed = next.trim();
  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\") ||
    trimmed.includes("@") ||
    /[\x00-\x1f\x7f]/.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "https://vellura.invalid");
    if (parsed.origin !== "https://vellura.invalid") {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

function parseTrustedOrigin(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolves a trusted canonical origin for auth callbacks and metadata.
 * Never trusts unvalidated Host / X-Forwarded-Host headers in production.
 */
export function getCanonicalOrigin(headerList?: Pick<Headers, "get"> | null): string {
  const configured =
    parseTrustedOrigin(process.env.SITE_URL) ??
    parseTrustedOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  if (configured) {
    return configured;
  }

  if (process.env.NODE_ENV === "development" && headerList) {
    const host = headerList.get("host")?.trim();
    if (host && DEV_LOCAL_HOST.test(host)) {
      return `http://${host}`;
    }
  }

  // In Vercel production, VERCEL_URL points to the per-deployment hashed URL
  // (which is behind Vercel Deployment Protection). Prefer the clean production
  // domain exposed via VERCEL_PROJECT_PRODUCTION_URL whenever we're not in preview.
  if (process.env.VERCEL_ENV !== "preview") {
    const productionOrigin = parseTrustedOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);
    if (productionOrigin) {
      return productionOrigin;
    }
  }

  const vercelOrigin = parseTrustedOrigin(process.env.VERCEL_URL);
  if (vercelOrigin) {
    return vercelOrigin;
  }

  return "http://localhost:3000";
}
