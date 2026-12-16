import test from "node:test";
import assert from "node:assert/strict";
import { importTypeScript } from "./import-typescript.mjs";

const { normalizePdfText, parseMarkdownBlocks, buildPdfFilename } = await importTypeScript("lib/pdf.ts");

test("normalizePdfText converts non-WinAnsi typography while keeping accented Latin-1 characters", () => {
  const raw = "<!-- TARGET: Studio Nord • Frontend -->\n\nEstimada dirección:\n\nTrabajé con “React” y ‘TypeScript’ — además de análisis…\n• Liderazgo técnico";
  const normalized = normalizePdfText(raw);

  assert.ok(!normalized.includes("TARGET:"));
  assert.ok(normalized.includes("dirección:"));
  assert.ok(normalized.includes('"React"'));
  assert.ok(normalized.includes("'TypeScript'"));
  assert.ok(normalized.includes("-- además"));
  assert.ok(normalized.includes("..."));
  assert.ok(normalized.includes("- Liderazgo técnico"));
});

test("parseMarkdownBlocks preserves headings, bullets, paragraphs, and inline bold spans", () => {
  const md = [
    "# Application for Senior Frontend Engineer",
    "",
    "Dear **Hiring Team**,",
    "",
    "- Reduced bundle size by **35%**.",
    "- Built accessible design systems.",
  ].join("\n");

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].type, "heading");
  assert.equal(blocks[1].type, "paragraph");
  assert.deepEqual(blocks[1].spans, [
    { text: "Dear ", bold: false },
    { text: "Hiring Team", bold: true },
    { text: ",", bold: false },
  ]);
  assert.equal(blocks[2].type, "bullet");
  assert.equal(blocks[3].type, "bullet");
});

test("buildPdfFilename creates clean slugs for accented company names and respects explicit filenames", () => {
  assert.equal(
    buildPdfFilename({ targetName: "Estudio Norte • Senior Engineer" }),
    "vellura-estudio-norte-senior-engineer.pdf"
  );
  assert.equal(
    buildPdfFilename({ targetName: "Café & Diseño" }),
    "vellura-cafe-diseno.pdf"
  );
  assert.equal(
    buildPdfFilename({ fileName: "custom-letter" }),
    "custom-letter.pdf"
  );
});

test("normalizePdfText preserves euro symbols and French oe ligatures cleanly", () => {
  const normalized = normalizePdfText("Objectif : 500 000 € de chiffre d'affaires et mise en œuvre complète (Œuvre).");
  assert.ok(normalized.includes("EUR"));
  assert.ok(normalized.includes("oeuvre"));
  assert.ok(normalized.includes("OEuvre"));
});

test("parseMarkdownBlocks keeps numbered list items and short closing signatures on separate lines", () => {
  const md = [
    "1. Lideré la migración a **Next.js 16**.",
    "2. Reduje latencia en **40%**.",
    "",
    "Atentamente,",
    "Ana Pérez",
  ].join("\n");

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].type, "paragraph");
  assert.equal(blocks[1].type, "paragraph");
  assert.equal(blocks[2].spans.map((s) => s.text).join(""), "Atentamente,");
  assert.equal(blocks[3].spans.map((s) => s.text).join(""), "Ana Pérez");
});
