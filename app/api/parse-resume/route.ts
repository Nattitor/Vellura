import { createClient } from "@/utils/supabase/server";
import { generateText, type LanguageModel } from "ai";
import { NextResponse } from "next/server";
import mammoth from "mammoth";
import { extractText } from "unpdf";
import { parseStoredUserKeys } from "@/utils/byok";
import type { AIModelDefinition, AIProviderId } from "@/utils/ai-models";
import { resolveAIModel } from "@/utils/ai-providers";
import { getModelCatalog, invalidateProviderCatalog } from "@/utils/model-catalog";
import { selectStandardModels } from "@/utils/model-discovery";
import { getPlatformProviderOrder, modelHealth } from "@/utils/model-health";
import { getProviderErrorStatus } from "@/utils/generation-stream";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";
import { formatRawResumeTextLocally, getLocalResumeWarning } from "@/utils/resume-local-format";
import { buildResumeParsingPrompt } from "@/utils/resume-prompt";

export const maxDuration = 60; // Allow sufficient time for AI processing

const MAX_RESUME_CHARS = 60_000;
const SPARSE_PDF_TEXT_THRESHOLD = 150;
const TOTAL_PIPELINE_BUDGET_MS = 50_000;
const PARSE_RATE_WINDOW_MS = 10 * 60 * 1000;
const PARSE_RATE_MAX_REQUESTS = 10;
const parseRateBuckets = new Map<string, number[]>();

function checkParseRateLimit(userId: string): boolean {
  const now = Date.now();
  const cutoff = now - PARSE_RATE_WINDOW_MS;
  const recent = (parseRateBuckets.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= PARSE_RATE_MAX_REQUESTS) {
    parseRateBuckets.set(userId, recent);
    return false;
  }
  recent.push(now);
  parseRateBuckets.set(userId, recent);
  if (parseRateBuckets.size > 5000) {
    for (const [key, timestamps] of parseRateBuckets.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) parseRateBuckets.delete(key);
      else parseRateBuckets.set(key, active);
    }
  }
  return true;
}

/**
 * Sanitizes markdown spacing, eliminating multiple consecutive blank lines
 * and fixing paragraph and list formatting.
 */
function cleanMarkdownSpacing(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+$/gm, "") // trim trailing line spaces
    .replace(/\n{3,}/g, "\n\n") // max 1 blank line between blocks
    .trim();
}

