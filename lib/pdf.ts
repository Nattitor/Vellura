/**
 * Vellura | Editorial PDF Export Engine
 * Renders clean, structured serif cover letters with WinAnsi-safe punctuation
 * and consistent margins across every browser.
 */

export interface ExportPDFOptions {
  content: string;
  fileName?: string;
  targetName?: string;
}

export interface PdfTextSpan {
  text: string;
  bold: boolean;
}

export type PdfBlock =
  | { type: "heading"; spans: PdfTextSpan[] }
  | { type: "bullet"; spans: PdfTextSpan[] }
  | { type: "paragraph"; spans: PdfTextSpan[] };

/**
 * Normalizes typography that standard Type 1 Times (WinAnsi) cannot encode,
 * while preserving Latin-1 accented letters (á é í ó ú ñ ç ü à ê ô ã õ).
 */
export function normalizePdfText(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\u20AC/g, "EUR ")
    .replace(/\u0153/g, "oe")
    .replace(/\u0152/g, "OE")
    .replace(/\s*\u2014\s*/g, " -- ")
    .replace(/[\u2013\u2212]/g, "-")
    .replace(/[\u201C\u201D\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/\u2026/g, "...")
    .replace(/[\u2022\u25CF\u25AA]/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[^\x09\x0A\x20-\x7E\xA1-\xFF]/g, "")
    .replace(/EUR {2,}/g, "EUR ")
    .trim();
}

export function parseInlineSpans(line: string): PdfTextSpan[] {
  const cleaned = line.replace(/`([^`]+)`/g, "$1");
  const spans: PdfTextSpan[] = [];
  const boldPattern = /\*\*([^*]+)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = boldPattern.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      spans.push({
        text: cleaned.slice(lastIndex, match.index).replace(/\*(.*?)\*/g, "$1"),
        bold: false,
      });
    }
    spans.push({
      text: match[1],
      bold: true,
    });
    lastIndex = boldPattern.lastIndex;
  }

  if (lastIndex < cleaned.length) {
    spans.push({
      text: cleaned.slice(lastIndex).replace(/\*(.*?)\*/g, "$1"),
      bold: false,
    });
  }

  return spans.filter((s) => s.text.length > 0);
}

export function parseMarkdownBlocks(raw: string): PdfBlock[] {
  const normalized = normalizePdfText(raw);
  if (!normalized) return [];

  const blocks: PdfBlock[] = [];
  const rawLines = normalized.split("\n");
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    // Preserve intentional short line breaks (e.g. "Atentamente,\nAna Pérez")
    // while joining soft-wrapped prose lines cleanly.
    const isShortSignatureBlock =
      paragraphLines.length > 1 && paragraphLines.every((entry) => entry.length <= 52);
    if (isShortSignatureBlock) {
      for (const entry of paragraphLines) {
        blocks.push({
          type: "paragraph",
          spans: parseInlineSpans(entry),
        });
      }
    } else {
      blocks.push({
        type: "paragraph",
        spans: parseInlineSpans(paragraphLines.join(" ")),
      });
    }
    paragraphLines = [];
  };

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    const headingMatch = line.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      blocks.push({
        type: "heading",
        spans: parseInlineSpans(headingMatch[1].trim()),
      });
      continue;
    }

    const bulletMatch = line.match(/^[-*+]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      blocks.push({
        type: "bullet",
        spans: parseInlineSpans(bulletMatch[1].trim()),
      });
      continue;
    }

    const numberedMatch = line.match(/^(\d+[.)]\s+.+)$/);
    if (numberedMatch) {
      flushParagraph();
      blocks.push({
        type: "paragraph",
        spans: parseInlineSpans(numberedMatch[1].trim()),
      });
      continue;
    }

    paragraphLines.push(line);
  }

  flushParagraph();
  return blocks;
}

export function buildPdfFilename({
  fileName,
  targetName,
}: Pick<ExportPDFOptions, "fileName" | "targetName">): string {
  if (fileName && fileName.trim()) {
    const trimmed = fileName.trim();
    return trimmed.toLowerCase().endsWith(".pdf") ? trimmed : `${trimmed}.pdf`;
  }

  const slug = (targetName || "cover-letter")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);

  return `vellura-${slug || "cover-letter"}.pdf`;
}

export async function exportDocumentToPDF({
  content,
  fileName,
  targetName,
}: ExportPDFOptions): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const blocks = parseMarkdownBlocks(content);

  const margin = 22;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const maxLineWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - margin;

  let y = margin;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = margin;
    }
  };

  for (let idx = 0; idx < blocks.length; idx++) {
    const block = blocks[idx];
    const plainLine = block.spans.map((s) => s.text).join("");

    if (block.type === "heading") {
      if (idx > 0) y += 2;
      doc.setFont("times", "bold");
      doc.setFontSize(13);
      const wrapped = doc.splitTextToSize(plainLine, maxLineWidth) as string[];
      ensureSpace(wrapped.length * 6.2 + 8);
      for (const line of wrapped) {
        doc.text(line, margin, y);
        y += 6.2;
      }
      y += 2.5;
      continue;
    }

    const isBullet = block.type === "bullet";
    const indent = isBullet ? 5 : 0;
    const availableWidth = maxLineWidth - indent;
    const lineHeight = 5.6;
    doc.setFontSize(11);

    // Tokenize spans into words so mixed inline bold renders faithfully across wrapped lines.
    const tokens: Array<{ text: string; bold: boolean }> = [];
    for (const span of block.spans) {
      const parts = span.text.split(/(\s+)/).filter((part) => part.length > 0);
      for (const part of parts) {
        tokens.push({ text: part, bold: span.bold });
      }
    }

    const lines: Array<Array<{ text: string; bold: boolean }>> = [];
    let currentLine: Array<{ text: string; bold: boolean }> = [];
    let currentWidth = 0;

    for (const token of tokens) {
      if (currentLine.length === 0 && /^\s+$/.test(token.text)) continue;
      doc.setFont("times", token.bold ? "bold" : "normal");
      const tokenWidth = doc.getTextWidth(token.text);
      if (currentLine.length > 0 && currentWidth + tokenWidth > availableWidth) {
        lines.push(currentLine);
        currentLine = /^\s+$/.test(token.text) ? [] : [token];
        currentWidth = currentLine.length ? tokenWidth : 0;
      } else {
        currentLine.push(token);
        currentWidth += tokenWidth;
      }
    }
    if (currentLine.length > 0) lines.push(currentLine);

    for (let i = 0; i < lines.length; i++) {
      ensureSpace(lineHeight);
      if (isBullet && i === 0) {
        doc.setFont("times", "normal");
        doc.text("-", margin + 1.2, y);
      }
      let x = margin + indent;
      for (const token of lines[i]) {
        doc.setFont("times", token.bold ? "bold" : "normal");
        doc.text(token.text, x, y);
        x += doc.getTextWidth(token.text);
      }
      y += lineHeight;
    }

    y += isBullet ? 1.8 : 4.0;
  }

  const totalPages = doc.getNumberOfPages();
  if (totalPages > 1) {
    doc.setFont("times", "normal");
    doc.setFontSize(9);
    for (let page = 1; page <= totalPages; page++) {
      doc.setPage(page);
      doc.setTextColor(115, 110, 102);
      doc.text(`${page} / ${totalPages}`, pageWidth - margin, pageHeight - 12, {
        align: "right",
      });
    }
  }

  doc.save(buildPdfFilename({ fileName, targetName }));
}
