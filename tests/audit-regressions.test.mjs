import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { importTypeScript } from "./import-typescript.mjs";

const { languageTypeToBcp47 } = await importTypeScript("utils/i18n/bcp47.ts");

test("Intl.DateTimeFormat works for all supported LanguageType values via languageTypeToBcp47", () => {
  const sampleDate = new Date("2026-04-01T12:00:00Z");
  for (const lang of ["English", "Spanish", "French", "Portuguese"]) {
    const locale = languageTypeToBcp47(lang);
    const formatted = new Intl.DateTimeFormat(locale).format(sampleDate);
    assert.ok(formatted.length > 0, `Expected formatted date for ${lang} (${locale})`);
  }
});

test("ModelSelectionDrawer formats updatedAt using languageTypeToBcp47 instead of raw language name", () => {
  const source = fs.readFileSync("components/dashboard/ModelSelectionDrawer.tsx", "utf8");
  assert.match(source, /Intl\.DateTimeFormat\(languageTypeToBcp47\(language\)\)/);
  assert.doesNotMatch(source, /Intl\.DateTimeFormat\(language\.slice\(0,\s*2\)/);
});

test("Standard mode isolates platform keys from BYOK keys and aligns X-AI-Model fallback tag", () => {
  const source = fs.readFileSync("app/api/generate/route.ts", "utf8");
  assert.match(source, /const effectiveUserKeys\s*=\s*isExpert\s*\?\s*userKeys\s*:\s*\{\}/);
  assert.match(source, /candidate\.isFallback\s*\?\s*`\$\{candidate\.modelName\} \(Fallback\)`/);
});

test("Password reset flow redirects to Security settings tab with recovery flag", () => {
  const authActions = fs.readFileSync("app/actions/auth.ts", "utf8");
  assert.match(authActions, /\/dashboard\/settings\?tab=security&recovery=1/);
});

test("Resume parser routes sparse PDFs to multimodal candidates first and enforces length bound", () => {
  const route = fs.readFileSync("app/api/parse-resume/route.ts", "utf8");
  assert.match(route, /SPARSE_PDF_TEXT_THRESHOLD/);
  assert.match(route, /MAX_RESUME_CHARS/);
  assert.match(route, /canMultimodalPdf/);
});

test("SQL quota reset uses explicit UTC date in both schema.sql and migration_document_revisions.sql", () => {
  const schema = fs.readFileSync("supabase/schema.sql", "utf8");
  const migration = fs.readFileSync("supabase/migration_document_revisions.sql", "utf8");
  assert.match(schema, /\(NOW\(\)\s+AT\s+TIME\s+ZONE\s+'UTC'\)::date/i);
  assert.match(migration, /\(NOW\(\)\s+AT\s+TIME\s+ZONE\s+'UTC'\)::date/i);
});

test("Dashboard workflows avoid native window.confirm dialogs", () => {
  for (const file of [
    "components/dashboard/DocumentRevisionControls.tsx",
    "components/dashboard/GenerateWorkspace.tsx",
    "components/dashboard/ProfileForm.tsx",
  ]) {
    const content = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(content, /window\.confirm\s*\(/, `${file} must not call window.confirm`);
  }
});

test("classifyGenerationError distinguishes session, network, quota, invalid_key, busy, and unknown with and without BYOK", async () => {
  const { classifyGenerationError } = await importTypeScript("utils/generation-error.ts");

  assert.equal(classifyGenerationError({ status: 401, message: "Unauthorized", isUsingOwnKey: false }).cause, "session");
  assert.equal(classifyGenerationError({ status: 401, message: "Session expired", isUsingOwnKey: true }).cause, "session");
  assert.equal(classifyGenerationError({ status: null, message: "Failed to fetch", isUsingOwnKey: true }).cause, "network");
  assert.equal(classifyGenerationError({ status: null, message: "Failed to fetch", isUsingOwnKey: false }).cause, "network");
  assert.equal(classifyGenerationError({ status: 429, message: "Daily limit reached", isUsingOwnKey: false }).cause, "quota");
  assert.equal(classifyGenerationError({ status: 403, message: "invalid_api_key", isUsingOwnKey: true }).cause, "invalid_key");
  assert.equal(classifyGenerationError({ status: 503, message: "Service overloaded", isUsingOwnKey: false }).cause, "service_busy");
  assert.equal(classifyGenerationError({ status: 500, message: "Unexpected error", isUsingOwnKey: true }).cause, "unknown");
  assert.equal(classifyGenerationError({ status: null, message: null, isUsingOwnKey: false }).cause, "unknown");
});

test("Impeccable critique UX contracts stay intact across workspace, landing, login, history, and i18n", () => {
  const workspace = fs.readFileSync("components/dashboard/GenerateWorkspace.tsx", "utf8");
  assert.match(workspace, /id="revision-cost-note"/);
  assert.match(workspace, /aria-describedby="revision-cost-note"/);
  assert.match(workspace, /disabled=\{quotaExhausted\}/);
  assert.match(workspace, /documentCopy\.offerSessionOnlyHint/);
  assert.match(workspace, /documentCopy\.openQuickSetup/);

  const dictionaries = fs.readFileSync("utils/i18n/dictionaries.ts", "utf8");
  assert.doesNotMatch(dictionaries, /env[ií]os ilimitados/i);
  assert.match(dictionaries, /Se aplican los límites y tarifas de tu proveedor/);

  const loginPage = fs.readFileSync("app/login/page.tsx", "utf8");
  assert.match(loginPage, /order-1 md:order-2/);
  assert.match(loginPage, /py-6 md:py-10/);

  const langSelect = fs.readFileSync("components/ui/LanguageQuickSelect.tsx", "utf8");
  assert.match(langSelect, /currentOption\.label/);

  const historyList = fs.readFileSync("app/dashboard/history/HistoryList.tsx", "utf8");
  assert.match(historyList, /<span className="hidden sm:inline text-xs font-medium">PDF<\/span>/);

  const landing = fs.readFileSync("components/landing/LandingPage.tsx", "utf8");
  assert.match(landing, /<footer[\s\S]*\/login\?mode=signup[\s\S]*\/login/);
});
