export const MAX_DOCUMENT_CONTENT_LENGTH = 60_000;
export const DOCUMENT_LANGUAGES = ["Spanish", "English", "French", "Portuguese"] as const;
export type DocumentLanguage = typeof DOCUMENT_LANGUAGES[number];
export type DocumentErrorCode = "AUTH" | "CONFLICT" | "UNAVAILABLE" | "INVALID";
export type DocumentActionError = { error: string; code: DocumentErrorCode };
export interface SaveDocumentRevisionInput {
  documentId: string;
  content: string;
  expectedRevision: number;
  outputLanguage: DocumentLanguage;
}
export interface DocumentRevision {
  documentId: string;
  revision: number;
  content: string;
  outputLanguage: DocumentLanguage | null;
  model: string;
  createdAt: string;
}
export type SaveDocumentRevisionResult = { success: true; documentId: string; revision: number; content: string; outputLanguage: DocumentLanguage } | DocumentActionError;
export type GetDocumentRevisionsResult = { success: true; revisions: DocumentRevision[] } | DocumentActionError;

export function isDocumentId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
export function isDocumentLanguage(value: unknown): value is DocumentLanguage {
  return DOCUMENT_LANGUAGES.some(language => language === value);
}
export function isSaveDocumentRevisionInput(input: unknown): input is SaveDocumentRevisionInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const value = input as Record<string, unknown>;
  return isDocumentId(value.documentId) && typeof value.content === "string" &&
    value.content.trim().length > 0 && value.content.length <= MAX_DOCUMENT_CONTENT_LENGTH &&
    typeof value.expectedRevision === "number" && Number.isSafeInteger(value.expectedRevision) &&
    value.expectedRevision > 0 && value.expectedRevision < Number.MAX_SAFE_INTEGER && isDocumentLanguage(value.outputLanguage);
}
export function documentActionError(code: DocumentErrorCode): DocumentActionError {
  const messages = {
    AUTH: "Inicia sesión para acceder al documento.",
    CONFLICT: "El documento cambió. Recarga la versión más reciente antes de guardar.",
    UNAVAILABLE: "No se pudo acceder al documento. Conserva tu borrador e inténtalo de nuevo.",
    INVALID: "El documento o los datos de la versión no son válidos.",
  };
  return { error: messages[code], code };
}
