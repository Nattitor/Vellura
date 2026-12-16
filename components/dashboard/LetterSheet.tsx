"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { Check, Copy, Download, Eye, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/providers/language-provider";
import { languageTypeToBcp47 } from "@/utils/i18n/bcp47";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";

interface LetterSheetProps {
  title: string;
  content: string;
  outputLanguage?: string | null;
  editable?: boolean;
  onContentChange?: (next: string) => void;
  onCopy?: () => void;
  copied?: boolean;
  onDownloadPdf?: () => void;
  isDownloadingPdf?: boolean;
  isStreaming?: boolean;
  metadataNote?: string | null;
  extraActions?: React.ReactNode;
  footerActions?: React.ReactNode;
  className?: string;
}

export function LetterSheet({
  title,
  content,
  outputLanguage,
  editable = false,
  onContentChange,
  onCopy,
  copied = false,
  onDownloadPdf,
  isDownloadingPdf = false,
  isStreaming = false,
  metadataNote,
  extraActions,
  footerActions,
  className,
}: LetterSheetProps) {
  const { t } = useLanguage();
  const [isEditing, setIsEditing] = useState(false);

  const trimmed = content.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const charCount = content.length;

  return (
    <article
      className={cn(
        "stationery-sheet rounded-lg overflow-hidden flex flex-col",
        className
      )}
    >
      {/* In-flow paper header toolbar (never overlapping text) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--paper-border)] px-5 py-3.5 sm:px-8">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-base sm:text-lg font-semibold text-[var(--paper-foreground)] truncate">
            {title || t.workspace.defaultDocTitle}
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--paper-muted)] tabular-nums">
            <span>
              {wordCount} {wordCount === 1 ? t.workspace.word : t.workspace.words}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {charCount} {charCount === 1 ? t.workspace.character : t.workspace.characters}
            </span>
            {metadataNote ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[220px]">{metadataNote}</span>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editable && !isStreaming && onContentChange && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsEditing((prev) => !prev)}
              className="min-h-11 sm:min-h-9 px-3 text-xs border-[var(--paper-border)] bg-transparent text-[var(--paper-foreground)] hover:bg-black/5 cursor-pointer"
            >
              {isEditing ? (
                <>
                  <Eye className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  <span>{t.workspace.previewBtn}</span>
                </>
              ) : (
                <>
                  <Pencil className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  <span>{t.workspace.editBtn}</span>
                </>
              )}
            </Button>
          )}

          {onCopy && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCopy}
              disabled={!trimmed}
              className="min-h-11 sm:min-h-9 px-3 text-xs border-[var(--paper-border)] bg-transparent text-[var(--paper-foreground)] hover:bg-black/5 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 mr-1.5 text-emerald-700" aria-hidden="true" />
                  <span>{t.workspace.copied}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  <span>{t.workspace.copy}</span>
                </>
              )}
            </Button>
          )}

          {onDownloadPdf && (
            <Button
              type="button"
              size="sm"
              onClick={onDownloadPdf}
              disabled={!trimmed || isStreaming || isDownloadingPdf}
              className="min-h-11 sm:min-h-9 px-3.5 text-xs bg-[#1B365D] text-white hover:bg-[#152B4B] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
              <span>{t.history.pdfBtn}</span>
            </Button>
          )}

          {extraActions}
        </div>
      </div>

      {/* Letter manuscript body */}
      <div lang={outputLanguage ? languageTypeToBcp47(normalizeOutputLanguage(outputLanguage)) : undefined} className="px-5 py-6 sm:px-10 sm:py-8">
        {isEditing && editable && onContentChange && !isStreaming ? (
          <Textarea
            aria-label={t.workspace.documentCanvas}
            value={content}
            onChange={(e) => onContentChange(e.target.value)}
            className="min-h-[420px] w-full max-w-[68ch] border-[var(--paper-border)] bg-transparent p-3 font-serif text-[16px] leading-[1.7] text-[var(--paper-foreground)] focus-visible:ring-[#1B365D] dark:bg-transparent"
          />
        ) : (
          <div className="max-w-[68ch] font-serif text-[16px] leading-[1.72] text-[var(--paper-foreground)] [&_p]:mb-4 [&_p:last-child]:mb-0 [&_h1]:font-serif [&_h1]:text-xl [&_h1]:font-semibold [&_h1]:mb-3 [&_h2]:font-serif [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:mt-5 [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-4 [&_li]:mb-1.5 [&_strong]:font-semibold">
            <ReactMarkdown>{content}</ReactMarkdown>
          </div>
        )}
      </div>

      {/* Footer note & post-draft refinements */}
      <div className="flex flex-col gap-3 border-t border-[var(--paper-border)] px-5 py-3.5 text-xs text-[var(--paper-muted)] sm:px-8">
        <span>{t.workspace.reviewReminder}</span>
        {footerActions ? (
          <div className="flex flex-col gap-2 border-t border-[var(--paper-border)]/70 pt-3">
            {footerActions}
          </div>
        ) : null}
      </div>
    </article>
  );
}
