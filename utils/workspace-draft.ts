import type { DocumentIdentity } from "./document-autosave-queue";
import { isDocumentLanguage } from "./document-revisions";

export const DRAFT_STORAGE_KEY = "vellura_workspace_draft_v1";
export const OFFER_PARAM_NAME = "offer";

export type WorkspaceStorageLike = Pick<Storage, "getItem" | "setItem"> & {
  removeItem?: (key: string) => void;
};

export interface StoredWorkspaceDraft {
  jobDescription: string;
  tone: string;
  editedContent: string;
  document: DocumentIdentity | null;
  documentLanguage: string | null;
  documentTitle: string;
  model: string | null;
  reusedFromOfferId?: string | null;
}

export type WorkspaceDraftWriteResult =
  | { ok: true; key: string }
  | { ok: false; error: "unavailable" | "write-failed" | "invalid-input" };

export type PrepareReusedOfferResult =
  | { ok: true; key: string; offerId: string; reusedExisting: boolean }
  | { ok: false; error: "unavailable" | "read-failed" | "write-failed" | "invalid-input" };

export type WorkspaceDraftReadResult =
  | { ok: true; draft: StoredWorkspaceDraft | null }
  | { ok: false; error: "unavailable" | "read-failed" | "corrupt" };

/** Safely accesses window.sessionStorage because even the property getter can throw SecurityError. */
export function getWorkspaceSessionStorage(): WorkspaceStorageLike | null {
  try {
    if (typeof window === "undefined") return null;
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** Normalizes an offer identifier from URL params or documents. */
export function normalizeOfferId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Returns the scoped sessionStorage key for either the user's original workspace
 * draft or an isolated reused-offer workspace.
 */
export function getWorkspaceDraftKey(draftScope: string, offerId?: string | null): string {
  const safeScope = encodeURIComponent(draftScope || "local-preview");
  const baseKey = `${DRAFT_STORAGE_KEY}:${safeScope}`;
  const normalizedOfferId = normalizeOfferId(offerId);
  return normalizedOfferId ? `${baseKey}:offer:${encodeURIComponent(normalizedOfferId)}` : baseKey;
}

/** Builds a workspace URL carrying only the offer ID, never job posting text. */
export function buildOfferWorkspaceHref(baseHref: string, offerId: string): string {
  const normalizedOfferId = normalizeOfferId(offerId);
  const [pathname, rawSearch = ""] = baseHref.split("?");
  const params = new URLSearchParams(rawSearch);
  if (normalizedOfferId) {
    params.set(OFFER_PARAM_NAME, normalizedOfferId);
  } else {
    params.delete(OFFER_PARAM_NAME);
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** Builds the return URL to the original workspace draft while preserving non-offer params (e.g. preview). */
export function buildOriginalDraftHref(
  pathname: string,
  currentSearch: string | URLSearchParams
): string {
  const params = new URLSearchParams(
    typeof currentSearch === "string" ? currentSearch : currentSearch.toString()
  );
  params.delete(OFFER_PARAM_NAME);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** Builds a clean initial draft for a reused job posting with zero prior letter state. */
export function createReusedOfferDraft(
  offerId: string,
  jobDescription: string
): StoredWorkspaceDraft {
  return {
    jobDescription,
    tone: "professional",
    editedContent: "",
    document: null,
    documentLanguage: null,
    documentTitle: "",
    model: null,
    reusedFromOfferId: offerId,
  };
}

function parseDocumentIdentity(raw: unknown): DocumentIdentity | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.id !== "string" ||
    candidate.id.trim().length === 0 ||
    typeof candidate.revision !== "number" ||
    !Number.isSafeInteger(candidate.revision) ||
    candidate.revision <= 0 ||
    typeof candidate.content !== "string" ||
    !isDocumentLanguage(candidate.outputLanguage)
  ) {
    return null;
  }
  return {
    id: candidate.id,
    revision: candidate.revision,
    content: candidate.content,
    outputLanguage: candidate.outputLanguage,
  };
}

/** Safely reads and validates a stored workspace draft without masking storage errors. */
export function readWorkspaceDraft(
  storage: WorkspaceStorageLike | null | undefined,
  key: string
): WorkspaceDraftReadResult {
  if (!storage) return { ok: false, error: "unavailable" };

  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return { ok: false, error: "read-failed" };
  }

  if (raw === null) return { ok: true, draft: null };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "corrupt" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "corrupt" };
  }

  const record = parsed as Record<string, unknown>;
  const editedContent = typeof record.editedContent === "string" ? record.editedContent : "";
  const hasLetterContent = editedContent.trim().length > 0;

  return {
    ok: true,
    draft: {
      jobDescription: typeof record.jobDescription === "string" ? record.jobDescription : "",
      tone: typeof record.tone === "string" && record.tone.trim() ? record.tone : "professional",
      editedContent: hasLetterContent ? editedContent : "",
      document: hasLetterContent ? parseDocumentIdentity(record.document) : null,
      documentLanguage:
        typeof record.documentLanguage === "string" && record.documentLanguage.trim()
          ? record.documentLanguage
          : null,
      documentTitle: typeof record.documentTitle === "string" ? record.documentTitle : "",
      model: typeof record.model === "string" && record.model.trim() ? record.model : null,
      reusedFromOfferId: normalizeOfferId(record.reusedFromOfferId),
    },
  };
}

