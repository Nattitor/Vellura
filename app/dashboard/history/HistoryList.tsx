"use client";

import { useState, useMemo, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileText,
  ChevronRight,
  ChevronLeft,
  Search,
  X,
  Trash2,
  RotateCcw,
  Copy,
  Check,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/providers/language-provider";
import { languageTypeToBcp47 } from "@/utils/i18n/bcp47";
import { extractCompanyAndRole, stripMetadataComments } from "@/utils/extract-company";
import { getModelDisplayInfo as getModelInfo } from "@/utils/model-display";
import { deleteDocument, saveDocumentRevision } from "@/app/actions/documents";
import { exportDocumentToPDF } from "@/lib/pdf";
import { LetterSheet } from "@/components/dashboard/LetterSheet";
import { DocumentRevisionControls } from "@/components/dashboard/DocumentRevisionControls";
import { getDocumentCopy } from "@/utils/i18n/document-copy";
import {
  buildOfferWorkspaceHref,
  getWorkspaceSessionStorage,
  prepareReusedOfferDraft,
} from "@/utils/workspace-draft";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const EXPLICIT_ROLE_RE = /(?:^|[.\n\r|;])\s*(?:Puesto|Role|Position|Cargo|Poste)\s*:\s*([^.\n\r|;]{2,60})/i;

type Document = {
  id: string;
  user_id: string;
  company_name: string;
  job_description: string;
  generated_content: string;
  ai_model_used: string;
  created_at: string;
  revision?: number;
  output_language?: string | null;
};

function splitEditorialTitle(title: string): { lead: string; accent: string } {
  const trimmed = title.trim();
  const lastSpace = trimmed.lastIndexOf(" ");
  if (lastSpace <= 0) return { lead: trimmed, accent: "" };
  return {
    lead: trimmed.slice(0, lastSpace),
    accent: trimmed.slice(lastSpace + 1),
  };
}

function getCompanyAndRole(doc: Document): {
  company: string;
  role: string | null;
} {
  const explicitCompany =
    doc.company_name && doc.company_name !== "Not Specified"
      ? doc.company_name.trim()
      : "";

  if (explicitCompany.includes("•")) {
    const [left, right] = explicitCompany.split("•").map((part) => part.trim());
    return {
      company: left || explicitCompany,
      role: right && right.toLowerCase() !== "cover letter" ? right : null,
    };
  }

  const extracted = extractCompanyAndRole(doc.job_description, doc.generated_content);
  let company = explicitCompany;
  let role: string | null = null;

  if (extracted.includes("•")) {
    const [left, right] = extracted.split("•").map((part) => part.trim());
    if (!company && left) company = left;
    if (right && right.toLowerCase() !== "cover letter") {
      role = right;
    }
  } else if (!company) {
    company = extracted;
  }

  if (!role && doc.job_description) {
    const match = EXPLICIT_ROLE_RE.exec(doc.job_description);
    if (match?.[1]) {
      const candidate = match[1].trim();
      if (candidate.toLowerCase() !== company.toLowerCase()) {
        role = candidate;
      }
    }
  }

  if (role && role.toLowerCase() === company.toLowerCase()) {
    role = null;
  }

  return {
    company: company || extracted,
    role,
  };
}

function HistoryHeader({
  title,
  subtitle,
  count,
  countLabel,
}: {
  title: string;
  subtitle: string;
  count?: number;
  countLabel?: string;
}) {
  const { lead, accent } = splitEditorialTitle(title);

  return (
    <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border pb-6">
      <div className="min-w-0">
        <h1 className="font-serif text-[40px] md:text-[48px] font-normal leading-[1.06] tracking-[-0.025em] text-foreground text-balance break-words">
          {lead}
          {accent ? (
            <>
              {" "}
              <em className="italic font-normal text-primary">{accent}</em>
            </>
          ) : null}
        </h1>
        <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-muted-foreground text-pretty">
          {subtitle}
        </p>
      </div>
      {typeof count === "number" && count > 0 && countLabel ? (
        <p className="text-xs font-medium text-muted-foreground tabular-nums shrink-0">
          {count} · {countLabel}
        </p>
      ) : null}
    </header>
  );
}

export default function HistoryList({
  initialDocuments,
  draftScope,
  workspaceHref = "/dashboard",
}: {
  initialDocuments: Document[];
  draftScope?: string;
  workspaceHref?: string;
}) {
  const router = useRouter();
  const { t, language } = useLanguage();
  const documentCopy = getDocumentCopy(language);
  const locale = languageTypeToBcp47(language);

  const [documents, setDocuments] = useState<Document[]>(initialDocuments || []);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [docToDelete, setDocToDelete] = useState<Document | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
      }),
    [locale]
  );

  const getDisplayTitle = (doc: Document) =>
    doc.company_name && doc.company_name !== "Not Specified"
      ? doc.company_name
      : extractCompanyAndRole(doc.job_description, doc.generated_content);

  const filteredDocuments = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    if (!query) return documents;

    return documents.filter((doc) => {
      const displayTitle = (
        doc.company_name && doc.company_name !== "Not Specified"
          ? doc.company_name
          : extractCompanyAndRole(doc.job_description, doc.generated_content)
      ).toLowerCase();
      return (
        displayTitle.includes(query) ||
        doc.generated_content.toLowerCase().includes(query) ||
        doc.job_description.toLowerCase().includes(query)
      );
    });
  }, [documents, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredDocuments.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedDocuments = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredDocuments.slice(start, start + pageSize);
  }, [filteredDocuments, safePage, pageSize]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    setCurrentPage(1);
  };

  const handlePageChange = (page: number) => {
    if (page < 1 || page > totalPages) return;
    setCurrentPage(page);
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };

  const handleCopy = async (content: string, id: string) => {
    const cleanContent = stripMetadataComments(content).trim();
    try {
      await navigator.clipboard.writeText(cleanContent);
      setCopiedId(id);
      toast.success(t.history.copiedBtn);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error(t.workspace.copyError);
    }
  };

  const handleDownloadPDF = async (doc: Document) => {
    try {
      setDownloadingId(doc.id);
      await exportDocumentToPDF({
        content: doc.generated_content,
        targetName: getDisplayTitle(doc),
      });
      toast.success(documentCopy.pdfSuccess);
    } catch {
      toast.error(documentCopy.pdfError);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleReuseInWorkspace = (doc: Document) => {
    const scope = draftScope || doc.user_id;
    const result = prepareReusedOfferDraft(getWorkspaceSessionStorage(), {
      draftScope: scope,
      offerId: doc.id,
      jobDescription: doc.job_description,
    });
    if (!result.ok) {
      toast.error(t.history.reuseStorageError);
      return;
    }
    toast.success(t.history.reusedNotice);
    router.push(buildOfferWorkspaceHref(workspaceHref, result.offerId));
  };

  const handleDeleteConfirm = () => {
    if (!docToDelete) return;
    const targetId = docToDelete.id;

    startDeleteTransition(async () => {
      const res = await deleteDocument(targetId);
      if (res?.error) {
        toast.error(t.history.deleteError);
      } else {
        setDocuments((prev) => {
          const next = prev.filter((d) => d.id !== targetId);
          const nextTotalPages = Math.max(1, Math.ceil(next.length / pageSize));
          setCurrentPage((page) => Math.min(page, nextTotalPages));
          return next;
        });
        if (expandedId === targetId) setExpandedId(null);
        toast.success(t.history.deleteSuccess);
      }
      setDocToDelete(null);
    });
  };

  const getDocWordCount = (text: string) => {
    const clean = stripMetadataComments(text).trim();
    return clean ? clean.split(/\s+/).length : 0;
  };

  if (!documents || documents.length === 0) {
    return (
      <div className="w-full max-w-6xl mx-auto min-w-0 space-y-8">
        <HistoryHeader title={t.history.title} subtitle={t.history.subtitle} />

        <div className="flex flex-col items-center justify-center border-b border-border py-14 sm:py-20 px-4 text-center">
          <FileText className="w-9 h-9 text-muted-foreground" aria-hidden="true" />
          <h2 className="font-serif text-2xl font-normal tracking-tight text-foreground mt-5 text-balance">
            {t.history.emptyTitle}
          </h2>
          <p className="text-muted-foreground max-w-md text-sm leading-relaxed mt-2 text-pretty">
            {t.history.emptySubtitle}
          </p>
          <Link
            href="/dashboard"
            className="mt-7 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t.history.createFirst}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto min-w-0 space-y-6">
      <HistoryHeader
        title={t.history.title}
        subtitle={t.history.subtitle}
        count={documents.length}
        countLabel={t.history.generatedDoc}
      />

      {/* Archival Filter & Density Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between border-b border-border pb-5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="history-search" className="sr-only">
            {t.history.searchLabel}
          </label>
          <Input
            id="history-search"
            type="text"
            placeholder={t.history.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            className="pl-10 pr-11 h-11 text-base sm:text-sm w-full bg-transparent border-border focus-visible:bg-card/60"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label={t.history.resetFilters}
              onClick={() => handleSearchChange("")}
              className="absolute right-0.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer touch-target flex items-center justify-center rounded-md"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
          <span className="text-xs text-muted-foreground font-medium">
            {t.history.itemsPerPage}
          </span>
          <div className="inline-flex items-center border border-border rounded-lg p-0.5">
            {[6, 12, 24].map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={pageSize === size}
                onClick={() => {
                  setPageSize(size);
                  setCurrentPage(1);
                }}
                className={cn(
                  "min-h-11 sm:min-h-9 min-w-11 sm:min-w-9 px-2.5 text-xs rounded-md font-medium tabular-nums transition-colors cursor-pointer",
                  pageSize === size
                    ? "bg-secondary text-foreground font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {size}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Editorial Correspondence Ledger */}
      <section aria-label={t.history.title} className="min-w-0">
        {filteredDocuments.length > 0 && (
          <div className="hidden sm:grid sm:grid-cols-[minmax(0,1fr)_9rem_auto] items-center gap-4 px-2 pb-2.5 border-b border-border text-xs font-medium text-muted-foreground">
            <div className="min-w-0">{t.history.colCompany}</div>
            <div>{t.history.colDate}</div>
            <div className="text-right min-w-[12.5rem]" aria-hidden="true" />
          </div>
        )}

        {filteredDocuments.length === 0 && (
          <div className="py-14 text-center space-y-3 border-b border-border px-2">
            <Search className="w-8 h-8 text-muted-foreground mx-auto" aria-hidden="true" />
            <h2 className="font-serif text-xl font-normal text-foreground text-balance">
              {t.history.noMatchesFound}
            </h2>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setCurrentPage(1);
              }}
              className="min-h-11 sm:min-h-9 px-4 text-xs cursor-pointer"
            >
              {t.history.resetFilters}
            </Button>
          </div>
        )}

        {filteredDocuments.length > 0 && (
          <ul className="divide-y divide-border border-b border-border">
            {paginatedDocuments.map((doc) => {
              const isExpanded = expandedId === doc.id;
              const displayTitle = getDisplayTitle(doc);
              const { company, role } = getCompanyAndRole(doc);
              const { label: modelLabel } = getModelInfo(doc.ai_model_used);
              const wordCount = getDocWordCount(doc.generated_content);
              const formattedDate = dateFormatter.format(new Date(doc.created_at));
              const isCopied = copiedId === doc.id;
              const isDownloading = downloadingId === doc.id;

              return (
                <li key={doc.id} className="min-w-0">
                  <div
                    className={cn(
                      "px-1 sm:px-2 py-3.5 sm:py-4 transition-colors",
                      "flex flex-col gap-2 sm:grid sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-center sm:gap-4",
                      isExpanded ? "bg-secondary/35" : "hover:bg-secondary/20"
                    )}
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-controls={`history-document-${doc.id}`}
                      onClick={() => setExpandedId(isExpanded ? null : doc.id)}
                      className="group flex items-start gap-3 min-w-0 w-full min-h-11 py-1 text-left cursor-pointer rounded-sm"
                    >
                      <ChevronRight
                        aria-hidden="true"
                        className={cn(
                          "w-4 h-4 mt-1.5 shrink-0 text-muted-foreground transition-transform duration-150",
                          isExpanded && "rotate-90 text-primary"
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
                          <h2 className="font-serif text-[17px] sm:text-[18px] font-medium leading-snug text-foreground truncate max-w-full transition-colors group-hover:text-primary">
                            {company}
                          </h2>
                          {role ? (
                            <span className="text-xs sm:text-[13px] font-medium text-muted-foreground truncate max-w-full">
                              {role}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground mt-0.5 tabular-nums">
                          <span>
                            {wordCount} {t.history.docWordCount}
                          </span>
                          <span className="sm:hidden" aria-hidden="true">
                            ·
                          </span>
                          <time dateTime={doc.created_at} className="sm:hidden">
                            {formattedDate}
                          </time>
                        </div>
                      </div>
                    </button>

                    <time
                      dateTime={doc.created_at}
                      className="hidden sm:block text-xs text-muted-foreground tabular-nums"
                    >
                      {formattedDate}
                    </time>

                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1 pl-7 sm:pl-0 shrink-0">
                      {!isExpanded && (
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            aria-label={`${isCopied ? t.history.copiedBtn : t.history.copyBtn}: ${displayTitle}`}
                            title={isCopied ? t.history.copiedBtn : t.history.copyBtn}
                            onClick={() => void handleCopy(doc.generated_content, doc.id)}
                            className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary/70 transition-colors cursor-pointer inline-flex items-center justify-center"
                          >
                            {isCopied ? (
                              <Check
                                className="w-4 h-4 text-emerald-700 dark:text-emerald-400"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label={`${t.history.pdfBtn}: ${displayTitle}`}
                            title={t.history.pdfBtn}
                            disabled={isDownloading}
                            onClick={() => void handleDownloadPDF(doc)}
                            className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-0 sm:px-2.5 gap-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary/70 disabled:opacity-50 transition-colors cursor-pointer inline-flex items-center justify-center"
                          >
                            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="hidden sm:inline text-xs font-medium">PDF</span>
                          </button>
                          <span className="h-4 w-px bg-border mx-1" aria-hidden="true" />
                          <button
                            type="button"
                            aria-label={`${t.history.deleteBtn}: ${displayTitle}`}
                            title={t.history.deleteBtn}
                            onClick={() => setDocToDelete(doc)}
                            className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 rounded-md text-muted-foreground hover:text-destructive-text hover:bg-destructive/10 transition-colors cursor-pointer inline-flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      )}

                      <Button
                        type="button"
                        variant={isExpanded ? "secondary" : "ghost"}
                        size="sm"
                        onClick={() => setExpandedId(isExpanded ? null : doc.id)}
                        aria-expanded={isExpanded}
                        aria-controls={`history-document-${doc.id}`}
                        className="min-h-11 sm:min-h-9 px-3 text-xs font-medium cursor-pointer"
                      >
                        {isExpanded ? t.history.hideDetails : t.history.viewDetails}
                      </Button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div
                      id={`history-document-${doc.id}`}
                      className="border-t border-border/70 bg-secondary/20 px-2 py-5 sm:px-4 sm:py-6 space-y-5 min-w-0"
                    >
                      <LetterSheet
                        title={displayTitle}
                        content={stripMetadataComments(doc.generated_content)}
                        outputLanguage={doc.output_language}
                        onCopy={() => void handleCopy(doc.generated_content, doc.id)}
                        copied={isCopied}
                        onDownloadPdf={() => void handleDownloadPDF(doc)}
                        isDownloadingPdf={isDownloading}
                        metadataNote={`${formattedDate} · ${modelLabel}`}
                        extraActions={
                          <>
                            {doc.job_description?.trim() ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleReuseInWorkspace(doc)}
                                className="min-h-11 sm:min-h-9 px-3 text-xs border-[var(--paper-border)] bg-transparent text-[var(--paper-foreground)] hover:bg-black/5 cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                                <span>{t.history.reuseInWorkspace}</span>
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`${t.history.deleteBtn}: ${displayTitle}`}
                              onClick={() => setDocToDelete(doc)}
                              className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 text-destructive-text hover:bg-destructive/10 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </>
                        }
                      />

                      <DocumentRevisionControls
                        documentId={doc.id}
                        currentRevision={doc.revision ?? 1}
                        language={language}
                        onRestore={async (version) => {
                          if (!version.outputLanguage) return false;
                          const result = await saveDocumentRevision({
                            documentId: doc.id,
                            content: version.content,
                            expectedRevision: doc.revision ?? 1,
                            outputLanguage: version.outputLanguage,
                          });
                          if ("error" in result) {
                            if (result.error === "CONFLICT") {
                              toast.warning(documentCopy.conflict);
                              router.refresh();
                            } else {
                              toast.error(documentCopy.restoreError);
                            }
                            return false;
                          }
                          setDocuments((previous) =>
                            previous.map((entry) =>
                              entry.id === doc.id
                                ? {
                                    ...entry,
                                    generated_content: result.content,
                                    revision: result.revision,
                                    output_language: result.outputLanguage,
                                  }
                                : entry
                            )
                          );
                          return true;
                        }}
                      />

                      {doc.job_description?.trim() ? (
                        <details className="border-t border-border pt-3">
                          <summary className="min-h-11 flex items-center cursor-pointer text-xs font-semibold text-foreground select-none rounded-sm">
                            {t.history.originalPosting}
                          </summary>
                          <div className="mt-2 border-t border-border/70 pt-3">
                            <h3 className="sr-only">{t.history.originalPosting}</h3>
                            <p className="text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap break-words">
                              {doc.job_description}
                            </p>
                          </div>
                        </details>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {filteredDocuments.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-5">
            <div className="text-xs text-muted-foreground tabular-nums">
              <span>{t.history.showingResults} </span>
              <strong className="text-foreground">
                {(safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, filteredDocuments.length)}
              </strong>
              <span> {t.history.of} </span>
              <strong className="text-foreground">{filteredDocuments.length}</strong>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-full">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t.history.prevPage}
                onClick={() => handlePageChange(safePage - 1)}
                disabled={safePage === 1}
                className="min-h-11 min-w-11 sm:min-h-9 px-3 text-xs cursor-pointer inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t.history.prevPage}</span>
              </Button>

              <div className="flex flex-wrap items-center justify-center gap-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                  if (
                    totalPages > 5 &&
                    pageNum !== 1 &&
                    pageNum !== totalPages &&
                    Math.abs(pageNum - safePage) > 1
                  ) {
                    if (pageNum === 2 || pageNum === totalPages - 1) {
                      return (
                        <span key={pageNum} className="text-xs text-muted-foreground px-1">
                          ...
                        </span>
                      );
                    }
                    return null;
                  }

                  const isActive = pageNum === safePage;
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      aria-label={`${t.history.page} ${pageNum}`}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => handlePageChange(pageNum)}
                      className={cn(
                        "min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer flex items-center justify-center",
                        isActive
                          ? "bg-primary text-primary-foreground font-semibold"
                          : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                      )}
                    >
                      {pageNum}
                    </button>
                  );
                })}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t.history.nextPage}
                onClick={() => handlePageChange(safePage + 1)}
                disabled={safePage === totalPages}
                className="min-h-11 min-w-11 sm:min-h-9 px-3 text-xs cursor-pointer inline-flex items-center gap-1"
              >
                <span className="hidden sm:inline">{t.history.nextPage}</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </section>

      <Dialog open={!!docToDelete} onOpenChange={(open) => !open && setDocToDelete(null)}>
        <DialogContent className="bg-card border border-border text-card-foreground w-[calc(100vw-2rem)] sm:max-w-md p-6 rounded-xl">
          <DialogHeader className="space-y-3">
            <div className="mx-auto w-12 h-12 rounded-xl bg-destructive/10 border border-destructive/25 flex items-center justify-center text-destructive-text">
              <Trash2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="text-center space-y-1.5">
              <DialogTitle className="font-serif text-xl font-normal text-foreground">
                {t.history.confirmDeleteTitle}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed text-pretty">
                {t.history.confirmDeleteDesc}
              </DialogDescription>
            </div>
          </DialogHeader>

          {docToDelete && (
            <div className="p-3 bg-secondary/60 rounded-lg border border-border text-xs text-foreground truncate font-medium">
              {getDisplayTitle(docToDelete)}
            </div>
          )}

          <DialogFooter className="flex flex-row gap-2 pt-2 sm:justify-end bg-transparent border-0 p-0 m-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDocToDelete(null)}
              disabled={isDeleting}
              className="flex-1 text-xs min-h-11 cursor-pointer"
            >
              {t.history.cancelDeleteBtn}
            </Button>
            <Button
              type="button"
              onClick={handleDeleteConfirm}
              disabled={isDeleting}
              className="flex-1 bg-destructive hover:bg-destructive/90 text-destructive-foreground text-xs font-semibold min-h-11 cursor-pointer"
            >
              {isDeleting ? t.history.deletingBtn : t.history.deleteBtn}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
