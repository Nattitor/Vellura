"use client";

import { useState, useRef, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { UploadCloud, Loader2, ArrowRight, ArrowLeft } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { dictionaries, LanguageType, languageLabels } from "@/utils/i18n/dictionaries";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";
import { updateProfile, updateOnboardingCompleted } from "@/app/actions/profile";
import { MAX_PROFILE_DRAFT_LENGTH } from "@/utils/profile-draft";
import { toast } from "sonner";

interface OnboardingWizardProps {
  initialResume?: string;
  initialOutputLang?: string;
  userEmail?: string;
  hasCompletedOnboarding?: boolean;
}

const LANG_OPTIONS: Array<{ value: LanguageType; code: string; native: string }> = [
  { value: "Spanish", code: "ES", native: "Español" },
  { value: "English", code: "EN", native: "English" },
  { value: "French", code: "FR", native: "Français" },
  { value: "Portuguese", code: "PT", native: "Português" },
];

export function OnboardingWizard({
  initialResume = "",
  initialOutputLang = "Spanish",
  userEmail = "",
  hasCompletedOnboarding = false,
}: OnboardingWizardProps) {
  const router = useRouter();
  const { language, setLanguage, outputLanguage, setOutputLanguage, t } = useLanguage();

  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [isPending, startTransition] = useTransition();

  const resolvedInitialOut = normalizeOutputLanguage(
    outputLanguage || initialOutputLang,
    "Spanish"
  );
  const initialUiRef = useRef<LanguageType>(language);
  const initialOutRef = useRef<string>(resolvedInitialOut);
  const [uiLang, setUiLang] = useState<LanguageType>(language);
  const [outLang, setOutLang] = useState<string>(resolvedInitialOut);
  const [resumeText, setResumeText] = useState(initialResume);
  const [autoTranslate, setAutoTranslate] = useState(false);
  const [isParsingCV, setIsParsingCV] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const cvInputRef = useRef<HTMLInputElement>(null);

  const dict = dictionaries[uiLang] || t;
  const localizedOutLangName = languageLabels[uiLang]?.[outLang] || outLang;
  const resumeWordCount = resumeText.trim() ? resumeText.trim().split(/\s+/).length : 0;

  useEffect(() => {
    const checkAutoOpen = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get("recovery") === "1") return;
        const localCompleted = localStorage.getItem(`vellura_onboarding_${userEmail}`);
        if (!localCompleted && !hasCompletedOnboarding && (!initialResume || initialResume.trim() === "")) {
          setIsOpen(true);
        }
      } catch {}
    };

    const raf = requestAnimationFrame(checkAutoOpen);
    const handleOpen = () => {
      setStep(1);
      setIsOpen(true);
    };
    window.addEventListener("open-onboarding-wizard", handleOpen);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("open-onboarding-wizard", handleOpen);
    };
  }, [userEmail, hasCompletedOnboarding, initialResume]);

  const handleUiLanguageChange = (val: string | null) => {
    if (!val) return;
    const newLang = val as LanguageType;
    setUiLang(newLang);
    setLanguage(newLang);
    setOutLang(newLang);
    setOutputLanguage(newLang);
  };

  const handleOutputLanguageChange = (val: string | null) => {
    if (!val) return;
    const normalized = normalizeOutputLanguage(val, uiLang);
    setOutLang(normalized);
    setOutputLanguage(normalized);
  };

  const handleCVUpload = async (file: File) => {
    if (!file) return;

    const allowedExtensions = [".pdf", ".docx", ".txt", ".md"];
    const hasValidExtension = allowedExtensions.some((ext) =>
      file.name.toLowerCase().endsWith(ext)
    );
    if (!hasValidExtension) {
      toast.error(dict.settings.cvError);
      return;
    }

    setIsParsingCV(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("autoTranslate", autoTranslate ? "true" : "false");
    formData.append("targetLanguage", outLang || "Spanish");
    formData.append("uiLanguage", uiLang);

    try {
      const response = await fetch("/api/parse-resume", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(errText || dict.settings.cvError);
      }

      const data = (await response.json()) as { resumeText?: string; warning?: string };
      if (
        typeof data.resumeText === "string" &&
        data.resumeText.trim() &&
        data.resumeText.length <= MAX_PROFILE_DRAFT_LENGTH
      ) {
        setResumeText(data.resumeText);
        // Save immediately so closing the dialog never discards parsed work.
        const saveRes = await updateProfile({
          ui_language: uiLang,
          output_language: outLang,
          resume_text: data.resumeText,
        });
        if (!saveRes?.error) {
          initialUiRef.current = uiLang;
          initialOutRef.current = outLang;
          toast.success(dict.settings.cvUploaded);
          router.refresh();
        } else {
          toast.info(dict.settings.cvParsedUnsaved);
        }
        if (data.warning) {
          toast.warning(data.warning);
        }
      } else {
        throw new Error(dict.settings.cvError);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : dict.settings.cvError);
    } finally {
      setIsParsingCV(false);
    }
  };

  const handleComplete = () => {
    startTransition(async () => {
      try {
        const profileRes = await updateProfile({
          ui_language: uiLang,
          output_language: outLang,
          resume_text: resumeText,
        });

        if (profileRes?.error) {
          throw new Error(profileRes.error);
        }

        initialUiRef.current = uiLang;
        initialOutRef.current = outLang;
        try {
          localStorage.setItem(`vellura_onboarding_${userEmail}`, "true");
        } catch {}
        updateOnboardingCompleted().catch(() => {});
        setIsOpen(false);
        toast.success(dict.onboarding.savedSuccess);
        router.refresh();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : dict.settings.prefSaveError);
      }
    });
  };

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      // Persist any entered resume text or language choices on early dismiss
      // rather than silently discarding user work.
      const resumeChanged =
        Boolean(resumeText.trim()) && resumeText.trim() !== initialResume.trim();
      const languageChanged =
        uiLang !== initialUiRef.current || outLang !== initialOutRef.current;

      if (resumeChanged || languageChanged) {
        updateProfile({
          ui_language: uiLang,
          output_language: outLang,
          ...(resumeChanged ? { resume_text: resumeText } : {}),
        })
          .then((res) => {
            if (res?.error) {
              toast.error(dict.settings.prefSaveError);
            } else {
              initialUiRef.current = uiLang;
              initialOutRef.current = outLang;
              router.refresh();
            }
          })
          .catch(() => {
            toast.error(dict.settings.prefSaveError);
          });
      }
      try {
        localStorage.setItem(`vellura_onboarding_${userEmail}`, "true");
      } catch {}
      updateOnboardingCompleted().catch(() => {});
    }
    setIsOpen(nextOpen);
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-xl bg-card text-card-foreground border border-border p-0 gap-0 overflow-hidden max-h-[90dvh] flex flex-col">
        <DialogHeader className="border-b border-border px-6 py-4 flex flex-row items-center justify-between gap-4 pr-14">
          <div>
            <DialogTitle className="font-serif text-xl font-semibold text-foreground">
              {step === 1 ? dict.onboarding.step1Title : dict.onboarding.step2Title}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-0.5 tabular-nums">
              {dict.onboarding.stepCounter
                .replace("{current}", String(step))
                .replace("{total}", "2")}
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {step === 1 ? (
            <div className="space-y-5">
              <p className="text-sm text-muted-foreground leading-relaxed text-pretty">
                {dict.onboarding.step1Desc}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="onb-ui-lang" className="text-xs font-medium text-foreground">
                    {dict.settings.uiLang}
                  </Label>
                  <Select value={uiLang} onValueChange={handleUiLanguageChange}>
                    <SelectTrigger id="onb-ui-lang" className="w-full h-11 text-sm cursor-pointer">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LANG_OPTIONS.map((item) => (
                        <SelectItem key={item.value} value={item.value} className="text-sm cursor-pointer">
                          <span className="text-xs text-muted-foreground mr-2">{item.code}</span>
                          <span>{item.native}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onb-out-lang" className="text-xs font-medium text-foreground">
                    {dict.settings.outputLang}
                  </Label>
                  <Select value={outLang} onValueChange={handleOutputLanguageChange}>
                    <SelectTrigger id="onb-out-lang" className="w-full h-11 text-sm cursor-pointer">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LANG_OPTIONS.map((item) => (
                        <SelectItem key={item.value} value={item.value} className="text-sm cursor-pointer">
                          <span className="text-xs text-muted-foreground mr-2">{item.code}</span>
                          <span>{item.native}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground leading-relaxed text-pretty">
                {dict.onboarding.step2Desc}
              </p>

              <input
                type="file"
                ref={cvInputRef}
                className="hidden"
                accept=".pdf,.docx,.txt,.md"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleCVUpload(f);
                  e.target.value = "";
                }}
              />

              <button
                type="button"
                onClick={() => !isParsingCV && cvInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleCVUpload(f);
                }}
                disabled={isParsingCV}
                className={`w-full rounded-lg border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
                  isDragging
                    ? "border-primary bg-accent/40"
                    : "border-border hover:border-primary/60 hover:bg-secondary/40"
                }`}
              >
                {isParsingCV ? (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
                    <span className="text-xs font-medium text-foreground">
                      {dict.settings.parsingCV}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1.5">
                    <UploadCloud className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                    <span className="text-sm font-medium text-foreground">
                      {dict.onboarding.step2Drop}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      PDF, DOCX, TXT, MD
                    </span>
                  </div>
                )}
              </button>

              <label className="flex items-center gap-2.5 text-xs text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoTranslate}
                  onChange={(e) => setAutoTranslate(e.target.checked)}
                  className="h-4 w-4 rounded border-input accent-[var(--primary)] cursor-pointer"
                />
                <span>
                  {dict.settings.autoTranslateLabel}{" "}
                  <strong className="font-semibold text-foreground">{localizedOutLangName}</strong>
                </span>
              </label>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="onb-resume" className="text-xs font-medium text-foreground">
                    {dict.onboarding.step2OrPaste}
                  </Label>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {resumeWordCount} {resumeWordCount === 1 ? dict.workspace.word : dict.workspace.words}
                  </span>
                </div>
                <Textarea
                  id="onb-resume"
                  value={resumeText}
                  onChange={(e) => setResumeText(e.target.value)}
                  maxLength={MAX_PROFILE_DRAFT_LENGTH}
                  placeholder={dict.settings.masterResumePlaceholder}
                  className="min-h-[200px] text-sm font-sans leading-relaxed"
                />
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-border bg-secondary/40 px-6 py-4 flex flex-col gap-2.5">
          {step === 2 && !resumeText.trim() && (
            <p className="text-xs text-muted-foreground text-pretty">
              {dict.onboarding.noCvHint}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            {step === 1 ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => handleDialogOpenChange(false)}
                className="min-h-11 text-xs cursor-pointer"
              >
                {dict.onboarding.btnSkip}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(1)}
                className="min-h-11 text-xs cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                <span>{dict.onboarding.btnBack}</span>
              </Button>
            )}

            {step === 1 ? (
              <Button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-11 px-5 text-sm font-medium cursor-pointer"
              >
                <span>{dict.onboarding.btnNext}</span>
                <ArrowRight className="h-4 w-4 ml-1.5" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                onClick={handleComplete}
                disabled={isPending || isParsingCV}
                className="min-h-11 px-5 text-sm font-medium cursor-pointer"
              >
                {isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" aria-hidden="true" />}
                <span>
                  {resumeText.trim()
                    ? dict.onboarding.btnFinish
                    : dict.onboarding.btnContinueWithoutCv}
                </span>
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
