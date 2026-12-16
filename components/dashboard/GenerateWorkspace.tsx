"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCompletion } from "@ai-sdk/react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Feather,
  Loader2,
  Maximize2,
  SlidersHorizontal,
  KeyRound,
  AlertTriangle,
  RotateCcw,
  Square,
  CheckCircle2,
  FileWarning,
  ShieldCheck,
  ArrowLeft,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "@/components/providers/language-provider";
import { analyzeJobDescription, JdFeedbackBox } from "@/utils/validation/job-description";
import { useQuota } from "@/components/providers/quota-provider";
import { AIProviderId, AI_PROVIDERS } from "@/utils/ai-models";
import { useModelCatalog } from "@/components/providers/model-catalog-provider";
import { getModelCatalogCopy } from "@/utils/i18n/model-catalog-copy";
import { ModelSelectionDrawer } from "@/components/dashboard/ModelSelectionDrawer";
import { LetterSheet } from "@/components/dashboard/LetterSheet";
import AtelierSheet from "./AtelierSheet";
import { OfferHeading } from "./OfferHeading";
import { stripMetadataComments, extractCompanyAndRole } from "@/utils/extract-company";
import { getModelDisplayInfo } from "@/utils/model-display";
import { exportDocumentToPDF } from "@/lib/pdf";
import { updateProfile } from "@/app/actions/profile";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";
import { saveDocumentRevision, getDocumentRevisions } from "@/app/actions/documents";
import type { DocumentRevision } from "@/utils/document-revisions";
import { useDocumentAutosave, type DocumentIdentity } from "@/hooks/use-document-autosave";
import { DocumentRevisionControls } from "@/components/dashboard/DocumentRevisionControls";
import { getDocumentCopy } from "@/utils/i18n/document-copy";
import { DEFAULT_DAILY_LIMIT } from "@/utils/limits";
import { languageTypeToBcp47 } from "@/utils/i18n/bcp47";
import {
  classifyGenerationError,
  type ClassifiedGenerationError,
} from "@/utils/generation-error";
import {
  buildOriginalDraftHref,
  getWorkspaceDraftKey,
  getWorkspaceSessionStorage,
  hasSavedWorkspaceDraft,
  normalizeOfferId,
  OFFER_PARAM_NAME,
  readWorkspaceDraft,
  writeWorkspaceDraft,
} from "@/utils/workspace-draft";

const OUTPUT_LANG_OPTIONS = [
  { value: "Spanish", code: "ES", label: "Español" },
  { value: "English", code: "EN", label: "English" },
  { value: "French", code: "FR", label: "Français" },
  { value: "Portuguese", code: "PT", label: "Português" },
] as const;

export interface GenerateWorkspaceProps {
  draftScope?: string;
  configuredProviders?: string[];
  hasResume?: boolean;
}

export function GenerateWorkspace(props: GenerateWorkspaceProps) {
  return (
    <Suspense fallback={<div className="w-full max-w-6xl mx-auto min-h-[320px]" aria-hidden="true" />}>
      <GenerateWorkspaceBoundary {...props} />
    </Suspense>
  );
}

function GenerateWorkspaceBoundary({
  draftScope = "local-preview",
  configuredProviders = [],
  hasResume = true,
}: GenerateWorkspaceProps) {
  const pathname = usePathname() || "/dashboard";
  const searchParams = useSearchParams();
  const activeOfferId = normalizeOfferId(searchParams.get(OFFER_PARAM_NAME));
  const workspaceKey = getWorkspaceDraftKey(draftScope, activeOfferId);
  const returnHref = buildOriginalDraftHref(pathname, searchParams);

  return (
    <GenerateWorkspaceInner
      key={workspaceKey}
      draftScope={draftScope}
      activeOfferId={activeOfferId}
      draftStorageKey={workspaceKey}
      returnHref={returnHref}
      configuredProviders={configuredProviders}
      hasResume={hasResume}
    />
  );
}

