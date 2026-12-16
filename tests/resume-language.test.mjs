import test from "node:test";
import assert from "node:assert/strict";
import { importTypeScript } from "./import-typescript.mjs";

const { buildResumeParsingPrompt } = await importTypeScript("utils/resume-prompt.ts");

const usage = {
  inputTokens: 1,
  inputTokenDetails: { noCacheTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
  outputTokens: 10,
  outputTokenDetails: { textTokens: 10, reasoningTokens: 0 },
  totalTokens: 11,
};

// The route is compiled with the real AI SDK, but every model call and the
// Supabase profile read are replaced with in-memory doubles.
globalThis.__resumeLanguage = { calls: [], texts: [], fail: false, userIndex: 0 };
const route = await importTypeScript("app/api/parse-resume/route.ts", {
  "@/utils/supabase/server": "export const createClient = async () => globalThis.__resumeLanguage.client;",
  "@/utils/byok": "export const parseStoredUserKeys = () => ({ google: 'test-google', groq: 'test-groq', openrouter: 'test-openrouter' });",
  "next/server": "export const NextResponse = Response;",
  "mammoth": "export default { extractRawText: async () => ({ value: '' }) };",
  "unpdf": "export const extractText = async () => ({ text: '' });",
  "@ai-sdk/google": "export const createGoogleGenerativeAI = () => (modelId) => ({ specificationVersion: 'v4', provider: 'google', modelId, supportedUrls: {}, doGenerate: async () => { throw new Error('network forbidden'); }, doStream: async () => { throw new Error('network forbidden'); } });",
  "@ai-sdk/openai": "export const createOpenAI = () => (modelId) => ({ specificationVersion: 'v4', provider: 'openai', modelId, supportedUrls: {}, doGenerate: async () => { throw new Error('network forbidden'); }, doStream: async () => { throw new Error('network forbidden'); } });",
  "ai": `export const generateText = async (options) => {
    const s = globalThis.__resumeLanguage;
    s.calls.push(options);
    if (s.fail) throw new Error('provider down');
    const text = s.texts.shift() ?? '';
    return { text, content: [], finishReason: 'stop', steps: [], usage: ${JSON.stringify(usage)} };
  };`,
});

const state = globalThis.__resumeLanguage;
state.client = {
  auth: { getUser: async () => ({ data: { user: { id: `language-test-user-${state.userIndex++}` } }, error: null }) },
  from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { byok_key: null }, error: null }) }) }) }),
};

function request({ autoTranslate, targetLanguage = "Spanish", text = "Jean Dupont\nIngénieur logiciel" }) {
  const form = new FormData();
  form.append("file", new File([text], "cv.txt", { type: "text/plain" }));
  form.append("autoTranslate", autoTranslate ? "true" : "false");
  form.append("targetLanguage", targetLanguage);
  return new Request("http://localhost/api/parse-resume", { method: "POST", body: form });
}

function reset(texts = [], fail = false) {
  state.calls.length = 0;
  state.texts.length = 0;
  state.texts.push(...texts);
  state.fail = fail;
}

test.afterEach(() => {
  reset();
});

const targets = ["Spanish", "English", "French", "Portuguese"];
const literalHeadings = [
  "Resumen Profesional", "Experiencia Laboral", "Habilidades Técnicas & Competencias", "Educación & Certificaciones", "Idiomas & Proyectos Destacados",
  "Technical & Core Skills", "Languages & Key Projects",
  "Profil Professionnel", "Expérience Professionnelle", "Compétences Techniques", "Formation & Certifications", "Langues & Projets",
  "Resumo Profissional", "Experiência Profissional", "Habilidades Técnicas", "Educação & Certificações", "Idiomas & Projetos",
];

