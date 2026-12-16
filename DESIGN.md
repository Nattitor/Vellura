# Vellura — Design System (`Editorial Paper & Ink Desk`)

## Direction & Philosophy
Vellura is designed as a calm editorial writing desk, not a dark-neon AI wrapper.
- **Primary mode**: Light archival desk (`#F6F3EC`) with warm off-white surfaces (`#FCFBF8`) and deep Prussian-navy ink (`#1B365D`) for primary actions.
- **Optional mode**: Warm charcoal Dark Ink (`#141311` desk, `#1C1A17` surfaces, `#C9D9EC` slate-ink accent), user-selectable via `next-themes`.
- **Stationery invariant**: Cover letter drafts always open on an archival paper canvas (`--paper: #FFFFFF` / `#FAF8F4` with `--paper-foreground: #181614` ink) so candidates review and edit letters close to how hiring managers read them.

## Typography
- **Editorial Serif (`Newsreader`)** (`--font-serif`, `--font-heading`): Page headings, landing/auth display titles, and cover letter manuscripts (`LetterSheet`).
- **UI Sans (`Plus Jakarta Sans`)** (`--font-sans`): Navigation, controls, forms, and resume editing.
- **Technical Mono (`IBM Plex Mono`)** (`--font-mono`): Reserved strictly for API keys, endpoint URLs, and raw model IDs — never for resumes or document titles.
- **Type floor**: Minimum UI text size is `12px` (`text-xs`), with `tabular-nums` on quotas, counts, and dates, `text-balance` on headings, and `text-pretty` on supporting copy.

## Craft Bans (Never Re-Introduce)
- No purple/cyan neon palettes (`#8B5CF6`, `#06B6D4`), blur orbs, glassmorphism (`backdrop-blur`), laser hairlines, or zero-offset `shadow-[0_0_...]` glows.
- No kickers or eyebrows above headings, no nested bordered cards, and no hero-metric KPI card grids.
- No emojis standing in for UI icons or `<Sparkles />` / `<Zap />` clichés.
- No `0.01ms` global reduced-motion kill; `prefers-reduced-motion` preserves subtle opacity/color transitions while suppressing movement.

## Interactive Standards
- Minimum `44×44px` (`touch-target` / `min-h-11`) touch targets on mobile controls.
- Base UI `@base-ui/react/dialog` powers all modals and slide-over drawers (`Sheet`, `Dialog`, `OnboardingWizard`) with focus trapping and Escape dismissal.
- PDF export (`lib/pdf.ts`) normalizes non-WinAnsi punctuation while preserving Latin-1 accents and renders structured serif typography.