function GenerateWorkspaceInner({
  draftScope,
  activeOfferId,
  draftStorageKey,
  returnHref,
  configuredProviders: configuredProvidersProp = [],
  hasResume = true,
}: {
  draftScope: string;
  activeOfferId: string | null;
  draftStorageKey: string;
  returnHref: string;
  configuredProviders?: string[];
  hasResume?: boolean;
}) {
  const { t, language, outputLanguage, setOutputLanguage } = useLanguage();
  const documentCopy = getDocumentCopy(language);
  const { models: catalogModels, configuredProviders: catalogConfiguredProviders, error: catalogError } =
    useModelCatalog();
  const configuredProviders = catalogConfiguredProviders ?? configuredProvidersProp;
  const copy = (key: Parameters<typeof getModelCatalogCopy>[1]) =>
    getModelCatalogCopy(language, key);
  const router = useRouter();
  const { dailyLimit, decrementLimit } = useQuota();

  const [tone, setTone] = useState("professional");
  const [modelPref, setModelPref] = useState<"speed" | "reasoning">("speed");
  const [jobDescription, setJobDescription] = useState("");
  const [editedContent, setEditedContent] = useState<string | null>(null);
  const [documentIdentity, setDocumentIdentity] = useState<DocumentIdentity | null>(null);
  const documentIdentityRef = useRef<DocumentIdentity | null>(null);
  const [draftHydrated, setDraftHydrated] = useState(false);
  const pendingDocument = useRef<{ id: string | null; outputLanguage: string; model: string | null } | null>(null);
  const generationLock = useRef(false);
  const [documentLanguage, setDocumentLanguage] = useState(outputLanguage);
  const [documentTitle, setDocumentTitle] = useState("");
  const [previousDraft, setPreviousDraft] = useState<{
    content: string;
    document: DocumentIdentity | null;
    language: string;
    model: string | null;
    title: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [isExpandModalOpen, setIsExpandModalOpen] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [apiError, setApiError] = useState<ClassifiedGenerationError | null>(null);
  const lastHttpStatusRef = useRef<number | null>(null);
  const [actualModel, setActualModel] = useState<string | null>(null);
  const [isDownloadingPDF, setIsDownloadingPDF] = useState(false);
  const [conflictRestorePrompt, setConflictRestorePrompt] = useState<{
    version: DocumentRevision;
    expectedRevision: number;
    resolve: (confirmed: boolean) => void;
  } | null>(null);
  const [storageError, setStorageError] = useState<"read" | "write" | "missing-offer" | null>(null);
  const [hasOriginalDraft, setHasOriginalDraft] = useState(false);
  const missingOfferOnMountRef = useRef(false);
  const readErrorOnMountRef = useRef(false);
  const storageErrorRef = useRef<"read" | "write" | "missing-offer" | null>(null);

  const updateStorageError = (next: "read" | "write" | "missing-offer" | null) => {
    storageErrorRef.current = next;
    setStorageError(next);
  };

  // Advanced / BYOK engine state (hidden from default view unless active)
  const [isExpertMode, setIsExpertMode] = useState(false);
  const [expertProvider, setExpertProvider] = useState<AIProviderId>("google");
  const [expertModel, setExpertModel] = useState<string>("gemini-3.1-pro-preview");
  const [temperature, setTemperature] = useState<number>(0.7);
  const [customDirectives, setCustomDirectives] = useState<string>("");

  const outputRef = useRef<HTMLDivElement>(null);
  const submitWrapRef = useRef<HTMLDivElement>(null);
  const [showFloatingCta, setShowFloatingCta] = useState(false);

  // Restore current scoped draft (or isolated reused-offer draft) safely after mount
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      try {
        const storage = getWorkspaceSessionStorage();
        const readResult = readWorkspaceDraft(storage, draftStorageKey);

        if (!readResult.ok) {
          readErrorOnMountRef.current = true;
          updateStorageError("read");
        } else if (readResult.draft) {
          const parsed = readResult.draft;
          if (
            activeOfferId &&
            parsed.reusedFromOfferId &&
            parsed.reusedFromOfferId !== activeOfferId
          ) {
            missingOfferOnMountRef.current = true;
            updateStorageError("missing-offer");
          } else {
            setJobDescription(parsed.jobDescription);
            setTone(parsed.tone);
            if (parsed.editedContent.trim()) {
              setEditedContent(parsed.editedContent);
              if (parsed.document) {
                setDocumentIdentity(parsed.document);
                documentIdentityRef.current = parsed.document;
              }
            }
            if (parsed.documentLanguage) setDocumentLanguage(parsed.documentLanguage);
            setDocumentTitle(parsed.documentTitle);
            setActualModel(parsed.model);
          }
        } else if (activeOfferId) {
          missingOfferOnMountRef.current = true;
          updateStorageError("missing-offer");
        }

        if (activeOfferId) {
          setHasOriginalDraft(hasSavedWorkspaceDraft(storage, draftScope));
        }
      } finally {
        setDraftHydrated(true);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [draftStorageKey, draftScope, activeOfferId]);

  // Persist current draft cleanly within its isolated scope
  useEffect(() => {
    if (!draftHydrated) return;
    const hasAnyContent = Boolean(jobDescription.trim() || (editedContent ?? "").trim());
    if ((readErrorOnMountRef.current || (activeOfferId && missingOfferOnMountRef.current)) && !hasAnyContent) {
      return;
    }

    const storage = getWorkspaceSessionStorage();
    const writeResult = writeWorkspaceDraft(storage, draftStorageKey, {
      jobDescription,
      tone,
      editedContent: editedContent ?? "",
      document: documentIdentity,
      documentLanguage: editedContent?.trim() ? documentLanguage : null,
      documentTitle,
      model: actualModel,
      reusedFromOfferId: activeOfferId,
    });

    let nextError: "read" | "write" | "missing-offer" | null | undefined;
    if (!writeResult.ok) {
      if (storageErrorRef.current !== "read") {
        nextError = "write";
      }
    } else {
      missingOfferOnMountRef.current = false;
      readErrorOnMountRef.current = false;
      if (
        storageErrorRef.current === "write" ||
        (storageErrorRef.current === "read" && hasAnyContent) ||
        (storageErrorRef.current === "missing-offer" && hasAnyContent)
      ) {
        nextError = null;
      }
    }

    if (nextError !== undefined && nextError !== storageErrorRef.current) {
      const targetError = nextError;
      const raf = requestAnimationFrame(() => updateStorageError(targetError));
      return () => cancelAnimationFrame(raf);
    }
  }, [
    jobDescription,
    tone,
    editedContent,
    documentIdentity,
    documentLanguage,
    documentTitle,
    actualModel,
    draftHydrated,
    draftStorageKey,
    activeOfferId,
  ]);

  useEffect(() => {
    const el = submitWrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowFloatingCta(!entry.isIntersecting),
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const toneLabels: Record<string, string> = {
    professional: t.workspace.toneProfessional,
    confident: t.workspace.toneConfident,
    enthusiastic: t.workspace.toneEnthusiastic,
    executive: t.workspace.toneExecutive,
  };

  const parseErrorInCompletion = (text: string | null | undefined): string | null => {
    if (!text) return null;
    const trimmed = text.trim();
    if (
      trimmed.startsWith('{"type":"error"') ||
      trimmed.startsWith('{"error"') ||
      trimmed.includes('"insufficient_quota"') ||
      trimmed.includes('"invalid_api_key"') ||
      trimmed.includes('"model_not_found"')
    ) {
      try {
        const parsed = JSON.parse(trimmed);
        return parsed.error?.message || parsed.message || parsed.error || t.workspace.byokRawGenericError;
      } catch {
        if (trimmed.includes("insufficient_quota")) {
          return t.workspace.byokRawQuotaError;
        }
        return t.workspace.byokRawGenericError;
      }
    }
    return null;
  };

  const isUsingOwnKey = isExpertMode && configuredProviders.includes(expertProvider);

  const { completion, complete, stop, isLoading, setCompletion } = useCompletion({
    api: "/api/generate",
    body: {
      tone: toneLabels[tone] || tone,
      modelPreference: isExpertMode ? "expert" : modelPref,
      expertModelId: isExpertMode ? expertModel : undefined,
      expertProviderId: isExpertMode ? expertProvider : undefined,
      temperature,
      customDirectives: isExpertMode ? customDirectives : undefined,
    },
    streamProtocol: "text",
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      lastHttpStatusRef.current = response.status;
      const documentId = response.headers.get("X-Document-ID");
      const modelHeader = response.headers.get("X-AI-Model");
      pendingDocument.current = response.ok ? {
        id: documentId,
        outputLanguage: response.headers.get("X-Document-Language") || outputLanguage,
        model: modelHeader,
      } : null;
      return response;
    },
    onFinish: (_prompt, comp) => {
      const cleanComp = stripMetadataComments(comp);
      const streamErr = parseErrorInCompletion(comp);
      if (streamErr) {
        const classified = classifyGenerationError({
          message: streamErr,
          status: lastHttpStatusRef.current,
          isUsingOwnKey,
        });
        setApiError(classified);
        toast.error(getErrorTitle(classified.cause), { duration: 8000 });
        return;
      }
      if (!cleanComp || cleanComp.length < 150) {
        const classified = classifyGenerationError({
          message: null,
          status: lastHttpStatusRef.current,
          isUsingOwnKey,
        });
        setApiError(classified);
        toast.error(getErrorTitle(classified.cause), { duration: 8000 });
        return;
      }
      setApiError(null);
      setEditedContent(cleanComp);
      const committed = pendingDocument.current;
      const identity: DocumentIdentity | null = committed?.id ? {
        id: committed.id, revision: 1, content: cleanComp, outputLanguage: normalizeOutputLanguage(committed.outputLanguage),
      } : null;
      documentIdentityRef.current = identity;
      setDocumentIdentity(identity);
      setDocumentLanguage(committed?.outputLanguage || outputLanguage);
      setDocumentTitle(extractCompanyAndRole(jobDescription, comp));
      setActualModel(committed?.model || null);
      pendingDocument.current = null;
      if (!isUsingOwnKey) {
        decrementLimit();
      }
      toast.success(t.workspace.generatedSuccess);
    },
    onError: (err) => {
      pendingDocument.current = null;
      if (err.name === "AbortError") {
        return;
      }
      const classified = classifyGenerationError({
        message: err.message,
        status: lastHttpStatusRef.current,
        isUsingOwnKey,
      });
      setApiError(classified);
      toast.error(getErrorTitle(classified.cause), { duration: 8000 });
    },
  });

  const cleanStreamed = stripMetadataComments(completion);
  const autosave = useDocumentAutosave({
    document: documentIdentity,
    content: editedContent ?? cleanStreamed,
    enabled: draftHydrated && !isLoading,
    onSaved: (saved) => {
      documentIdentityRef.current = saved;
      setDocumentIdentity(saved);
    },
  });

  const handleGenerate = async (overrideDirectives?: string) => {
    if (!draftHydrated || generationLock.current || isLoading) return;
    if (!hasResume) {
      toast.error(t.workspace.resumeMissingDesc);
      return;
    }

    if (!jobDescription.trim()) {
      toast.error(t.workspace.emptyWarning);
      return;
    }

    if (!isUsingOwnKey && dailyLimit <= 0) {
      toast.error(t.workspace.limitReached, {
        duration: 8000,
        action: {
          label: t.workspace.checkApiKeysBtn,
          onClick: () => router.push("/dashboard/settings?tab=advanced"),
        },
      });
      return;
    }

    generationLock.current = true;
    try {
      if (
        isExpertMode &&
        !catalogModels.some(
          (m) =>
            m.id === expertModel &&
            m.provider === expertProvider &&
            ((m.platformAvailable ?? m.isFree) || configuredProviders.includes(expertProvider))
        )
      ) {
        const message = copy("unavailable");
        setApiError({ cause: "invalid_key", detail: message });
        toast.error(message);
        return;
      }
      if (isLoading || (documentIdentity && !await autosave.flush())) {
        toast.error(documentCopy.generationBlocked);
        return;
      }
      const priorContent = editedContent ?? cleanStreamed;
      if (priorContent) setPreviousDraft({
        content: priorContent,
        document: documentIdentityRef.current,
        language: documentLanguage,
        model: actualModel,
        title: documentTitle,
      });
      pendingDocument.current = null;
      lastHttpStatusRef.current = null;
      setApiError(null);
      if (window.innerWidth < 1024 && outputRef.current) {
        const y = outputRef.current.getBoundingClientRect().top + window.scrollY - 20;
        window.scrollTo({ top: y, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
      await complete(jobDescription, {
        body: {
          tone: toneLabels[tone] || tone,
          modelPreference: isExpertMode ? "expert" : modelPref,
          expertModelId: isExpertMode ? expertModel : undefined,
          expertProviderId: isExpertMode ? expertProvider : undefined,
          temperature,
          customDirectives:
            overrideDirectives ?? (isExpertMode ? customDirectives : undefined),
          currentDraft: overrideDirectives ? priorContent : undefined,
        },
      });
    } catch (e: unknown) {
      if (e instanceof Error && e.name !== "AbortError") {
        const classified = classifyGenerationError({
          message: e.message,
          status: lastHttpStatusRef.current,
          isUsingOwnKey,
        });
        setApiError(classified);
      }
    } finally {
      generationLock.current = false;
    }
  };

  const handleStop = () => {
    stop();
    const partial = stripMetadataComments(completion);
    if (partial) {
      setEditedContent(partial);
      setDocumentIdentity(null);
      documentIdentityRef.current = null;
      setDocumentLanguage(pendingDocument.current?.outputLanguage || outputLanguage);
      setDocumentTitle(extractCompanyAndRole(jobDescription, completion));
    }
    pendingDocument.current = null;
    toast.info(t.workspace.draftStopped);
  };

  const handleOutputLanguageChange = async (val: string | null) => {
    if (!val) return;
    const normalized = normalizeOutputLanguage(val, language);
    setOutputLanguage(normalized);
    const res = await updateProfile({ output_language: normalized });
    if (res?.error) {
      toast.error(t.workspace.outputLanguageError);
    } else {
      toast.success(t.workspace.outputLanguageSaved);
    }
  };

  const getErrorTitle = (cause: ClassifiedGenerationError["cause"]) => {
    switch (cause) {
      case "session":
        return documentCopy.errorSessionTitle;
      case "network":
        return documentCopy.errorNetworkTitle;
      case "quota":
        return documentCopy.errorQuotaTitle;
      case "invalid_key":
        return documentCopy.errorInvalidKeyTitle;
      case "service_busy":
        return documentCopy.errorBusyTitle;
      default:
        return documentCopy.errorUnknownTitle;
    }
  };

  let resetLocalTime = "00:00";
  try {
    const midnightUtc = new Date();
    midnightUtc.setUTCHours(24, 0, 0, 0);
    resetLocalTime = new Intl.DateTimeFormat(languageTypeToBcp47(language), {
      hour: "2-digit",
      minute: "2-digit",
    }).format(midnightUtc);
  } catch {
    resetLocalTime = "00:00";
  }

  const getErrorDescription = (cause: ClassifiedGenerationError["cause"]) => {
    switch (cause) {
      case "session":
        return documentCopy.errorSessionDesc;
      case "network":
        return documentCopy.errorNetworkDesc;
      case "quota":
        return documentCopy.errorQuotaDesc
          .replace("{total}", String(DEFAULT_DAILY_LIMIT))
          .replace("{local}", resetLocalTime);
      case "invalid_key":
        return documentCopy.errorInvalidKeyDesc;
      case "service_busy":
        return documentCopy.errorBusyDesc;
      default:
        return documentCopy.errorUnknownDesc;
    }
  };

  const displayedContent = isLoading ? cleanStreamed : editedContent ?? cleanStreamed;
  const detectedStreamError = parseErrorInCompletion(completion);
  const activeError: ClassifiedGenerationError | null =
    apiError ??
    (detectedStreamError
      ? classifyGenerationError({
          message: detectedStreamError,
          status: null,
          isUsingOwnKey,
        })
      : null);
  const detectedTarget = !isLoading && documentTitle ? documentTitle :
    displayedContent || jobDescription
      ? extractCompanyAndRole(jobDescription, displayedContent)
      : "";

  const activeModelDisplayName = actualModel
    ? getModelDisplayInfo(actualModel).label
    : isExpertMode
      ? catalogModels.find((m) => m.id === expertModel && m.provider === expertProvider)?.name ||
        expertModel
      : modelPref === "speed"
        ? t.workspace.modelSpeedLabel
        : t.workspace.modelReasoningLabel;

  const recoverPreviousDraft = async () => {
    if (!previousDraft || isLoading) return;
    if (documentIdentity && !await autosave.flush()) {
      toast.error(documentCopy.generationBlocked);
      return;
    }
    setEditedContent(previousDraft.content);
    documentIdentityRef.current = previousDraft.document;
    setDocumentIdentity(previousDraft.document);
    setDocumentLanguage(previousDraft.language);
    setActualModel(previousDraft.model);
    setDocumentTitle(previousDraft.title);
    setCompletion("");
    setApiError(null);
    setPreviousDraft(null);
  };

  const confirmConflictRestore = (version: DocumentRevision, expectedRevision: number) =>
    new Promise<boolean>((resolve) => {
      setConflictRestorePrompt({ version, expectedRevision, resolve });
    });

  const restoreDocumentVersion = async (version: DocumentRevision) => {
    const current = documentIdentityRef.current;
    if (!current || isLoading || !version.outputLanguage) return false;
    const saved = await autosave.flush();
    let expectedRevision = documentIdentityRef.current?.revision ?? current.revision;
    if (!saved) {
      if (autosave.getSnapshot().status !== "conflict") return false;
      const latest = await getDocumentRevisions(current.id);
      if ("error" in latest || !latest.revisions.length) return false;
      const latestRev = Math.max(...latest.revisions.map((entry) => entry.revision));
      const confirmed = await confirmConflictRestore(version, latestRev);
      if (!confirmed) return false;
      expectedRevision = latestRev;
    }
    const result = await saveDocumentRevision({
      documentId: current.id,
      content: version.content,
      expectedRevision,
      outputLanguage: version.outputLanguage,
    });
    if ("error" in result) return false;
    setPreviousDraft({ content: editedContent ?? cleanStreamed, document: saved ? documentIdentityRef.current : null, language: documentLanguage, model: actualModel, title: documentTitle });
    const identity: DocumentIdentity = { id: result.documentId, revision: result.revision, content: result.content, outputLanguage: result.outputLanguage };
    documentIdentityRef.current = identity;
    setDocumentIdentity(identity);
    setEditedContent(result.content);
    setDocumentLanguage(result.outputLanguage);
    setCompletion("");
    setApiError(null);
    return true;
  };

  const handleCopy = async () => {
    if (!displayedContent || detectedStreamError) return;
    try {
      await navigator.clipboard.writeText(displayedContent.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t.workspace.copyError);
    }
  };

  const handleDownloadPDF = async () => {
    if (!displayedContent.trim()) return;
    try {
      setIsDownloadingPDF(true);
      await exportDocumentToPDF({
        content: displayedContent,
        targetName: detectedTarget || "cover-letter",
      });
      toast.success(documentCopy.pdfSuccess);
    } catch {
      toast.error(documentCopy.pdfError);
    } finally {
      setIsDownloadingPDF(false);
    }
  };

  const handleApplyDrawerSettings = (params: {
    modelId: string;
    providerId: AIProviderId;
    temperature: number;
    customDirectives: string;
    isExpert: boolean;
  }) => {
    setExpertModel(params.modelId);
    setExpertProvider(params.providerId);
    setTemperature(params.temperature);
    setCustomDirectives(params.customDirectives);
    setIsExpertMode(params.isExpert);
    if (!params.isExpert) {
      setModelPref("speed");
    }
    setApiError(null);
    setIsDrawerOpen(false);
  };

  const selectedModelObj = catalogModels.find(
    (m) => m.id === expertModel && m.provider === expertProvider
  );
  const selectedModelValid =
    !!selectedModelObj &&
    ((selectedModelObj.platformAvailable ?? selectedModelObj.isFree) ||
      configuredProviders.includes(expertProvider));

  const wordCount = jobDescription.trim() ? jobDescription.trim().split(/\s+/).length : 0;
  const charCount = jobDescription.length;
  const quotaExhausted = !isUsingOwnKey && dailyLimit <= 0;
  const revisionCostMessage = isUsingOwnKey
    ? documentCopy.revisionCostByok.replace("{total}", String(DEFAULT_DAILY_LIMIT))
    : quotaExhausted
      ? documentCopy.revisionCostExhausted.replace("{total}", String(DEFAULT_DAILY_LIMIT))
      : documentCopy.revisionCostAllowance
          .replace("{remaining}", String(dailyLimit))
          .replace("{total}", String(DEFAULT_DAILY_LIMIT));

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col lg:flex-row items-start gap-8 lg:gap-12 xl:gap-14">
      {/* Left Column: Open Integrated Desk Controls */}
      <div className="w-full lg:w-[376px] lg:shrink-0 space-y-3.5 sm:space-y-4">
        <header className="space-y-1.5">
          <OfferHeading
            lang={language}
            desktopTitle={t.workspace.jobContext}
            reused={Boolean(activeOfferId)}
          />
          {activeOfferId && draftHydrated && storageError !== "read" && (
            <div
              role={storageError === "missing-offer" ? "alert" : "status"}
              className="rounded-lg border border-border bg-secondary/50 px-3 py-2.5 space-y-2 text-xs leading-relaxed text-foreground"
            >
              <p className="text-pretty text-muted-foreground">
                {storageError === "missing-offer"
                  ? t.workspace.reusedOfferUnavailable
                  : hasOriginalDraft
                    ? t.workspace.reusedOfferActive
                    : t.workspace.reusedOfferSeparate}
              </p>
              {hasOriginalDraft && (
                <Link
                  href={returnHref}
                  className="inline-flex min-h-11 items-center gap-1.5 font-medium text-primary hover:underline underline-offset-4"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.workspace.backToOriginalDraft}</span>
                </Link>
              )}
            </div>
          )}
          {(storageError === "read" || storageError === "write") && (
            <p
              role="status"
              className="flex items-start gap-1.5 text-xs leading-snug text-amber-800 dark:text-amber-300 text-pretty"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {storageError === "read"
                  ? t.workspace.draftStorageReadError
                  : t.workspace.draftStorageWriteError}
              </span>
            </p>
          )}
          {catalogError && (
            <p
              role="status"
              className="flex items-start gap-1.5 text-xs leading-snug text-amber-800 dark:text-amber-300 text-pretty"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {catalogError === "catalog-unavailable"
                  ? copy("catalogUnavailable")
                  : copy("fallback")}
              </span>
            </p>
          )}
        </header>

        {/* Primary Input: Job Description */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="job-description" className="text-xs font-medium text-foreground">
              {t.workspace.jobDescriptionLabel}
            </label>
            <button
              type="button"
              onClick={() => setIsExpandModalOpen(true)}
              className="min-h-11 px-2.5 -mr-2.5 text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.workspace.expand}</span>
            </button>
          </div>

          <Textarea
            id="job-description"
            aria-describedby="job-description-count"
            placeholder={t.workspace.placeholder}
            value={jobDescription}
            onChange={(e) => {
              setJobDescription(e.target.value);
              if (apiError) setApiError(null);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void handleGenerate();
              }
            }}
            className="min-h-[104px] sm:min-h-[180px] lg:min-h-[196px] resize-y bg-card dark:bg-input/30 text-base sm:text-sm p-3 sm:p-3.5 leading-relaxed font-sans shadow-[0_1px_2px_rgba(24,22,20,0.04)]"
          />

          <div
            id="job-description-count"
            className="flex items-center justify-between gap-2 pt-0.5 text-xs text-muted-foreground tabular-nums px-0.5"
          >
            <span>
              {wordCount} {wordCount === 1 ? t.workspace.word : t.workspace.words}
            </span>
            <span className="hidden md:inline">{t.workspace.shortcutHint}</span>
          </div>

          {draftHydrated &&
            jobDescription.trim().length > 0 &&
            !documentIdentity &&
            !displayedContent.trim() &&
            storageError !== "read" &&
            storageError !== "write" && (
              <p className="text-xs text-muted-foreground px-0.5">
                {documentCopy.offerSessionOnlyHint}
              </p>
            )}

          {jobDescription.trim().length > 0 && (
            <JdFeedbackBox analysis={analyzeJobDescription(jobDescription)} lang={language} />
          )}
        </div>

        {/* Compact Grouped Selectors: Letter Language + Tone */}
        <div className="grid grid-cols-12 gap-2.5">
          <div className="col-span-5 space-y-1.5 sm:space-y-1">
            <label
              htmlFor="workspace-output-lang"
              className="block text-xs font-medium text-muted-foreground truncate"
            >
              {t.workspace.outputLanguageLabel}
            </label>
            <Select value={outputLanguage} onValueChange={handleOutputLanguageChange}>
              <SelectTrigger
                id="workspace-output-lang"
                className="w-full min-h-11 h-auto bg-card dark:bg-input/30 text-xs cursor-pointer"
              >
                <SelectValue>
                  {OUTPUT_LANG_OPTIONS.find((item) => item.value === outputLanguage)?.label ??
                    outputLanguage}
                </SelectValue>
              </SelectTrigger>
              <SelectContent align="start">
                {OUTPUT_LANG_OPTIONS.map((item) => (
                  <SelectItem key={item.value} value={item.value} className="text-xs cursor-pointer">
                    <span className="text-muted-foreground mr-1.5">{item.code}</span>
                    <span>{item.label}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="col-span-7 space-y-1.5 sm:space-y-1">
            <label
              htmlFor="workspace-tone"
              className="block text-xs font-medium text-muted-foreground truncate"
            >
              {t.workspace.toneLabel}
            </label>
            <Select value={tone} onValueChange={(val) => val && setTone(val)}>
              <SelectTrigger
                id="workspace-tone"
                className="w-full min-h-11 h-auto bg-card dark:bg-input/30 text-xs sm:text-sm cursor-pointer"
              >
                <SelectValue placeholder={t.workspace.toneSelectPlaceholder}>
                  {toneLabels[tone] || t.workspace.toneProfessional}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="professional" className="text-sm cursor-pointer">
                  {t.workspace.toneProfessional}
                </SelectItem>
                <SelectItem value="confident" className="text-sm cursor-pointer">
                  {t.workspace.toneConfident}
                </SelectItem>
                <SelectItem value="enthusiastic" className="text-sm cursor-pointer">
                  {t.workspace.toneEnthusiastic}
                </SelectItem>
                <SelectItem value="executive" className="text-sm cursor-pointer">
                  {t.workspace.toneExecutive}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Desk Context: Resume readiness + Writing Mode & Engine */}
        <div className="border-t border-border/80 pt-3 sm:pt-3.5 space-y-2.5">
          {hasResume ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <CheckCircle2
                  className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
                <span>{t.workspace.resumeReady}</span>
              </span>
              <Link
                href="/dashboard/settings"
                className="min-h-11 min-w-11 inline-flex items-center justify-end px-2 -mr-2 font-medium text-primary hover:underline underline-offset-4"
              >
                {t.workspace.editResume}
              </Link>
            </div>
          ) : (
            <div
              role="status"
              className="rounded-lg bg-amber-500/10 border border-amber-700/25 p-3 space-y-2"
            >
              <div className="flex items-start gap-2 text-xs font-semibold text-foreground">
                <FileWarning
                  className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{t.workspace.resumeMissingTitle}</span>
              </div>
              <p className="text-xs text-muted-foreground text-pretty">
                {t.workspace.resumeMissingDesc}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <Link
                  href="/dashboard/settings"
                  className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  {t.workspace.addResumeBtn}
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => window.dispatchEvent(new CustomEvent("open-onboarding-wizard"))}
                  className="min-h-11 sm:min-h-9 px-3 text-xs font-medium bg-card cursor-pointer"
                >
                  {documentCopy.openQuickSetup}
                </Button>
              </div>
            </div>
          )}

          {/* Writing Mode & Engine Row */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {t.workspace.modelLabel}
              </span>
              <button
                type="button"
                onClick={() => setIsDrawerOpen(true)}
                className="min-h-11 text-xs font-medium text-primary hover:underline underline-offset-4 inline-flex items-center gap-1.5 px-2 -mr-2 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.workspace.exploreCatalog}</span>
              </button>
            </div>

            {!isExpertMode ? (
              <div className="space-y-1.5">
                <div
                  role="group"
                  aria-label={t.workspace.modelLabel}
                  className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-secondary/90 border border-border"
                >
                  <button
                    type="button"
                    aria-pressed={modelPref === "speed"}
                    onClick={() => setModelPref("speed")}
                    className={`min-h-11 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      modelPref === "speed"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t.workspace.modelSpeedLabel}
                  </button>
                  <button
                    type="button"
                    aria-pressed={modelPref === "reasoning"}
                    onClick={() => setModelPref("reasoning")}
                    className={`min-h-11 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      modelPref === "reasoning"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t.workspace.modelReasoningLabel}
                  </button>
                </div>
                <p className="text-xs text-muted-foreground text-pretty">
                  {modelPref === "speed" ? documentCopy.speedModeHint : documentCopy.reasoningModeHint}
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsDrawerOpen(true)}
                className="w-full min-h-11 rounded-lg border border-border bg-card dark:bg-secondary/60 px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-secondary"
              >
                <span className="truncate font-medium text-foreground">
                  {selectedModelObj?.name || expertModel}
                </span>
                <span className="text-xs text-muted-foreground shrink-0">
                  {AI_PROVIDERS[expertProvider]?.name || expertProvider}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Primary Action & Privacy Note */}
        <div ref={submitWrapRef} className="pt-0.5 space-y-2.5">
          {isLoading ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleStop}
              className="w-full min-h-12 sm:min-h-11 text-sm font-medium cursor-pointer"
            >
              <Square className="mr-2 h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>{t.workspace.stopDrafting}</span>
            </Button>
          ) : quotaExhausted ? (
            <div className="space-y-2">
              <p role="status" className="text-xs font-medium text-amber-800 dark:text-amber-300">
                {t.workspace.limitReachedInline}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push("/dashboard/settings?tab=advanced")}
                className="w-full min-h-12 sm:min-h-11 text-sm font-medium cursor-pointer"
              >
                <KeyRound className="mr-2 h-4 w-4" aria-hidden="true" />
                <span>{t.workspace.checkApiKeysBtn}</span>
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={!hasResume || !jobDescription.trim() || (isExpertMode && !selectedModelValid)}
              className="w-full min-h-12 sm:min-h-11 text-sm font-medium cursor-pointer"
            >
              <Feather className="mr-2 h-4 w-4" aria-hidden="true" />
              <span>{t.workspace.btnGenerate}</span>
            </Button>
          )}

          <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground text-pretty">
            <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t.workspace.privacyDisclaimer}</span>
          </p>
        </div>
      </div>

      {/* Right Column: Archival Paper Canvas */}
      <div ref={outputRef} className="flex-1 w-full min-w-0">
        {!isLoading && displayedContent && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <p role="status" aria-live="polite">{documentCopy[autosave.status]}</p>
            {autosave.status === "error" && (
              <Button type="button" variant="outline" className="min-h-11 text-xs" onClick={() => void autosave.retry()}>{documentCopy.retry}</Button>
            )}
          </div>
        )}
        {activeError && displayedContent && !detectedStreamError && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-amber-700/30 bg-amber-500/10 p-4 space-y-3 text-xs text-foreground"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 min-w-0">
                <p className="font-semibold text-foreground">{documentCopy.streamWarningTitle}</p>
                <p className="text-muted-foreground text-pretty">{documentCopy.streamWarningDesc}</p>
                <p className="text-foreground/85 text-pretty">
                  {getErrorDescription(activeError.cause)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeError.cause === "session" ? (
                <Link
                  href="/login?expired=true"
                  className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  {documentCopy.errorSignInBtn}
                </Link>
              ) : (
                <Link
                  href="/dashboard/history"
                  className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  {documentCopy.openApplications}
                </Link>
              )}
              {activeError.cause !== "session" && activeError.cause !== "quota" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleGenerate()}
                  disabled={quotaExhausted}
                  className="min-h-11 sm:min-h-9 text-xs cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                  <span>{t.workspace.retryGenerationBtn}</span>
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                onClick={() => setApiError(null)}
                className="min-h-11 sm:min-h-9 text-xs cursor-pointer"
              >
                {documentCopy.cancel}
              </Button>
            </div>
          </div>
        )}
        {activeError && (!displayedContent || detectedStreamError) ? (
          <div
            role="alert"
            className="editorial-surface p-6 sm:p-10 text-center max-w-xl mx-auto space-y-5"
          >
            <div className="mx-auto w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-700/25 flex items-center justify-center">
              {activeError.cause === "invalid_key" || activeError.cause === "quota" ? (
                <KeyRound className="w-6 h-6 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-6 h-6 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              )}
            </div>

            <div className="space-y-2">
              <h2 className="font-serif text-xl font-semibold text-foreground">
                {getErrorTitle(activeError.cause)}
              </h2>
              <p className="text-sm text-muted-foreground text-pretty">
                {getErrorDescription(activeError.cause)}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row justify-center gap-2.5">
              {activeError.cause === "session" ? (
                <Link
                  href="/login?expired=true"
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  {documentCopy.errorSignInBtn}
                </Link>
              ) : activeError.cause === "quota" ? (
                <Button
                  type="button"
                  onClick={() => router.push("/dashboard/settings?tab=advanced")}
                  className="min-h-11 text-xs cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                  <span>{t.workspace.checkApiKeysBtn}</span>
                </Button>
              ) : activeError.cause === "invalid_key" ? (
                <>
                  <Button
                    type="button"
                    onClick={() => router.push("/dashboard/settings?tab=advanced")}
                    className="min-h-11 text-xs cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                    <span>{t.workspace.checkApiKeysBtn}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setApiError(null);
                      setIsDrawerOpen(true);
                    }}
                    className="min-h-11 text-xs cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                    <span>{t.workspace.switchModelBtn}</span>
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    onClick={() => void handleGenerate()}
                    disabled={quotaExhausted}
                    className="min-h-11 text-xs cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                    <span>{t.workspace.retryGenerationBtn}</span>
                  </Button>
                  {activeError.cause !== "network" && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setApiError(null);
                        setIsDrawerOpen(true);
                      }}
                      className="min-h-11 text-xs cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                      <span>{t.workspace.switchModelBtn}</span>
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
        ) : displayedContent ? (
          <LetterSheet
            title={detectedTarget || t.workspace.defaultDocTitle}
            content={displayedContent}
            outputLanguage={isLoading ? outputLanguage : documentLanguage}
            editable
            onContentChange={setEditedContent}
            onCopy={handleCopy}
            copied={copied}
            onDownloadPdf={handleDownloadPDF}
            isDownloadingPdf={isDownloadingPDF}
            isStreaming={isLoading}
            metadataNote={isLoading ? t.workspace.drafting : activeModelDisplayName}
            footerActions={
              !isLoading ? (
                <>
                  <p
                    id="revision-cost-note"
                    className="text-xs leading-relaxed text-[var(--paper-muted)] tabular-nums text-pretty"
                  >
                    {revisionCostMessage}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={quotaExhausted}
                      aria-describedby="revision-cost-note"
                      onClick={() => void handleGenerate("Keep the letter noticeably shorter (2 concise paragraphs).")}
                      className="min-h-11 sm:min-h-9 px-2.5 rounded-md border border-[var(--paper-border)] text-xs font-medium text-[var(--paper-foreground)] hover:bg-black/5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {t.workspace.refineShorter}
                    </button>
                    <button
                      type="button"
                      disabled={quotaExhausted}
                      aria-describedby="revision-cost-note"
                      onClick={() => void handleGenerate("Use a more direct, concise opening focused on measurable results.")}
                      className="min-h-11 sm:min-h-9 px-2.5 rounded-md border border-[var(--paper-border)] text-xs font-medium text-[var(--paper-foreground)] hover:bg-black/5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {t.workspace.refineDirect}
                    </button>
                    <button
                      type="button"
                      disabled={quotaExhausted}
                      aria-describedby="revision-cost-note"
                      onClick={() => void handleGenerate()}
                      className="min-h-11 sm:min-h-9 px-2.5 rounded-md border border-[var(--paper-border)] text-xs font-medium text-[var(--paper-foreground)] hover:bg-black/5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {t.workspace.regenerateBtn}
                    </button>
                  </div>
                </>
              ) : undefined
            }
          />
        ) : isLoading ? (
          <div className="stationery-sheet rounded-lg p-10 sm:p-16 text-center space-y-4">
            <Loader2 className="h-6 w-6 animate-spin text-[#1B365D] mx-auto" aria-hidden="true" />
            <p role="status" aria-live="polite" className="text-sm font-medium text-[var(--paper-foreground)]">
              {t.workspace.drafting}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={handleStop}
              className="min-h-11 text-xs border-[var(--paper-border)] bg-transparent text-[var(--paper-foreground)] hover:bg-black/5 cursor-pointer"
            >
              {t.workspace.stopDrafting}
            </Button>
          </div>
        ) : (
          <AtelierSheet
            title={t.workspace.title}
            description={t.workspace.subtitle}
            steps={[t.workspace.stepContext, t.workspace.stepTone, t.workspace.stepReview]}
            hint={t.workspace.reviewReminder}
          />
        )}
        {!isLoading && previousDraft && (
          <Button type="button" variant="outline" className="mt-3 min-h-11 text-xs" onClick={() => void recoverPreviousDraft()}>{documentCopy.previousDraft}</Button>
        )}
        <DocumentRevisionControls
          documentId={documentIdentity?.id ?? null}
          currentRevision={autosave.currentRevision}
          language={language}
          disabled={isLoading}
          onRestore={restoreDocumentVersion}
        />
      </div>

      {/* Mobile Floating CTA: visible ONLY while input button is off-screen AND no letter is shown */}
      {showFloatingCta && !displayedContent && !isLoading && !quotaExhausted && (
        <div className="lg:hidden fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40">
          <Button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={!hasResume || !jobDescription.trim() || (isExpertMode && !selectedModelValid)}
            className="w-full min-h-12 text-sm font-medium shadow-lg cursor-pointer"
          >
            <Feather className="mr-2 h-4 w-4" aria-hidden="true" />
            <span>{t.workspace.btnGenerate}</span>
          </Button>
        </div>
      )}

      <ModelSelectionDrawer
        open={isDrawerOpen}
        onOpenChange={setIsDrawerOpen}
        selectedModel={expertModel}
        selectedProvider={expertProvider}
        temperature={temperature}
        customDirectives={customDirectives}
        configuredProviders={configuredProviders}
        onApply={handleApplyDrawerSettings}
      />

      <Dialog open={isExpandModalOpen} onOpenChange={setIsExpandModalOpen}>
        <DialogContent className="bg-card border border-border text-card-foreground w-[calc(100vw-2rem)] sm:w-full sm:max-w-3xl max-h-[85dvh] flex flex-col p-6 rounded-xl gap-0">
          <DialogHeader className="space-y-1 pr-10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <DialogTitle className="font-serif text-xl font-semibold text-foreground">
                {t.workspace.expandTitle}
              </DialogTitle>
              <span className="text-xs text-muted-foreground tabular-nums">
                {wordCount} {wordCount === 1 ? t.workspace.word : t.workspace.words} · {charCount}{" "}
                {charCount === 1 ? t.workspace.character : t.workspace.characters}
              </span>
            </div>
            <DialogDescription className="text-xs text-muted-foreground text-pretty">
              {t.workspace.expandDesc}
            </DialogDescription>
          </DialogHeader>

          <div className="py-4 flex-1 min-h-0 flex flex-col">
            <Textarea
              aria-label={t.workspace.jobDescriptionLabel}
              placeholder={t.workspace.placeholder}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              className="w-full h-[45dvh] md:h-[440px] text-base sm:text-sm p-4 leading-relaxed font-sans resize-none"
            />
          </div>

          <div className="flex items-center justify-end border-t border-border pt-4">
            <Button
              type="button"
              onClick={() => setIsExpandModalOpen(false)}
              className="min-h-11 px-5 text-sm font-medium w-full sm:w-auto cursor-pointer"
            >
              {t.workspace.done}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={conflictRestorePrompt !== null}
        onOpenChange={(open) => {
          if (!open && conflictRestorePrompt) {
            conflictRestorePrompt.resolve(false);
            setConflictRestorePrompt(null);
          }
        }}
      >
        <DialogContent className="bg-card border border-border text-card-foreground w-[calc(100vw-2rem)] sm:w-full sm:max-w-md p-6 rounded-xl">
          <DialogHeader className="space-y-2">
            <DialogTitle className="font-serif text-lg font-semibold text-foreground">
              {documentCopy.version} {conflictRestorePrompt?.version.revision}
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground text-pretty">
              {documentCopy.conflictRecoveryConfirm}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 bg-transparent border-0 p-0 m-0 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                conflictRestorePrompt?.resolve(false);
                setConflictRestorePrompt(null);
              }}
              className="min-h-11 sm:min-h-9 text-xs cursor-pointer"
            >
              {documentCopy.cancel}
            </Button>
            <Button
              type="button"
              onClick={() => {
                conflictRestorePrompt?.resolve(true);
                setConflictRestorePrompt(null);
              }}
              className="min-h-11 sm:min-h-9 text-xs cursor-pointer"
            >
              {documentCopy.restore}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