test("autoTranslate=false yields the exact same prompt for all target languages, with neutral headings and no cover letter section", () => {
  const prompts = targets.map((targetLanguage) => buildResumeParsingPrompt({ autoTranslate: false, targetLanguage }));
  for (const prompt of prompts) assert.equal(prompt, prompts[0]);
  assert.match(prompts[0], /Preserve the original language of the document/);
  assert.match(prompts[0], /Do NOT translate or adapt content or section headings/);
  assert.ok(prompts[0].includes("Replace bracketed placeholders with real headings from the source, never print placeholders."));
  assert.match(prompts[0], /Render labels such as Tech\/Tools in the original language\./);
  assert.match(prompts[0], /Do NOT add sections, cover letters, or content that does not appear in the document/);
  assert.doesNotMatch(prompts[0], /CRITICAL TRANSLATION MANDATE/);
  assert.doesNotMatch(prompts[0], /Target Output Language:/);
  assert.doesNotMatch(prompts[0], /##\s*Cover Letter|coverHeading|coverNote|cover letter body/i);
  for (const heading of literalHeadings) assert.ok(!prompts[0].includes(heading), heading);
  for (const target of ["Spanish", "English", "French", "Portuguese", "SPANISH", "Lenguajes", "Infraestructura", "Herramientas", "Metodologías"]) {
    assert.ok(!prompts[0].includes(target), target);
  }
  for (const placeholder of [
    "## [Original heading for professional summary from the document]",
    "## [Original heading for work experience from the document]",
    "## [Original heading for core and technical skills from the document]",
    "## [Original heading for education and certifications from the document]",
    "## [Original heading for languages and projects from the document]",
  ]) {
    assert.ok(prompts[0].includes(placeholder), placeholder);
  }
});

test("autoTranslate=true keeps translation active and requests target headings without cover-letter section", () => {
  for (const [targetLanguage, expected] of [
    ["Spanish", ["Resumen Profesional", "Experiencia Laboral", "Habilidades Técnicas & Competencias", "Educación & Certificaciones", "Idiomas & Proyectos Destacados"]],
    ["English", ["Professional Summary", "Work Experience", "Technical & Core Skills", "Education & Certifications", "Languages & Key Projects"]],
    ["French", ["Profil Professionnel", "Expérience Professionnelle", "Compétences Techniques", "Formation & Certifications", "Langues & Projets"]],
    ["Portuguese", ["Resumo Profissional", "Experiência Profissional", "Habilidades Técnicas", "Educação & Certificações", "Idiomas & Projetos"]],
  ]) {
    const prompt = buildResumeParsingPrompt({ autoTranslate: true, targetLanguage });
    assert.match(prompt, /CRITICAL TRANSLATION MANDATE/);
    assert.ok(prompt.includes(`Target Output Language: ${targetLanguage.toUpperCase()}`));
    assert.match(prompt, /translate and adapt EVERYTHING/);
    for (const heading of expected) assert.ok(prompt.includes(`## ${heading}`), heading);
    assert.doesNotMatch(prompt, /Cover Letter|Original heading/);
    assert.ok(!prompt.includes("Original heading"));
  }
});

test("POST with autoTranslate=false forwards the same preservation prompt to every text candidate", async () => {
  const output = "# Jean Dupont\n\n## Profil\n\nIngénieur logiciel\n\n" + "Expérience texte ".repeat(30);
  reset([output]);
  const response = await route.POST(request({ autoTranslate: false, targetLanguage: "Spanish" }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.aiStructured, true);
  assert.ok(payload.resumeText.startsWith("# Jean Dupont"));
  assert.equal(state.calls.length, 1);
  for (const call of state.calls) {
    assert.equal(call.prompt, state.calls[0].prompt);
    assert.ok(call.prompt.includes("Preserve the original language of the document"));
    assert.ok(call.prompt.includes("## [Original heading for professional summary from the document]"));
    for (const heading of literalHeadings) assert.ok(!call.prompt.includes(heading), heading);
    assert.ok(!call.prompt.includes("## Cover Letter"));
  }
});

test("POST with autoTranslate=true and targetLanguage Spanish sends the translation prompt", async () => {
  const output = "# Jean Dupont\n\n## Resumen Profesional\n\n" + "Texto ".repeat(20);
  reset([output]);
  const response = await route.POST(request({ autoTranslate: true, targetLanguage: "Spanish" }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.aiStructured, true);
  assert.equal(payload.resumeText, output.trim());
  const sent = state.calls[0].prompt;
  assert.ok(sent.includes("CRITICAL TRANSLATION MANDATE"));
  assert.ok(sent.includes("Target Output Language: SPANISH"));
  assert.ok(sent.includes("## Resumen Profesional"));
});

test("POST falls back to local formatting when every AI candidate fails", async () => {
  reset([], true);
  const text = "Jean Dupont\nProfil Professionnel\nIngénieur logiciel\n" + "Expérience professionnelle".repeat(3);
  const response = await route.POST(request({ autoTranslate: false, targetLanguage: "Spanish", text }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.aiStructured, false);
  assert.ok(payload.resumeText.includes("Profil Professionnel"));
  assert.ok(payload.resumeText.includes("Ingénieur logiciel"));
  assert.equal(typeof payload.warning, "string");
  assert.ok(state.calls.length > 0);
  assert.ok(state.calls.every((call) => call.prompt === state.calls[0].prompt));
  assert.ok(state.calls.every((call) => call.prompt.includes("Preserve the original language of the document")));
});
