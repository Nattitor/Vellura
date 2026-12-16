import { createClient } from "@/utils/supabase/server";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, type LanguageModel } from "ai";
import { NextResponse } from "next/server";
import mammoth from "mammoth";
import { extractText } from "unpdf";
import { parseStoredUserKeys } from "@/utils/byok";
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

    // 5. Multi-Provider AI Cascade Runner
    // EXACT ORDER (Groq first — most reliable free quota):
    // 1st: Groq Qwen3.8 27B (text path; scanned PDFs without extractable text
    //   skip Groq and fall through to Google multimodal below)
    // 2nd-3rd: Google direct (Gemini 3.7 Flash + Gemma 4 31B, multimodal PDF support)
    // 4th-8th: OpenRouter free-tier (Nemotron Ultra/Super, Gemma 26B, Inkling, GLM 5.2)
    // Tier 3 local fallback (formatRawResumeTextLocally) runs if every candidate fails.
    let structuredResumeText = "";

    const aiCandidates: Array<{
      name: string;
      getModel: () => LanguageModel;
      canMultimodalPdf?: boolean;
    }> = [];

    const openrouterKey = userKeys.openrouter || process.env.OPENROUTER_API_KEY;
    const googleKey = userKeys.google || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const groqKey = userKeys.groq || process.env.GROQ_API_KEY;

    const getOpenRouterClient = () => {
      if (!openrouterKey) return null;
      return createOpenAI({
        baseURL: "https://openrouter.ai/api/v1",
        apiKey: openrouterKey,
        headers: {
          "HTTP-Referer": "https://vellura-ai.vercel.app",
          "X-Title": "Vellura AI Resume Parser",
        },
      });
    };

    const openrouterClient = getOpenRouterClient();

    const getGroqClient = () => {
      if (!groqKey) return null;
      return createOpenAI({
        baseURL: "https://api.groq.com/openai/v1",
        apiKey: groqKey,
      });
    };

    const groqClient = getGroqClient();

    // Groq direct FIRST (most reliable, independent free quota, no credit card).
    // Text-only path (multimodal PDF falls through to Google direct below,
    // which sets canMultimodalPdf).
    if (groqClient) {
      aiCandidates.push({
        name: "Qwen3.8 27B (Groq)",
        getModel: () => groqClient("qwen/qwen3.8-27b"),
      });
    }

    // GPT-OSS 120B intentionally NOT included here: structuring a resume
    // doesn't need a 120B reasoner, and a Groq 429 on Qwen would likely
    // repeat on the same account. Single Groq attempt → fast failover.
    // (GPT-OSS 120B remains the reasoning candidate in app/api/generate.)

    // Google direct AFTER Groq (multimodal PDF support)
    if (googleKey) {
      const googleClient = createGoogleGenerativeAI({ apiKey: googleKey });
      aiCandidates.push({
        name: "Gemini 3.7 Flash (Direct Google)",
        getModel: () => googleClient("gemini-3.7-flash"),
        canMultimodalPdf: true,
      });
      aiCandidates.push({
        name: "Gemma 4 31B (Direct Google)",
        getModel: () => googleClient("gemma-4-31b-it"),
        canMultimodalPdf: true,
      });
    }

    // 1st OpenRouter Priority: Nemotron 3 Ultra 550B (best reasoning free model)

    if (openrouterClient) {
      aiCandidates.push({
        name: "Nemotron 3 Ultra 550B (OpenRouter)",
        getModel: () => openrouterClient("nvidia/nemotron-3-ultra-550b-a55b:free"),
      });
    }

    // 2nd Priority: Nemotron 3 Super 120B
    if (openrouterClient) {
      aiCandidates.push({
        name: "Nemotron 3 Super 120B (OpenRouter)",
        getModel: () => openrouterClient("nvidia/nemotron-3-super-120b-a12b:free"),
      });
    }

    // 3rd Priority: Gemma 4 26B (OpenRouter)
    if (openrouterClient) {
      aiCandidates.push({
        name: "Gemma 4 26B (OpenRouter)",
        getModel: () => openrouterClient("google/gemma-4-26b-a4b-it:free"),
      });
    }

    // 4th Priority: Inkling (balanced)
    if (openrouterClient) {
      aiCandidates.push({
        name: "Inkling (OpenRouter)",
        getModel: () => openrouterClient("thinkingmachines/inkling:free"),
      });
    }

    // 5th Priority (Last): GLM 5.2 (speed fallback)
    if (openrouterClient) {
      aiCandidates.push({
        name: "GLM 5.2 (OpenRouter)",
        getModel: () => openrouterClient("z-ai/glm-5.2:free"),
      });
    }

    const isPdf = fileName.endsWith(".pdf") || fileType === "application/pdf";
    const isSparsePdf = isPdf && rawExtractedText.trim().length < SPARSE_PDF_TEXT_THRESHOLD;
    // For scanned or sparse-text PDFs (e.g. a lone "Page 1" watermark), try multimodal
    // PDF candidates first so text-only Groq does not hallucinate from 8 characters.
    const orderedCandidates = isSparsePdf
      ? [
          ...aiCandidates.filter((candidate) => candidate.canMultimodalPdf),
          ...aiCandidates.filter((candidate) => !candidate.canMultimodalPdf),
        ]
      : aiCandidates;

    const pipelineDeadline = Date.now() + TOTAL_PIPELINE_BUDGET_MS;

    // Execute AI Pipeline across candidates in strict order within total budget
    for (const candidate of orderedCandidates) {
      const remainingMs = pipelineDeadline - Date.now();
      if (remainingMs < 1500) break;
      const attemptTimeoutMs = Math.min(9000, remainingMs);

      try {
        console.log(`Attempting CV parsing with candidate: ${candidate.name}...`);

        if (candidate.canMultimodalPdf && isSparsePdf) {
          const result = await generateText({
            model: candidate.getModel(),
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
            structuredResumeText = cleanMarkdownSpacing(result.text);
            break;
          }
        } else if (!isSparsePdf && rawExtractedText && rawExtractedText.trim().length > 0) {
          const result = await generateText({
            model: candidate.getModel(),
            maxRetries: 0,
            abortSignal: AbortSignal.timeout(attemptTimeoutMs),
            prompt: `${parsingInstruction}\n\nRAW RESUME TEXT:\n${rawExtractedText.slice(0, MAX_RESUME_CHARS)}`,
          });
          if (result.text && result.text.trim().length > 50) {
            structuredResumeText = cleanMarkdownSpacing(result.text);
            break;
          }
        }
      } catch (candidateErr: unknown) {
        const message = candidateErr instanceof Error ? candidateErr.message : String(candidateErr);
        console.warn(`Candidate ${candidate.name} failed:`, message);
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
    console.error("Resume parsing fatal error:", error);
    return new NextResponse(
      "No se pudo procesar el archivo. Verifica el formato del documento e inténtalo de nuevo.",
      { status: 500 }
    );
  }
}