/** Writes a workspace draft and reads it back to confirm storage actually persisted it. */
export function writeWorkspaceDraft(
  storage: WorkspaceStorageLike | null | undefined,
  key: string,
  draft: StoredWorkspaceDraft
): WorkspaceDraftWriteResult {
  if (!storage) return { ok: false, error: "unavailable" };

  try {
    const serialized = JSON.stringify(draft);
    storage.setItem(key, serialized);
    if (storage.getItem(key) !== serialized) {
      return { ok: false, error: "write-failed" };
    }
    return { ok: true, key };
  } catch {
    return { ok: false, error: "write-failed" };
  }
}

/**
 * Prepares an isolated offer draft from History without touching the original workspace draft.
 * Reopening the same unmodified offer preserves existing isolated work; if the stored posting
 * was edited or corrupted, allocates a distinct isolated offer ID instead of overwriting it.
 */
export function prepareReusedOfferDraft(
  storage: WorkspaceStorageLike | null | undefined,
  params: { draftScope: string; offerId: string; jobDescription: string }
): PrepareReusedOfferResult {
  const normalizedOfferId = normalizeOfferId(params.offerId);
  if (!normalizedOfferId || typeof params.jobDescription !== "string" || !params.jobDescription.trim()) {
    return { ok: false, error: "invalid-input" };
  }

  for (let attempt = 1; attempt <= 50; attempt++) {
    const candidateOfferId = attempt === 1 ? normalizedOfferId : `${normalizedOfferId}~${attempt}`;
    const key = getWorkspaceDraftKey(params.draftScope, candidateOfferId);
    const existing = readWorkspaceDraft(storage, key);

    if (!existing.ok) {
      if (existing.error === "corrupt") continue;
      return { ok: false, error: existing.error };
    }

    if (existing.draft) {
      const hasWork = Boolean(existing.draft.editedContent.trim() || existing.draft.document !== null);
      const matchesOffer =
        (existing.draft.reusedFromOfferId ?? candidateOfferId) === candidateOfferId &&
        existing.draft.jobDescription === params.jobDescription;

      if (matchesOffer) {
        return { ok: true, key, offerId: candidateOfferId, reusedExisting: true };
      }

      if (hasWork || existing.draft.jobDescription.trim().length > 0) {
        continue;
      }
    }

    const cleanDraft = createReusedOfferDraft(candidateOfferId, params.jobDescription);
    const writeResult = writeWorkspaceDraft(storage, key, cleanDraft);
    if (!writeResult.ok) {
      return { ok: false, error: writeResult.error };
    }
    return { ok: true, key: writeResult.key, offerId: candidateOfferId, reusedExisting: false };
  }

  return { ok: false, error: "write-failed" };
}

/** Checks whether the user's original workspace draft contains recoverable content. */
export function hasSavedWorkspaceDraft(
  storage: WorkspaceStorageLike | null | undefined,
  draftScope: string
): boolean {
  const result = readWorkspaceDraft(storage, getWorkspaceDraftKey(draftScope, null));
  if (!result.ok || !result.draft) return false;
  return result.draft.jobDescription.trim().length > 0 || result.draft.editedContent.trim().length > 0;
}
