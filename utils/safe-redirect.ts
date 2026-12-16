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

/**
 * Resolves a trusted canonical origin for auth callbacks and metadata.
 * Never trusts unvalidated Host / X-Forwarded-Host headers in production.
 */
export function getCanonicalOrigin(headerList?: Pick<Headers, "get"> | null): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Ignore malformed env var and fall through safely.
    }
  }

  if (process.env.NODE_ENV === "development" && headerList) {
    const host = headerList.get("host")?.trim();
    if (host && DEV_LOCAL_HOST.test(host)) {
      return `http://${host}`;
    }
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}`;
  }

  return "http://localhost:3000";
}
