"use client";

import { useState } from "react";
import { getDocumentRevisions } from "@/app/actions/documents";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DOCUMENT_LANGUAGES, type DocumentRevision, type DocumentLanguage } from "@/utils/document-revisions";
import { getDocumentCopy } from "@/utils/i18n/document-copy";
import { languageTypeToBcp47 } from "@/utils/i18n/bcp47";

export interface DocumentRevisionControlsProps {
  documentId: string | null;
  currentRevision: number | null;
  language: string;
  disabled?: boolean;
  /** Must flush pending edits, then save version.content using the current CAS revision.
   * Return false on cancellation/failure. Update editor content only after success.
   * The control obtains explicit recovery confirmation before calling this callback. */
  onRestore: (version: DocumentRevision) => Promise<void | boolean>;
}

export function DocumentRevisionControls(props: DocumentRevisionControlsProps) {
  if (!props.documentId) return null;
  return <RevisionHistory key={props.documentId} {...props} documentId={props.documentId} />;
}

function RevisionHistory({ documentId, currentRevision, language, disabled = false, onRestore }: DocumentRevisionControlsProps & { documentId: string }) {
  const copy = getDocumentCopy(language);
  const [versions, setVersions] = useState<DocumentRevision[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [error, setError] = useState<"load" | "restore" | null>(null);
  const [legacyLanguages, setLegacyLanguages] = useState<Record<number, DocumentLanguage>>({});
  const [pendingRestore, setPendingRestore] = useState<(DocumentRevision & { outputLanguage: DocumentLanguage }) | null>(null);
  const busy = loading || restoring !== null;

  async function fetchRevisions() {
    const result = await getDocumentRevisions(documentId);
    if ("error" in result) {
      setError("load");
      return false;
    }
    setVersions(result.revisions.slice().sort((a, b) => b.revision - a.revision));
    return true;
  }

  async function load() {
    if (busy || disabled) return;
    setLoading(true);
    setError(null);
    try {
      await fetchRevisions();
    } catch { setError("load"); }
    finally { setLoading(false); }
  }

  function requestRestore(version: DocumentRevision) {
    const outputLanguage = version.outputLanguage ?? legacyLanguages[version.revision];
    if (!outputLanguage || busy || disabled) return;
    setPendingRestore({ ...version, outputLanguage });
  }

  async function confirmRestore() {
    const target = pendingRestore;
    if (!target || busy || disabled) return;
    setPendingRestore(null);
    setRestoring(target.revision);
    setError(null);
    try {
      const outcome = await onRestore(target);
      if (outcome === false) {
        setError("restore");
      } else {
        await fetchRevisions().catch(() => undefined);
      }
    } catch { setError("restore"); }
    finally { setRestoring(null); }
  }

  const locale = languageTypeToBcp47(language === "Spanish" || language === "French" || language === "Portuguese" ? language : "English");
  return (
    <>
      <details className="border-t border-border py-3 text-sm text-foreground">
        <summary className="min-h-11 cursor-pointer content-center rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{copy.versions}</summary>
        <div className="space-y-3 pt-2" aria-busy={busy}>
          <p className="max-w-prose text-pretty text-muted-foreground">{copy.restoreHint}</p>
          <Button type="button" variant="outline" className="min-h-11 cursor-pointer" disabled={disabled || busy} onClick={() => void load()}>{loading ? copy.loading : versions === null ? copy.load : copy.refresh}</Button>
          {error && <p role="alert" className="text-xs text-destructive-text">{error === "load" ? copy.loadError : copy.restoreError}</p>}
          {versions?.length === 0 && <p className="text-xs text-muted-foreground">{copy.empty}</p>}
          {versions && versions.length > 0 && <ol className="divide-y divide-border" aria-label={copy.versions}>
            {versions.map(version => <li key={version.revision} className="space-y-2 py-3">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-medium tabular-nums">{copy.version} {version.revision}{version.revision === currentRevision ? ` · ${copy.current}` : ""}</span>
                <time className="text-xs tabular-nums text-muted-foreground" dateTime={version.createdAt}>{new Date(version.createdAt).toLocaleString(locale)}</time>
              </div>
              <details>
                <summary className="min-h-11 cursor-pointer content-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{copy.preview}</summary>
                <p lang={version.outputLanguage ? languageTypeToBcp47(version.outputLanguage) : undefined} className="max-h-64 overflow-auto whitespace-pre-wrap break-words bg-paper p-3 text-paper-foreground">{version.content}</p>
              </details>
              {!version.outputLanguage && <label className="flex max-w-sm flex-col gap-2">
                <span>{copy.unknownLanguage}</span>
                <select className="min-h-11 rounded-md border border-input bg-background px-3 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" value={legacyLanguages[version.revision] ?? ""} disabled={disabled || busy} onChange={event => {
                  const value = event.target.value;
                  if (DOCUMENT_LANGUAGES.some(item => item === value)) setLegacyLanguages(previous => ({ ...previous, [version.revision]: value as DocumentLanguage }));
                }}>
                  <option value="" disabled>{copy.selectLanguage}</option>
                  {DOCUMENT_LANGUAGES.map(value => <option key={value} value={value}>{new Intl.DisplayNames([locale], { type: "language" }).of(languageTypeToBcp47(value)) ?? value}</option>)}
                </select>
              </label>}
              <Button type="button" variant="outline" className="min-h-11 cursor-pointer" disabled={disabled || busy || version.revision === currentRevision || (!version.outputLanguage && !legacyLanguages[version.revision])} onClick={() => requestRestore(version)} aria-label={`${copy.restore} ${version.revision}`}>
                {restoring === version.revision ? copy.restoring : copy.restore}
              </Button>
            </li>)}
          </ol>}
        </div>
      </details>

      <Dialog open={pendingRestore !== null} onOpenChange={(open) => { if (!open) setPendingRestore(null); }}>
        <DialogContent className="bg-card border border-border text-card-foreground w-[calc(100vw-2rem)] sm:w-full sm:max-w-md p-6 rounded-xl">
          <DialogHeader className="space-y-2">
            <DialogTitle className="font-serif text-lg font-semibold text-foreground">
              {copy.version} {pendingRestore?.revision}
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground text-pretty">
              {copy.restoreConfirm}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 bg-transparent border-0 p-0 m-0 pt-2">
            <Button type="button" variant="outline" onClick={() => setPendingRestore(null)} className="min-h-11 sm:min-h-9 text-xs cursor-pointer">
              {copy.cancel}
            </Button>
            <Button type="button" onClick={() => void confirmRestore()} className="min-h-11 sm:min-h-9 text-xs cursor-pointer">
              {copy.restore}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
