import type { LanguageType } from "@/utils/i18n/dictionaries";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";

export interface OfferHeadingProps {
  lang: string;
  desktopTitle: string;
  reused?: boolean;
}

const COMPACT_HEADING_COPY: Record<LanguageType, { lead: string; accent: string }> = {
  Spanish: { lead: "Pega", accent: "la oferta" },
  English: { lead: "Paste", accent: "the posting" },
  French: { lead: "Collez", accent: "l’offre" },
  Portuguese: { lead: "Cole", accent: "a vaga" },
};

const REUSED_HEADING_COPY: Record<LanguageType, { lead: string; accent: string }> = {
  Spanish: { lead: "Tu", accent: "oferta" },
  English: { lead: "Your", accent: "posting" },
  French: { lead: "Votre", accent: "offre" },
  Portuguese: { lead: "Sua", accent: "vaga" },
};

/** Responsive workspace heading: compact Newsreader prompt below `lg`, preserving `desktopTitle` on desktop. */
export function OfferHeading({ lang, desktopTitle, reused = false }: OfferHeadingProps) {
  const resolvedLang = normalizeOutputLanguage(lang, "Spanish");
  const { lead, accent } = (reused ? REUSED_HEADING_COPY : COMPACT_HEADING_COPY)[resolvedLang];

  return (
    <h1 className="min-w-0 font-serif text-[clamp(1.875rem,8.6vw,2.25rem)] font-medium leading-[1.12] tracking-[-0.025em] text-foreground text-balance lg:text-[2rem] lg:font-semibold lg:leading-[1.15] lg:tracking-[-0.02em]">
      <span className="lg:hidden">
        {lead} <em className="italic font-normal text-primary">{accent}</em>
      </span>
      <span className="hidden lg:inline">{desktopTitle}</span>
    </h1>
  );
}
