# Vellura — Product Context

## Purpose
Vellura is a career correspondence application for writing, editing, archiving, and exporting tailored cover letters from a stored resume and a target job posting.

## Surfaces & Modes
- **Landing (`/`)** — *Persuade*: Editorial introduction with a real resume + role -> paper cover letter specimen and transparent free-tier terms (5 letters/day, no credit card required).
- **Auth (`/login`)** — *Persuade / Operate*: Email/password and Google OAuth access with language and theme controls.
- **Workspace (`/dashboard`)** — *Operate*: Context strip (saved resume status + inline letter language), tone selector, job posting input with non-blocking sanity hints, discreet writing-mode toggle (`Fast` / `Thorough` + optional BYOK engine drawer), streaming draft with Stop, editable archival stationery sheet (`LetterSheet`), post-draft refinements, and A4 PDF export.
- **Applications (`/dashboard/history`)** — *Operate*: Searchable chronological archive of past letters, original job posting inspection, one-click `"Reuse in workspace"`, and PDF export.
- **Settings (`/dashboard/settings`)** — *Operate*: Resume management (PDF/DOCX/TXT/MD upload + local/AI extraction), UI & letter language preferences, Light Paper / Dark Ink appearance toggle, security/password management + self-service account deletion, and optional encrypted BYOK provider keys.

## Users & Languages
- Target users are job seekers across English, Spanish, French, and Portuguese who want clear, factual cover letters grounded in their real work without prompt-engineering jargon.

## Security & Quota Architecture
- Supabase SSR Auth + Postgres RLS isolate `profiles` and `documents` per `auth.uid()`.
- Free daily quota (`5` letters/day, resetting at `00:00 UTC`) is enforced atomically via `consume_limit_and_save_document` and protected against direct client `UPDATE`s via `protect_profile_quota_columns` trigger (`supabase/schema.sql`).
- Personal BYOK API keys are AES-256-GCM encrypted server-side (`utils/byok.ts`) and never returned to the browser.
- Custom API endpoints require public HTTPS URLs with DNS-pinned validation (`utils/custom-api-transport.ts`).
