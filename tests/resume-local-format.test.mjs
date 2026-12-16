import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { importTypeScript } from "./import-typescript.mjs";

const { formatRawResumeTextLocally: format, getLocalResumeWarning } = await importTypeScript("utils/resume-local-format.ts");

test("plain/unsectioned text and short inputs remain intact without invented header/title", () => {
  for (const input of ["", " \r\n\t", "Ana", "Ana García\nIngeniera\nTexto libre sin secciones\nOtra línea", "Just one paragraph, without section headers."]) {
    assert.equal(format(input), input.replace(/\r\n?/g, "\n").trim());
  }
});

test("every input line survives once, including preamble, contacts, accents and bullets", () => {
  const lines = ["Érica São João", "Developer", "erica@example.com | +55 11 99999 1111", "github.com/erica", "Antes de cualquier sección", "Experiência profissional", "ACME 2020–2025", "• Ação com precisão", "- Reduced latency 40%", "* Maintained APIs", "+ Mentored peers", "1. First project", "Skills: TypeScript", "Experience building APIs", "Nota final 🛠️"];
  const result = format(lines.join("\r\n"));
  assert.deepEqual(result.split("\n").map((line) => line.replace(/^## /, "")), lines);
  assert.match(result, /## Experiência profissional/);
  assert.doesNotMatch(result, /## Skills: TypeScript|## Experience building APIs/);
  assert.equal(format(result), result);
});

test("standalone ES EN FR PT headings are recognized but never translated", () => {
  for (const heading of ["Educación", "Experiencia Laboral:", "Work Experience", "Professional Summary", "Expérience Professionnelle", "Formation", "Compétences", "Educação", "Formação", "Experiência Profissional", "Línguas"]) {
    assert.equal(format(`${heading}\nContenu original`), `## ${heading}\nContenu original`);
  }
});

test("existing markdown and meaningful blank lines remain intact", () => {
  const text = "# Name\n\n**Role**\n\n## Skills\n- TypeScript\n\nTail";
  assert.equal(format(text), text);
});

test("canonical names, aliases and locale codes select the correct local-only warning", () => {
  assert.equal(getLocalResumeWarning("Spanish"), getLocalResumeWarning("es-AR"));
  assert.equal(getLocalResumeWarning("Portuguese"), getLocalResumeWarning("pt-BR"));
  assert.equal(getLocalResumeWarning("French"), getLocalResumeWarning("fr"));
  assert.equal(getLocalResumeWarning("English"), getLocalResumeWarning("en"));
  assert.match(getLocalResumeWarning("Spanish"), /sin procesamiento por IA ni traducción/);
  assert.match(getLocalResumeWarning("Portuguese"), /sem processamento por IA nem tradução/);
});

test("route always warns on local fallback, accepts short text and does not expose raw fatal errors", async () => {
  const source = await readFile(new URL("../app/api/parse-resume/route.ts", import.meta.url), "utf8");
  assert.match(source, /formatRawResumeTextLocally\(rawExtractedText\)/);
  assert.match(source, /rawExtractedText\.trim\(\)\.length > 0/);
  assert.match(source, /aiStructured: false,\s+warning: getLocalResumeWarning\(targetLanguage\)/);
  assert.doesNotMatch(source, /warning: lastAiError|Error al procesar el archivo: \$\{message\}/);
});
