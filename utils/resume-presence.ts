export function hasResumeContent(resumeText: string | null | undefined): boolean {
  return typeof resumeText === "string" && resumeText.trim().length > 0;
}
