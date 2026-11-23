import { NextResponse } from "next/server";
import { z } from "zod";
import { getAiMode, requireUserId } from "@/lib/api";
import {
  buildUpworkParseFromOcrMessages,
  parseUpworkExtractJson,
} from "@/lib/ai/upwork";
import { generateWithFallback } from "@/lib/ai/providers";
import { mergeUpworkOcrHints, normalizeUpworkParsed } from "@/lib/normalize-upwork-parsed";
import { derivePostedAtFromRelativeText } from "@/lib/upwork-posted-at";
import { evaluateUpworkImportReadiness } from "@/lib/upwork-import-requirements";

const schema = z.object({
  ocrText: z.string().min(80),
  /** When browser OCR finished — used to resolve “posted 2 hours ago”. */
  capturedAt: z.string().datetime().optional(),
});

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const body = schema.parse(await request.json());

    const mode = await getAiMode(userId);
    const result = await generateWithFallback(
      mode,
      buildUpworkParseFromOcrMessages(body.ocrText),
      { userId },
    );

    let parsed;
    try {
      parsed = mergeUpworkOcrHints(
        normalizeUpworkParsed(parseUpworkExtractJson(result.text)),
        body.ocrText,
      );
    } catch (shapeErr) {
      const message =
        shapeErr instanceof z.ZodError
          ? `AI JSON did not match expected fields: ${shapeErr.issues.map((i) => i.path.join(".")).join(", ")}`
          : shapeErr instanceof Error
            ? shapeErr.message
            : "Could not parse AI response";
      return NextResponse.json({ error: message }, { status: 422 });
    }

    const capturedAt = body.capturedAt
      ? new Date(body.capturedAt)
      : new Date();
    const postedAt = derivePostedAtFromRelativeText(parsed.postedAtText, capturedAt);
    const withPosted = {
      ...parsed,
      postedAtIso: postedAt?.toISOString(),
    };

    const readiness = evaluateUpworkImportReadiness(withPosted);

    return NextResponse.json({
      parsed: withPosted,
      capturedAt: capturedAt.toISOString(),
      ocrCharCount: body.ocrText.length,
      provider: result.provider,
      model: result.model,
      mode,
      importReadiness: readiness,
    });
  } catch (err) {
    if (err instanceof Response) return err;
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        {
          error:
            "Request invalid: OCR text must be at least 80 characters after browser OCR.",
        },
        { status: 400 },
      );
    }
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Parse failed" },
      { status: 502 },
    );
  }
}