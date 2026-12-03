import { NextResponse } from "next/server";
import { z } from "zod";
import { getAiMode, requireUserId } from "@/lib/api";
import {
  buildUpworkParseFromPasteMessages,
  joinUpworkPasteChunks,
  parseUpworkExtractJson,
} from "@/lib/ai/upwork";
import { generateWithFallback } from "@/lib/ai/providers";
import { mergeUpworkOcrHints, normalizeUpworkParsed } from "@/lib/normalize-upwork-parsed";
import { derivePostedAtFromRelativeText } from "@/lib/upwork-posted-at";
import { evaluateUpworkImportReadiness } from "@/lib/upwork-import-requirements";

const schema = z.object({
  chunks: z.array(z.string()).min(1),
  capturedAt: z.string().datetime().optional(),
});

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const body = schema.parse(await request.json());

    const pasteText = joinUpworkPasteChunks(body.chunks);
    if (pasteText.trim().length < 80) {
      return NextResponse.json(
        { error: "Paste at least 80 characters of job text (one or more blocks)." },
        { status: 400 },
      );
    }

    const mode = await getAiMode(userId);
    const result = await generateWithFallback(
      mode,
      buildUpworkParseFromPasteMessages(pasteText),
      { userId },
    );

    let parsed;
    try {
      parsed = mergeUpworkOcrHints(
        normalizeUpworkParsed(parseUpworkExtractJson(result.text)),
        pasteText,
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
      pasteCharCount: pasteText.length,
      provider: result.provider,
      model: result.model,
      mode,
      importReadiness: readiness,
    });
  } catch (err) {
    if (err instanceof Response) return err;
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Parse failed" },
      { status: 502 },
    );
  }
}