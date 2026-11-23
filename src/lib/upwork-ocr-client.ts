"use client";

import { sortScreenshotFiles } from "@/lib/sort-screenshot-files";

/** Browser OCR — avoids Next server bundling tesseract workers. */
export async function ocrImageFiles(files: File[]): Promise<string> {
  if (!files.length) return "";

  const ordered = sortScreenshotFiles(files);

  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const parts: string[] = [];
    for (let i = 0; i < ordered.length; i++) {
      const { data } = await worker.recognize(ordered[i]);
      const text = data.text?.trim() ?? "";
      if (text) {
        const header =
          ordered.length > 1
            ? i === 0
              ? `--- SCREENSHOT 1 (primary — job title, connects top-right, client sidebar) ---`
              : `--- SCREENSHOT ${i + 1} ---`
            : null;
        parts.push(header ? `${header}\n${text}` : text);
      }
    }
    return parts.join("\n\n");
  } finally {
    await worker.terminate();
  }
}