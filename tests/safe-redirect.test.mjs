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

test("getCanonicalOrigin ignores untrusted forwarded headers and prefers production domain over hashed VERCEL_URL", () => {
  const snapshot = {
    SITE_URL: process.env.SITE_URL,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
    VERCEL_URL: process.env.VERCEL_URL,
  };
  try {
    const headers = new Headers({
      host: "attacker.example",
      "x-forwarded-host": "evil.example",
    });

    delete process.env.SITE_URL;
    process.env.NEXT_PUBLIC_SITE_URL = "https://vellura.example/app/";
    assert.equal(getCanonicalOrigin(headers), "https://vellura.example");

    process.env.SITE_URL = "https://runtime.vellura.example/path";
    assert.equal(getCanonicalOrigin(headers), "https://runtime.vellura.example");

    delete process.env.SITE_URL;
    delete process.env.NEXT_PUBLIC_SITE_URL;
    process.env.VERCEL_ENV = "production";
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "vellura-ai.vercel.app";
    process.env.VERCEL_URL = "vellura-bstc3exqd-nattitors-projects.vercel.app";
    assert.equal(getCanonicalOrigin(headers), "https://vellura-ai.vercel.app");

    process.env.VERCEL_ENV = "preview";
    assert.equal(
      getCanonicalOrigin(headers),
      "https://vellura-bstc3exqd-nattitors-projects.vercel.app",
    );

    delete process.env.VERCEL_ENV;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    process.env.VERCEL_URL = "vellura-preview.vercel.app";
    assert.equal(getCanonicalOrigin(headers), "https://vellura-preview.vercel.app");
  } finally {
    for (const [key, value] of Object.entries(snapshot)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
