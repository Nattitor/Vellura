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
