import test from "node:test";
import assert from "node:assert/strict";
import { importTypeScript } from "./import-typescript.mjs";

const { sanitizeNextPath, getCanonicalOrigin } = await importTypeScript("utils/safe-redirect.ts");

test("sanitizeNextPath allows safe relative paths and blocks open redirects", () => {
  assert.equal(sanitizeNextPath("/dashboard"), "/dashboard");
  assert.equal(sanitizeNextPath("/dashboard/settings?tab=advanced"), "/dashboard/settings?tab=advanced");
  assert.equal(sanitizeNextPath("/login?verified=true"), "/login?verified=true");

  for (const unsafe of [
    "",
    null,
    undefined,
    "https://evil.example/steal",
    "//evil.example/steal",
    "/@evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "/dashboard\nLocation: https://evil.example",
  ]) {
    assert.equal(sanitizeNextPath(unsafe, "/dashboard"), "/dashboard");
  }
});

test("getCanonicalOrigin ignores untrusted forwarded headers and prefers NEXT_PUBLIC_SITE_URL", () => {
  const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const prevVercelUrl = process.env.VERCEL_URL;
  try {
    process.env.NEXT_PUBLIC_SITE_URL = "https://vellura.example/app/";
    const headers = new Headers({
      host: "attacker.example",
      "x-forwarded-host": "evil.example",
    });
    assert.equal(getCanonicalOrigin(headers), "https://vellura.example");

    delete process.env.NEXT_PUBLIC_SITE_URL;
    process.env.VERCEL_URL = "vellura-preview.vercel.app";
    assert.equal(getCanonicalOrigin(headers), "https://vellura-preview.vercel.app");
  } finally {
    if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
    if (prevVercelUrl === undefined) delete process.env.VERCEL_URL;
    else process.env.VERCEL_URL = prevVercelUrl;
  }
});
