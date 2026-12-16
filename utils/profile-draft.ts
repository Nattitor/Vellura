export const MAX_PROFILE_DRAFT_LENGTH = 60_000;
const VERSION = 1;

export type ProfileDraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function profileDraftKey(scope: string): string {
  return `vellura:profile-draft:v${VERSION}:${encodeURIComponent(scope)}`;
}

export function readProfileDraft(storage: ProfileDraftStorage, scope: string, savedResume: string): { text: string | null; available: boolean } {
  try {
    const raw = storage.getItem(profileDraftKey(scope));
    if (raw === null) return { text: null, available: true };
    if (raw.length > MAX_PROFILE_DRAFT_LENGTH * 6 + 200) return { text: null, available: true };
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || !("version" in value) || value.version !== VERSION || !("text" in value) || typeof value.text !== "string" || value.text.length > MAX_PROFILE_DRAFT_LENGTH) {
      return { text: null, available: true };
    }
    return { text: value.text === savedResume ? null : value.text, available: true };
  } catch {
    return { text: null, available: false };
  }
}

// Called only after restoration. A failed write must not imply a protected draft.
export function writeProfileDraft(storage: ProfileDraftStorage, scope: string, text: string, savedResume: string): boolean {
  if (typeof text !== "string" || text.length > MAX_PROFILE_DRAFT_LENGTH) return false;
  try {
    if (text === savedResume) storage.removeItem(profileDraftKey(scope));
    else storage.setItem(profileDraftKey(scope), JSON.stringify({ version: VERSION, text }));
    return true;
  } catch {
    return false;
  }
}