function supportsMultimodalPdf(model: AIModelDefinition): boolean {
  if (model.provider === "google" || model.provider === "vertex" || model.provider === "anthropic" || model.provider === "openai") {
    return true;
  }
  if (model.provider === "openrouter") {
    return /(?:gemini|claude|gpt-4o|gemma-4)/i.test(model.id);
  }
  return false;
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();

    // 1. Verify User Authentication
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return new NextResponse("Unauthorized", { status: 401 });
    }

    if (!checkParseRateLimit(user.id)) {
      return new NextResponse("Too many resume parsing requests. Please wait a few minutes.", {
        status: 429,
      });
    }

    // 2. Extract and Validate File from FormData
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return new NextResponse("No resume file uploaded", { status: 400 });
    }

    // Max file size: 12MB
    if (file.size > 12 * 1024 * 1024) {
      return new NextResponse("File size exceeds 12MB limit", { status: 400 });
    }

    const fileName = file.name.toLowerCase();
    const fileType = file.type;
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 3. Local Text Extraction (Zero API dependencies)
    let rawExtractedText = "";

    if (fileName.endsWith(".pdf") || fileType === "application/pdf") {
      try {
        const { text } = await extractText(new Uint8Array(arrayBuffer));
        rawExtractedText = Array.isArray(text) ? text.join("\n") : (text || "");
      } catch (pdfErr) {
        console.warn("unpdf text extraction failed:", pdfErr);
      }
    } else if (
      fileName.endsWith(".docx") ||
      fileType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      try {
        const mammothResult = await mammoth.extractRawText({ buffer });
        rawExtractedText = mammothResult.value || "";
      } catch (docxErr) {
        console.warn("Mammoth DOCX extraction failed:", docxErr);
      }
    } else if (
      fileName.endsWith(".txt") ||
      fileName.endsWith(".md") ||
      fileType.startsWith("text/")
    ) {
      rawExtractedText = buffer.toString("utf-8");
    } else {
      return new NextResponse(
        "Unsupported file format. Please upload a PDF, Word (.docx), or Text (.txt, .md) file.",
        { status: 400 }
      );
    }

    // 4. Fetch User's BYOK Keys & UI language
    const { data: profile } = await supabase
      .from("profiles")
      .select("byok_key, ui_language")
      .eq("id", user.id)
      .single();

    // Decrypt and parse user BYOK keys (profiles.byok_key is stored encrypted)
    const userKeys = parseStoredUserKeys(profile?.byok_key);

    const autoTranslate = formData.get("autoTranslate") === "true";
    const targetLanguage = normalizeOutputLanguage(formData.get("targetLanguage"), "Spanish");
    const uiLanguage = normalizeOutputLanguage(
      formData.get("uiLanguage") || profile?.ui_language || targetLanguage,
      "Spanish"
    );

    const parsingInstruction = buildResumeParsingPrompt({ autoTranslate, targetLanguage });

    // 5. Dynamic Multi-Provider AI Cascade (unified with /api/generate live catalog — zero hardcoded IDs)
    const platformOrder = getPlatformProviderOrder();
    const configuredByokProviders = Object.keys(userKeys) as AIProviderId[];
    const providersToDiscover = Array.from(new Set<AIProviderId>([...platformOrder, ...configuredByokProviders]));

    const catalog = await getModelCatalog({
      userId: user.id,
      userKeys,
      onlyProviders: providersToDiscover,
    });

    const hasPlatformKey = (provider: AIProviderId) =>
      provider === "google"
        ? !!process.env.GOOGLE_GENERATIVE_AI_API_KEY
        : provider === "groq"
          ? !!process.env.GROQ_API_KEY
          : provider === "openrouter"
            ? !!process.env.OPENROUTER_API_KEY
            : false;

    const availablePlatformModels = catalog.models.filter(
      (model) => (hasPlatformKey(model.provider) || !!userKeys[model.provider]) && (model.platformAvailable ?? model.isFree)
    );

    const standardModels = selectStandardModels(availablePlatformModels, "speed", {
      providerOrder: platformOrder,
      health: modelHealth,
      maxPerProvider: 2,
    });

    // If the user configured BYOK providers (e.g. Vertex, OpenAI, Anthropic, NVIDIA, Mistral, xAI, Custom),
    // append up to 1 model per BYOK provider as fallback when platform models are unavailable or exhausted.
    const seen = new Set(standardModels.map((m) => `${m.provider}:${m.id}`));
    const byokFallbacks: AIModelDefinition[] = [];
    for (const provider of configuredByokProviders) {
      const candidate = catalog.models.find(
        (model) => model.provider === provider && !seen.has(`${model.provider}:${model.id}`)
      );
      if (candidate) {
        seen.add(`${candidate.provider}:${candidate.id}`);
        byokFallbacks.push(candidate);
      }
    }

    const aiCandidates: Array<{
      name: string;
      provider: AIProviderId;
      modelId: string;
      model: LanguageModel;
      canMultimodalPdf: boolean;
    }> = [];

    for (const definition of [...standardModels, ...byokFallbacks]) {
      try {
        const resolved = resolveAIModel({
          providerId: definition.provider,
          modelId: definition.id,
          models: catalog.models,
          userKeys,
        });
        aiCandidates.push({
          name: `${definition.name} (${definition.provider})`,
          provider: definition.provider,
          modelId: definition.id,
          model: resolved.model,
          canMultimodalPdf: supportsMultimodalPdf(definition),
        });
      } catch {
        // Skip candidates whose credentials are absent or invalid.
      }
    }

    const isPdf = fileName.endsWith(".pdf") || fileType === "application/pdf";
    const isSparsePdf = isPdf && rawExtractedText.trim().length < SPARSE_PDF_TEXT_THRESHOLD;
    // For scanned or sparse-text PDFs (e.g. a lone "Page 1" watermark), try multimodal
    // PDF candidates first so text-only models do not hallucinate from 8 characters.
    const orderedCandidates = isSparsePdf
      ? [
          ...aiCandidates.filter((candidate) => candidate.canMultimodalPdf),
          ...aiCandidates.filter((candidate) => !candidate.canMultimodalPdf),
        ]
      : aiCandidates;

    let structuredResumeText = "";
    const pipelineDeadline = Date.now() + TOTAL_PIPELINE_BUDGET_MS;
    const exhaustedProviders = new Set<AIProviderId>();

    // Execute AI Pipeline across dynamically discovered candidates within total budget
    for (const candidate of orderedCandidates) {
      if (exhaustedProviders.has(candidate.provider)) continue;
      const remainingMs = pipelineDeadline - Date.now();
      if (remainingMs < 1500) break;
      const attemptTimeoutMs = Math.min(11_000, remainingMs);

      try {
        if (candidate.canMultimodalPdf && isSparsePdf) {
          const result = await generateText({
            model: candidate.model,
            maxRetries: 0,
            abortSignal: AbortSignal.timeout(attemptTimeoutMs),
            messages: [
              {
                role: "user",
                content: [
                  {
                    type: "file",
                    data: buffer,
                    mediaType: "application/pdf",
                  },
                  {
                    type: "text",
                    text: parsingInstruction,
                  },
                ],
              },
            ],
          });
          if (result.text && result.text.trim().length > 50) {
            modelHealth.recordSuccess(candidate.provider, candidate.modelId);
            structuredResumeText = cleanMarkdownSpacing(result.text);
            break;
          }
        } else if (!isSparsePdf && rawExtractedText && rawExtractedText.trim().length > 0) {
          const result = await generateText({
            model: candidate.model,
            maxRetries: 0,
            abortSignal: AbortSignal.timeout(attemptTimeoutMs),
            prompt: `${parsingInstruction}\n\nRAW RESUME TEXT:\n${rawExtractedText.slice(0, MAX_RESUME_CHARS)}`,
          });
          if (result.text && result.text.trim().length > 50) {
            modelHealth.recordSuccess(candidate.provider, candidate.modelId);
            structuredResumeText = cleanMarkdownSpacing(result.text);
            break;
          }
        }
      } catch (candidateErr: unknown) {
        const status = getProviderErrorStatus(candidateErr);
        modelHealth.recordFailure(candidate.provider, candidate.modelId, status);
        if (status === 404 || status === 410) {
          invalidateProviderCatalog(candidate.provider, userKeys[candidate.provider] ? user.id : "platform");
        }
        if (status === 429 || status === 403) {
          exhaustedProviders.add(candidate.provider);
        }
        console.warn("CV parsing candidate unavailable", {
          provider: candidate.provider,
          model: candidate.modelId,
          status,
        });
      }
    }

    const clampResume = (value: string) =>
      value.length > MAX_RESUME_CHARS
        ? { text: value.slice(0, MAX_RESUME_CHARS).trimEnd(), truncated: true }
        : { text: value, truncated: false };

    // 6. Tier 3: Zero-Crash Resilient Fallback with Smart Local Formatting
    if (structuredResumeText && structuredResumeText.length > 50) {
      const { text, truncated } = clampResume(structuredResumeText);
      return NextResponse.json({
        success: true,
        resumeText: text,
        aiStructured: true,
        ...(truncated ? { truncated: true } : {}),
      });
    }

    // If AI failed or no keys configured, format locally into clean markdown structure
    if (rawExtractedText && rawExtractedText.trim().length > 0) {
      const formattedLocalResume = formatRawResumeTextLocally(rawExtractedText);
      const { text, truncated } = clampResume(formattedLocalResume);

      return NextResponse.json({
        success: true,
        resumeText: text,
        aiStructured: false,
        warning: getLocalResumeWarning(uiLanguage),
        ...(truncated ? { truncated: true } : {}),
      });
    }

    return new NextResponse(
      "No se pudo extraer texto del archivo subido. Asegúrate de que el documento no sea una imagen escaneada vacía.",
      { status: 422 }
    );
  } catch (error: unknown) {
    console.error("Resume parsing fatal error:", error instanceof Error ? error.name : "UnknownError");
    return new NextResponse(
      "No se pudo procesar el archivo. Verifica el formato del documento e inténtalo de nuevo.",
      { status: 500 }
    );
  }
}
