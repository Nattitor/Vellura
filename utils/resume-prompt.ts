import type { LanguageType } from "./i18n/dictionaries";

// Only an explicit translation request may supply translated heading wording.
const headingNames: Record<LanguageType, string[]> = {
  Spanish: ["Resumen Profesional", "Experiencia Laboral", "Habilidades Técnicas & Competencias", "Educación & Certificaciones", "Idiomas & Proyectos Destacados"],
  English: ["Professional Summary", "Work Experience", "Technical & Core Skills", "Education & Certifications", "Languages & Key Projects"],
  French: ["Profil Professionnel", "Expérience Professionnelle", "Compétences Techniques", "Formation & Certifications", "Langues & Projets"],
  Portuguese: ["Resumo Profissional", "Experiência Profissional", "Habilidades Técnicas", "Educação & Certificações", "Idiomas & Projetos"],
};

export function buildResumeParsingPrompt({
  autoTranslate,
  targetLanguage,
}: {
  autoTranslate: boolean;
  targetLanguage: LanguageType;
}): string {
  const languageInstruction = autoTranslate
    ? `CRITICAL TRANSLATION MANDATE:
- Target Output Language: ${targetLanguage.toUpperCase()}.
- You MUST translate and adapt EVERYTHING (job titles, descriptions, achievements, responsibilities, section headers, technical summaries) COMPLETELY and STRICTLY into ${targetLanguage}.
- Absolutely NO untranslated source text (e.g. if target is Spanish, translate "Software Engineer" to "Ingeniero de Software", "Lead Backend" to "Líder Backend", "Developed REST APIs" to "Desarrollé APIs REST", etc.).
- Maintain pristine grammar, spelling, and professional vocabulary in ${targetLanguage}.`
    : `LANGUAGE REQUIREMENT:
- Preserve the original language of the document exactly as written.
- Do NOT translate or adapt content or section headings to any other language.
- Output every section heading in the document's original language. Replace bracketed placeholders with real headings from the source, never print placeholders. Render labels such as Tech/Tools in the original language.
- Do NOT add sections, cover letters, or content that does not appear in the document.`;

  const headings = autoTranslate
    ? headingNames[targetLanguage] ?? headingNames.Spanish
    : [
        "[Original heading for professional summary from the document]",
        "[Original heading for work experience from the document]",
        "[Original heading for core and technical skills from the document]",
        "[Original heading for education and certifications from the document]",
        "[Original heading for languages and projects from the document]",
      ];

  return `You are an elite career strategist and executive resume architect.
Your task is to transform and structure this raw resume into a pristine, executive-level Master Resume in clean GitHub Flavored Markdown.

${languageInstruction}

STRUCTURE & FORMATTING SPECIFICATIONS:
1. Header:
# [Full Name]
**[Current / Target Professional Role or Title]**
[Location] | [Email] | [Phone] | [LinkedIn / Portfolio]

2. Professional Summary:
## ${headings[0]}
[A compelling 3-4 sentence narrative highlighting core expertise, years of experience, unique strengths, and major impact.]

3. Work Experience (reverse chronological, highly detailed):
## ${headings[1]}
### [Job Title] — [Company Name]
*[Location or Remote] • [Start Month/Year] – [End Month/Year or Present]*
- [Action-driven, quantified achievement or key responsibility]
- [Major milestone, system designed, or measurable business outcome]
- **Tech/Tools:** [Key technologies utilized in this role]

4. Core & Technical Skills:
## ${headings[2]}
- **[Category 1]:** [Item 1, Item 2, Item 3]
- **[Category 2]:** [Item 1, Item 2, Item 3]
- **[Category 3]:** [Item 1, Item 2, Item 3]

5. Education & Certifications:
## ${headings[3]}
- **[Degree / Title]** — [University / Institution], *[Year]*
- **[Certification Name]** — [Issuing Entity], *[Year]*

6. Languages & Projects (if present):
## ${headings[4]}
- **[Language]:** [Proficiency Level]
- **[Project Name]:** [Brief description and link/impact]

CRITICAL FORMATTING & SPACING RULES:
- Separate distinct sections and jobs with a single blank line. Do not create huge empty gaps.
- Do NOT abbreviate or truncate past roles or accomplishments.
- Clean up any raw PDF artifacts, broken lines, weird spacing, or misplaced punctuation.
- Output ONLY the clean markdown resume text. Do NOT include introductory greetings or closing notes.`;
}
