/** Text from the first / primary screenshot (job header + connects). */
export function primaryScreenshotOcrText(ocrText: string): string {
  const marker = /---\s*SCREENSHOT\s+1\b[^\n]*---\s*\n?/i;
  if (!marker.test(ocrText)) return ocrText;
  const after = ocrText.replace(/^[\s\S]*?---\s*SCREENSHOT\s+1\b[^\n]*---\s*\n?/i, "");
  const end = after.search(/\n---\s*SCREENSHOT\s+\d+/i);
  return (end === -1 ? after : after.slice(0, end)).trim();
}

function parseConnectsNumber(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1 || n > 32) return null;
  return Math.round(n);
}

const CONNECT_PATTERNS = [
  /required\s+connects?\s+to\s+submit(?:\s+a\s+proposal)?[:\s]*(\d{1,2})\b/i,
  /(?:^|[\s>])(\d{1,2})\s*connects?\s*required/i,
  /required\s*connects?\s*[:\s]*(\d{1,2})\b/i,
  /submit(?:\s+a\s+proposal)?[:\s]*(\d{1,2})\s*connects?\b/i,
  /(\d{1,2})\s*connects?\s*to\s+apply/i,
  /(?:use|costs?|send\s+(?:a\s+)?proposal[^.\n]{0,100}?)(\d{1,2})\s*connects?\b/i,
];

function firstConnectsMatch(text: string, skipAvailableZero = true): number | null {
  const normalized = text.replace(/\s+/g, " ");
  for (const re of CONNECT_PATTERNS) {
    const m = normalized.match(re);
    if (m?.[1]) {
      const n = parseConnectsNumber(m[1]);
      if (n == null) continue;
      if (
        skipAvailableZero &&
        n === 0 &&
        /available\s+connects?\s*:\s*0/i.test(normalized) &&
        !/required\s+connects?/i.test(normalized)
      ) {
        continue;
      }
      if (n != null) return n;
    }
  }
  return null;
}

/** Heuristic Connects from OCR (top-right on screenshot 1 is most reliable). */
export function extractConnectsFromOcr(ocrText: string): number | null {
  const primary = primaryScreenshotOcrText(ocrText);
  const fromPrimary = firstConnectsMatch(primary);
  if (fromPrimary != null) return fromPrimary;
  return firstConnectsMatch(ocrText);
}