import { normalizeOutputLanguage } from "./i18n/normalize-language";

// Match complete standalone headings only: prose such as "Experience building
// APIs" or "Skills: TypeScript" must never disappear as a mistaken heading.
const sectionHeadings = new Set([
  "resumen", "resumen profesional", "perfil", "perfil profesional", "sobre mi",
  "summary", "professional summary", "profile", "about me",
  "profil", "profil professionnel", "a propos de moi",
  "resumo", "resumo profissional", "sobre mim",
  "experiencia", "experiencia laboral", "experiencia profesional",
  "experience", "work experience", "professional experience", "employment", "employment history",
  "experience professionnelle", "experiences professionnelles", "historique professionnel",
  "experiencia profissional", "experiencias profissionais",
  "habilidades", "competencias", "habilidades y competencias", "tecnologias",
  "skills", "core skills", "technical skills", "technologies", "competences", "competences techniques",
  "habilidades e competencias", "competencias tecnicas",
  "educacion", "formacion", "formacion academica", "estudios", "certificaciones",
  "education", "education & certifications", "certifications",
  "formation", "diplomes", "formation & diplomes", "educacao", "formacao", "certificacoes",
  "proyectos", "projects", "portfolio", "portafolio", "projets", "projetos",
  "idiomas", "languages", "langues", "linguas",
]);

/** Local formatting is deliberately lossless and never translates or invents
 * a name, title, summary, contact block, achievement, or job grouping. */
export function formatRawResumeTextLocally(rawText: string): string {
  return rawText.replace(/\r\n?/g, "\n").split("\n").map((line) => {
    const text = line.trim();
    if (!text) return "";
    // Existing Markdown (including bullets) is content, not a candidate header.
    if (/^(?:#{1,6}\s|[-*+•]\s|\d+[.)]\s)/u.test(text)) return text;
    const candidate = text.replace(/:$/, "").normalize("NFD")
      .replace(/\p{M}/gu, "").toLowerCase();
    return sectionHeadings.has(candidate) ? `## ${text}` : text;
  }).join("\n").trim();
}

const localWarnings = {
  Spanish: "Se importó el texto con formato local, sin procesamiento por IA ni traducción. Revisa el contenido antes de guardarlo.",
  English: "Text was imported with local formatting, without AI processing or translation. Review the content before saving.",
  French: "Le texte a été importé avec une mise en forme locale, sans traitement par IA ni traduction. Vérifiez le contenu avant de l’enregistrer.",
  Portuguese: "O texto foi importado com formatação local, sem processamento por IA nem tradução. Revise o conteúdo antes de salvar.",
};

export function getLocalResumeWarning(language: unknown): string {
  return localWarnings[normalizeOutputLanguage(language)];
}
