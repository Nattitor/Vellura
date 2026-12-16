/** AI SDK 7's textStream omits error parts; preserve them for safe fallback and reasoning heartbeats. */
export function generationTextStream<Part extends { type: string }>(stream: ReadableStream<Part>) {
  return stream.pipeThrough(new TransformStream<Part, string>({
    transform(part, controller) {
      if (part.type === "text-delta" && "text" in part && typeof part.text === "string") {
        controller.enqueue(part.text);
      } else if (part.type === "reasoning-delta" || part.type === "reasoning") {
        // Emit an empty keepalive chunk so openGenerationStream recognizes active
        // reasoning progress and does not prematurely abort slow-thinking models.
        controller.enqueue("");
      } else if (part.type === "error") {
        controller.error("error" in part ? part.error : new Error("AI stream failed."));
      } else if (part.type === "abort") {
        controller.error(new DOMException("AI stream aborted.", "AbortError"));
      } else if ((part.type === "finish" || part.type === "finish-step") &&
          "finishReason" in part && typeof part.finishReason === "string" &&
          ["error", "length", "content-filter", "tool-calls"].includes(part.finishReason)) {
        controller.error(new Error("AI generation did not finish normally."));
      }
    },
  }));
}

export interface GenerationCandidate {
  provider: string;
  modelName: string;
  isFallback: boolean;
}

export function getProviderErrorStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) {
    return undefined;
  }
  return typeof error.statusCode === "number" ? error.statusCode : undefined;
}

export class GenerationUnavailableError extends Error {
  readonly exhaustedProviders: ReadonlySet<string>;

  constructor(exhaustedProviders: ReadonlySet<string>) {
    super("No generation candidate returned text.");
    this.name = "GenerationUnavailableError";
    this.exhaustedProviders = exhaustedProviders;
  }
}

interface GenerationStreamOptions<Candidate extends GenerationCandidate> {
  candidates: readonly Candidate[];
  signal: AbortSignal;
  openStream: (candidate: Candidate, signal: AbortSignal) => ReadableStream<string>;
  onFinish: (text: string, candidate: Candidate) => Promise<void>;
  onCandidateError?: (candidate: Candidate, error: unknown) => void;
  connectTimeoutMs?: number;
  maxProbeTimeoutMs?: number;
}

/**
 * Probe and consume the same reader: no abandoned tee branch, and no fallback
 * after text has reached the client. Only a clean EOF may trigger persistence.
 */
export async function openGenerationStream<Candidate extends GenerationCandidate>({
  candidates,
  signal,
  openStream,
  onFinish,
  onCandidateError,
  connectTimeoutMs = 7000,
  maxProbeTimeoutMs = Math.max(connectTimeoutMs * 3, 25_000),
}: GenerationStreamOptions<Candidate>) {
  const exhaustedProviders = new Set<string>();

  for (const candidate of candidates) {
    signal.throwIfAborted();
    if (exhaustedProviders.has(candidate.provider)) continue;

    const attempt = new AbortController();
    const attemptSignal = AbortSignal.any([signal, attempt.signal]);
    let reader: ReadableStreamDefaultReader<string> | undefined;
    const cancelProbe = () => {
      // cancel() also releases a pending read if a provider ignores abortSignal.
      void reader?.cancel(attemptSignal.reason).catch(() => undefined);
    };
    attemptSignal.addEventListener("abort", cancelProbe, { once: true });

    const abortForTimeout = () => {
      attempt.abort(new DOMException("AI connection timed out.", "TimeoutError"));
    };
    let idleTimeout = setTimeout(abortForTimeout, connectTimeoutMs);
    const hardTimeout = setTimeout(abortForTimeout, maxProbeTimeoutMs);
    const refreshIdleTimeout = () => {
      clearTimeout(idleTimeout);
      idleTimeout = setTimeout(abortForTimeout, connectTimeoutMs);
    };

    try {
      reader = openStream(candidate, attemptSignal).getReader();
      attemptSignal.throwIfAborted();
      let first = await reader.read();
      attemptSignal.throwIfAborted();
      // Some SDKs emit empty deltas (or reasoning heartbeats) before their first text token.
      while (!first.done && first.value.length === 0) {
        refreshIdleTimeout();
        first = await reader.read();
        attemptSignal.throwIfAborted();
      }
      if (first.done) throw new Error("AI returned an empty stream.");

      clearTimeout(idleTimeout);
      clearTimeout(hardTimeout);
      attemptSignal.removeEventListener("abort", cancelProbe);
      const liveReader = reader;
      let pendingFirst: ReadableStreamReadResult<string> | undefined = first;
      const textParts: string[] = [];
      const encoder = new TextEncoder();

      const source = new ReadableStream<string>({
        async pull(controller) {
          try {
            const next = pendingFirst ?? await liveReader.read();
            pendingFirst = undefined;
            attemptSignal.throwIfAborted();
            if (next.done) {
              liveReader.releaseLock();
              controller.close();
            } else {
              controller.enqueue(next.value);
            }
          } catch (error) {
            controller.error(error);
            attempt.abort(error);
            void liveReader.cancel(error).catch(() => undefined);
            liveReader.releaseLock();
          }
        },
        cancel(reason) {
          attempt.abort(reason);
          void liveReader.cancel(reason).catch(() => undefined);
          liveReader.releaseLock();
        },
      }, { highWaterMark: 0 });

      const stream = source.pipeThrough(new TransformStream<string, Uint8Array>({
        transform(text, controller) {
          textParts.push(text);
          controller.enqueue(encoder.encode(text));
        },
        async flush() {
          // The client must not receive a successful EOF before the atomic save.
          attemptSignal.throwIfAborted();
          await onFinish(textParts.join(""), candidate);
        },
      }), { signal: attemptSignal });

      return { stream, candidate };
    } catch (error) {
      attempt.abort(error);
      void reader?.cancel(error).catch(() => undefined);
      reader?.releaseLock();
      // Disconnecting is not a provider failure: never start another candidate.
      signal.throwIfAborted();
      const status = getProviderErrorStatus(error);
      if ((status === 429 || status === 403) &&
          (candidate.provider === "google" || candidate.provider === "openrouter" || candidate.provider === "groq")) {
        exhaustedProviders.add(candidate.provider);
      }
      onCandidateError?.(candidate, error);
    } finally {
      clearTimeout(idleTimeout);
      clearTimeout(hardTimeout);
      attemptSignal.removeEventListener("abort", cancelProbe);
    }
  }

  signal.throwIfAborted();
  throw new GenerationUnavailableError(exhaustedProviders);
}
