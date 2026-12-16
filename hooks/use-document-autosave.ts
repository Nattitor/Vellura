"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { saveDocumentRevision } from "@/app/actions/documents";
import { DocumentAutosaveQueue, type DocumentIdentity } from "@/utils/document-autosave-queue";
export type { DocumentIdentity, AutosaveStatus } from "@/utils/document-autosave-queue";

export interface UseDocumentAutosaveOptions {
  document: DocumentIdentity | null;
  content: string;
  enabled: boolean;
  /** Updates the saved baseline only; saved.content may precede the current editor content. */
  onSaved?: (document: DocumentIdentity) => void;
}

export function useDocumentAutosave({ document, content, enabled, onSaved }: UseDocumentAutosaveOptions) {
  const [queue] = useState(() => new DocumentAutosaveQueue(saveDocumentRevision, document, content));
  const snapshot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  useEffect(() => {
    queue.setOnSaved(onSaved);
    return () => { queue.setOnSaved(undefined); };
  }, [queue, onSaved]);
  useEffect(() => {
    queue.update(document, content, enabled);
  }, [queue, document, content, enabled]);
  useEffect(() => () => {
    void queue.flushOnUnmount();
  }, [queue]);
  useEffect(() => {
    // A browser may cancel network activity on exit. Warn, never promise an unmount save.
    const warn = (event: BeforeUnloadEvent) => {
      if (!queue.getSnapshot().dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [queue]);
  return { ...snapshot, flush: queue.flush, retry: queue.retry, getSnapshot: queue.getSnapshot };
}
