import type { DocumentActionError, DocumentLanguage, SaveDocumentRevisionInput, SaveDocumentRevisionResult } from "./document-revisions";

export interface DocumentIdentity { id: string; revision: number; content: string; outputLanguage: DocumentLanguage }
export type AutosaveStatus = "dirty" | "saving" | "saved" | "error" | "conflict" | "local";
export interface AutosaveSnapshot { status: AutosaveStatus; dirty: boolean; error: DocumentActionError | null; currentRevision: number | null }
type Save = (input: SaveDocumentRevisionInput) => Promise<SaveDocumentRevisionResult>;

/** One writer, one latest draft. Errors pause the queue until an explicit retry. */
export class DocumentAutosaveQueue {
  private document: DocumentIdentity | null;
  private content: string;
  private enabled = false;
  private error: DocumentActionError | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<boolean> | null = null;
  private generation = 0;
  private listeners = new Set<() => void>();
  private snapshot: AutosaveSnapshot;
  onSaved?: (document: DocumentIdentity) => void;
  setOnSaved(callback?: (document: DocumentIdentity) => void) { this.onSaved = callback; }

  constructor(private save: Save, document: DocumentIdentity | null, content: string, private delay = 750) {
    this.document = document;
    this.content = content;
    this.snapshot = this.compute();
  }
  private compute(): AutosaveSnapshot {
    const dirty = this.document ? this.content !== this.document.content : this.content.length > 0;
    return { dirty, currentRevision: this.document?.revision ?? null, error: this.error,
      status: !this.document || !this.enabled ? "local" : this.error ? (this.error.code === "CONFLICT" ? "conflict" : "error") : this.running ? "saving" : dirty ? "dirty" : "saved" };
  }
  private publish() { this.snapshot = this.compute(); this.listeners.forEach(listener => listener()); }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  cancelTimer = () => { if (this.timer !== undefined) clearTimeout(this.timer); this.timer = undefined; };
  suspend = () => { this.enabled = false; this.cancelTimer(); };
  flushOnUnmount = (): Promise<boolean> => {
    this.cancelTimer();
    if (!this.enabled || !this.document || this.error || (!this.snapshot.dirty && !this.running)) {
      this.suspend();
      return Promise.resolve(!this.snapshot.dirty);
    }
    return this.flush().finally(() => {
      this.suspend();
    });
  };
  update(document: DocumentIdentity | null, content: string, enabled: boolean) {
    if (document?.id !== this.document?.id || (document && this.document && document.revision > this.document.revision)) {
      this.generation++;
      this.document = document;
      this.error = null;
    }
    this.content = content;
    this.enabled = enabled;
    this.cancelTimer();
    this.publish();
    if (enabled && this.document && this.snapshot.dirty && !this.error && !this.running) {
      this.timer = setTimeout(() => { this.timer = undefined; void this.flush(); }, this.delay);
    }
  }
  flush = (): Promise<boolean> => {
    this.cancelTimer();
    if (this.running) return this.running;
    if (!this.document || !this.enabled) return Promise.resolve(!this.snapshot.dirty);
    if (this.error) return Promise.resolve(false);
    if (!this.snapshot.dirty) return Promise.resolve(true);
    // Defer execution so running is installed before the first request starts.
    this.running = Promise.resolve().then(() => this.drain()).finally(() => {
      this.running = null;
      this.publish();
      // A switched document can have acquired edits while the old request settled.
      if (this.enabled && this.document && this.snapshot.dirty && !this.error) {
        this.timer = setTimeout(() => { this.timer = undefined; void this.flush(); }, this.delay);
      }
    });
    this.publish();
    return this.running;
  };
  private async drain(): Promise<boolean> {
    while (this.enabled && this.document && this.content !== this.document.content && !this.error) {
      const generation = this.generation;
      const document = this.document;
      const content = this.content;
      let result: SaveDocumentRevisionResult;
      try { result = await this.save({ documentId: document.id, content, expectedRevision: document.revision, outputLanguage: document.outputLanguage }); }
      catch { result = { error: "Unable to save the document.", code: "UNAVAILABLE" }; }
      if (generation !== this.generation) return false;
      if ("error" in result) { this.error = result; this.publish(); return false; }
      this.document = { id: result.documentId, revision: result.revision, content: result.content, outputLanguage: result.outputLanguage };
      this.onSaved?.(this.document);
      this.publish();
    }
    return !this.compute().dirty;
  }
  retry = (): Promise<boolean> => {
    if (this.error?.code === "CONFLICT") return Promise.resolve(false);
    this.error = null;
    this.publish();
    return this.flush();
  };
}
