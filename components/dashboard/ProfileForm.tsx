"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { updateResume } from "@/app/actions/profile";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Loader2,
  CheckCircle2,
  Camera,
  Trash2,
  User,
  FileUp,
  UploadCloud,
  ShieldCheck,
} from "lucide-react";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { useLanguage } from "@/components/providers/language-provider";
import { useAvatar } from "@/components/providers/avatar-provider";
import { languageLabels } from "@/utils/i18n/dictionaries";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MAX_PROFILE_DRAFT_LENGTH, readProfileDraft, writeProfileDraft } from "@/utils/profile-draft";
import { getProfileDraftCopy } from "@/utils/i18n/profile-draft-copy";

type ProfileFormProps = {
  initialResume?: string;
  outputLanguage?: string;
  draftScope?: string;
};

export function ProfileForm(props: ProfileFormProps) {
  return <ScopedProfileForm key={props.draftScope || "local-preview"} {...props} />;
}

function ScopedProfileForm({
  initialResume = "",
  outputLanguage = "English",
  draftScope = "local-preview",
}: ProfileFormProps) {
  const router = useRouter();
  const { language, outputLanguage: contextOutputLang, t } = useLanguage();
  const copy = getProfileDraftCopy(language);
  const targetOutputLang = normalizeOutputLanguage(
    contextOutputLang || outputLanguage,
    language
  );
  const localizedTargetLangName =
    languageLabels[language]?.[targetOutputLang] || targetOutputLang;

  const { avatarUrl, uploadAvatar, removeAvatar } = useAvatar();
  const avatarFileInputRef = useRef<HTMLInputElement>(null);
  const cvFileInputRef = useRef<HTMLInputElement>(null);

  const [resume, setResume] = useState(initialResume);
  const [savedResume, setSavedResume] = useState(initialResume);
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [isParsing, setIsParsing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [autoTranslate, setAutoTranslate] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [draftAvailable, setDraftAvailable] = useState(true);
  const [restored, setRestored] = useState(false);
  const [previousInitialResume, setPreviousInitialResume] = useState(initialResume);
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const mountedRef = useRef(false);
  const operationRef = useRef(false);
  const parseAbortRef = useRef<AbortController | null>(null);

  // RSC refresh may update the saved baseline, never overwrite pending local edits.
  if (previousInitialResume !== initialResume) {
    setPreviousInitialResume(initialResume);
    setSavedResume(initialResume);
    if (resume === savedResume) setResume(initialResume);
  }

  const hasUnsavedChanges = resume !== savedResume;

  useEffect(() => {
    mountedRef.current = true;
    // Browser storage is read only after hydration, before editing or writing.
    /* eslint-disable react-hooks/set-state-in-effect */
    try {
      const draft = readProfileDraft(window.sessionStorage, draftScope, initialResume);
      if (draft.text !== null) {
        setResume(draft.text);
        setRestored(true);
      }
      setDraftAvailable(draft.available);
    } catch {
      setDraftAvailable(false);
    }
    setDraftReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => {
      mountedRef.current = false;
      parseAbortRef.current?.abort();
      // A server save cannot be cancelled here. Keep its draft until a later
      // mount can compare it with the actual saved server value.
    };
    // ScopedProfileForm remounts for a different identity. Prop refresh is handled above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftScope]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges]);

  const persistDraft = (text: string, baseline = savedResume) => {
    try {
      setDraftAvailable(writeProfileDraft(window.sessionStorage, draftScope, text, baseline));
    } catch {
      setDraftAvailable(false);
    }
  };

  const changeResume = (text: string) => {
    if (!draftReady) return;
    setResume(text);
    setStatus("idle");
    setRestored(false);
    persistDraft(text);
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await uploadAvatar(file);
      e.target.value = "";
    }
  };

  const executeCVUpload = async (file: File) => {
    if (!file || !draftReady || operationRef.current) return;

    operationRef.current = true;
    const controller = new AbortController();
    parseAbortRef.current = controller;
    setIsParsing(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("autoTranslate", autoTranslate ? "true" : "false");
    formData.append("targetLanguage", targetOutputLang);
    formData.append("uiLanguage", language);

    try {
      const response = await fetch("/api/parse-resume", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || t.settings.cvError);
      }

      const data = (await response.json()) as { resumeText?: string; warning?: string };
      if (!mountedRef.current || controller.signal.aborted) return;
      if (typeof data.resumeText !== "string" || !data.resumeText.trim() || data.resumeText.length > MAX_PROFILE_DRAFT_LENGTH) throw new Error(copy.invalidImport);
      changeResume(data.resumeText);
      toast.info(copy.imported);
      if (data.warning) toast.warning(data.warning);
    } catch (err: unknown) {
      if (!mountedRef.current || controller.signal.aborted) return;
      console.error("Resume parsing error:", err);
      toast.error(err instanceof Error ? err.message : t.settings.cvError);
    } finally {
      operationRef.current = false;
      if (mountedRef.current) setIsParsing(false);
    }
  };

  const handleCVUpload = async (file: File) => {
    if (!file || !draftReady || operationRef.current) return;

    const allowedExtensions = [".pdf", ".docx", ".txt", ".md"];
    const hasValidExtension = allowedExtensions.some((ext) =>
      file.name.toLowerCase().endsWith(ext)
    );

    if (!hasValidExtension) {
      toast.error(t.settings.cvError);
      return;
    }

    if (resume.trim()) {
      setPendingUploadFile(file);
      return;
    }

    await executeCVUpload(file);
  };

  const handleCVFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleCVUpload(file);
      e.target.value = "";
    }
  };

  const handleSave = () => {
    if (!draftReady || !hasUnsavedChanges || operationRef.current || draftScope === "local-preview") return;
    operationRef.current = true;
    const submittedResume = resume;
    persistDraft(submittedResume);
    setStatus("idle");
    setErrorMessage("");

    startTransition(async () => {
      try {
        const result = await updateResume(submittedResume);
        if (!mountedRef.current) return;
        if (result.error) {
          setStatus("error");
          setErrorMessage(result.error);
        } else {
          setSavedResume(submittedResume);
          persistDraft(submittedResume, submittedResume);
          setRestored(false);
          setStatus("success");
          toast.success(t.settings.saved);
          router.refresh();
        }
      } catch {
        if (!mountedRef.current) return;
        setStatus("error");
        setErrorMessage(copy.saveError);
      } finally {
        operationRef.current = false;
      }
    });
  };

  return (
    <div className="w-full flex flex-col gap-8">
      {/* Stored Resume (primary task — first in DOM & visual order) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void handleCVUpload(file);
        }}
        className={`w-full flex flex-col space-y-5 relative overflow-hidden transition-colors ${
          isDragging ? "ring-2 ring-primary bg-accent/30 rounded-lg" : ""
        }`}
      >
        <input
          type="file"
          ref={cvFileInputRef}
          onChange={handleCVFileChange}
          accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          className="hidden"
        />

        {isDragging && (
          <div className="absolute inset-0 bg-card/95 z-30 flex flex-col items-center justify-center gap-3 border-2 border-dashed border-primary rounded-lg">
            <UploadCloud className="w-8 h-8 text-primary" aria-hidden="true" />
            <p className="text-sm font-semibold text-foreground">{t.settings.dragDropText}</p>
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="font-serif text-2xl font-normal tracking-[-0.015em] text-foreground text-balance">
                {t.settings.masterResume}
              </h2>
              {hasUnsavedChanges && (
                <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                  · {t.settings.unsavedChanges}
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground max-w-xl text-pretty">
              {t.settings.masterResumeDesc}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-muted-foreground hover:text-foreground border border-border bg-card px-3 min-h-11 rounded-lg">
              <input
                type="checkbox"
                checked={autoTranslate}
                onChange={(e) => setAutoTranslate(e.target.checked)}
                className="w-4 h-4 rounded border-input accent-[var(--primary)] cursor-pointer"
              />
              <span>
                {t.settings.autoTranslateLabel}{" "}
                <strong className="text-foreground font-semibold">{localizedTargetLangName}</strong>
              </span>
            </label>

            <Button
              type="button"
              onClick={() => cvFileInputRef.current?.click()}
              disabled={!draftReady || isParsing || isPending}
              className="text-xs px-4 min-h-11 font-medium flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto"
            >
              {isParsing ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileUp className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isParsing ? t.settings.parsingCV : t.settings.uploadCV}</span>
            </Button>
          </div>
        </div>

        {isParsing && (
          <div
            role="status"
            aria-live="polite"
            className="w-full bg-secondary/60 border border-border rounded-lg p-5 flex items-center justify-center gap-3 text-sm font-medium text-foreground"
          >
            <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden="true" />
            <span>{t.settings.parsingCV}</span>
          </div>
        )}

        <div className="flex flex-col space-y-4">
          <p id="resume-draft-status" role="status" className="text-sm text-muted-foreground text-pretty">
            {!draftReady ? copy.loading : !draftAvailable ? copy.unavailable : hasUnsavedChanges ? (restored ? copy.restored : copy.local) : draftScope === "local-preview" ? copy.preview : null}
          </p>
          <Label htmlFor="master-resume" className="sr-only">
            {t.settings.masterResume}
          </Label>
          <Textarea
            id="master-resume"
            value={resume}
            onChange={(e) => changeResume(e.target.value)}
            maxLength={MAX_PROFILE_DRAFT_LENGTH}
            aria-describedby="resume-draft-status"
            placeholder={t.settings.masterResumePlaceholder}
            className="min-h-[220px] sm:min-h-[340px] resize-y bg-card font-sans text-base sm:text-sm leading-relaxed"
            disabled={!draftReady || isPending || isParsing}
          />

          {status === "error" && (
            <p role="alert" className="text-sm text-destructive-text">
              {errorMessage}
            </p>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span className="text-pretty">{t.workspace.privacyBadge}</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              {hasUnsavedChanges && (
                <Button type="button" variant="outline" disabled={isPending || isParsing} className="min-h-11 cursor-pointer" onClick={() => changeResume(savedResume)}>
                  {copy.discard}
                </Button>
              )}
              <Button
                type="button"
                onClick={handleSave}
                disabled={!draftReady || isPending || isParsing || !hasUnsavedChanges || draftScope === "local-preview"}
                className="min-h-11 px-5 text-sm font-medium w-full sm:w-auto cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : status === "success" ? (
                  <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden="true" />
                ) : null}
                <span>{status === "success" ? t.settings.saved : t.settings.saveContext}</span>
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Profile Photo (secondary — cleanly below CV in both DOM & visual flow) */}
      <div className="w-full border-t border-border pt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <input
            type="file"
            ref={avatarFileInputRef}
            onChange={handleAvatarFileChange}
            accept="image/png, image/jpeg, image/webp"
            className="hidden"
          />
          <button
            type="button"
            aria-label={t.nav.changeAvatar}
            onClick={() => avatarFileInputRef.current?.click()}
            className="relative group/avatar cursor-pointer rounded-full p-0.5 border border-border hover:border-primary transition-colors touch-target shrink-0"
          >
            <Avatar className="h-16 w-16">
              {avatarUrl ? <AvatarImage src={avatarUrl} alt={t.settings.profilePhoto} /> : null}
              <AvatarFallback className="bg-secondary text-foreground">
                <User className="w-6 h-6 text-muted-foreground" aria-hidden="true" />
              </AvatarFallback>
            </Avatar>
          </button>
          <div>
            <h2 className="font-serif text-xl font-normal tracking-[-0.01em] text-foreground">
              {t.settings.profilePhoto}
            </h2>
            <p className="text-xs text-muted-foreground max-w-sm mt-1 text-pretty">
              {t.settings.profilePhotoDesc}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
          {avatarUrl && (
            <Button
              type="button"
              variant="outline"
              onClick={() => removeAvatar()}
              className="min-h-11 text-xs px-3 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              {t.nav.removeAvatar}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => avatarFileInputRef.current?.click()}
            className="min-h-11 text-xs px-4 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            {t.settings.uploadPhoto}
          </Button>
        </div>
      </div>

      <Dialog
        open={Boolean(pendingUploadFile)}
        onOpenChange={(open) => {
          if (!open) setPendingUploadFile(null);
        }}
      >
        <DialogContent className="bg-card border border-border text-card-foreground w-[calc(100vw-2rem)] sm:max-w-md p-6 rounded-xl">
          <DialogHeader className="space-y-2">
            <DialogTitle className="font-serif text-xl font-normal text-foreground">
              {copy.replaceTitle}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed text-pretty">
              {copy.replace}
            </DialogDescription>
          </DialogHeader>
          {pendingUploadFile && (
            <div className="p-3 bg-secondary/60 rounded-lg border border-border text-xs text-foreground truncate font-medium">
              {pendingUploadFile.name}
            </div>
          )}
          <DialogFooter className="flex flex-row gap-2 pt-2 sm:justify-end bg-transparent border-0 p-0 m-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingUploadFile(null)}
              className="flex-1 min-h-11 text-xs cursor-pointer"
            >
              {copy.replaceCancel}
            </Button>
            <Button
              type="button"
              onClick={() => {
                const file = pendingUploadFile;
                setPendingUploadFile(null);
                if (file) void executeCVUpload(file);
              }}
              className="flex-1 min-h-11 text-xs font-semibold cursor-pointer"
            >
              {copy.replaceConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
