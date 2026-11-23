import { NextResponse } from "next/server";
import { z } from "zod";
import { getAiMode, requireUserId } from "@/lib/api";
import { getConfiguredProviders, type AIMode } from "@/lib/ai/providers";
import {
  envOllamaConfig,
  normalizeOllamaBaseUrl,
  ollamaConfigForUser,
} from "@/lib/ollama-config";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const userId = await requireUserId();
    const mode = await getAiMode(userId);
    const prefs = await prisma.userPreferences.findUnique({ where: { userId } });
    const ollama = await ollamaConfigForUser(userId);
    const env = envOllamaConfig();

    return NextResponse.json({
      mode,
      primaryResumeId: prefs?.primaryResumeId ?? null,
      onlineProviders: getConfiguredProviders("online"),
      localProviders: getConfiguredProviders("local"),
      ollamaBaseUrl: ollama.baseUrl,
      ollamaModel: ollama.model,
      ollamaBaseUrlOverride: prefs?.ollamaBaseUrl ?? null,
      ollamaModelOverride: prefs?.ollamaModel ?? null,
      ollamaFromUserPrefs: ollama.fromUserPrefs,
      ollamaEnvDefaults: env,
    });
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ error: "Failed to load preferences" }, { status: 500 });
  }
}

const schema = z
  .object({
    aiMode: z.enum(["online", "local"]).optional(),
    primaryResumeId: z.string().nullable().optional(),
    ollamaBaseUrl: z.string().nullable().optional(),
    ollamaModel: z.string().max(120).nullable().optional(),
  })
  .refine(
    (b) =>
      b.aiMode !== undefined ||
      b.primaryResumeId !== undefined ||
      b.ollamaBaseUrl !== undefined ||
      b.ollamaModel !== undefined,
    { message: "No preference fields to update" },
  );

export async function PUT(request: Request) {
  try {
    const userId = await requireUserId();
    const body = schema.parse(await request.json());

    if (body.primaryResumeId) {
      const owned = await prisma.resume.findFirst({
        where: { id: body.primaryResumeId, userId },
      });
      if (!owned) {
        return NextResponse.json({ error: "Resume not found" }, { status: 404 });
      }
    }

    if (body.ollamaBaseUrl !== undefined && body.ollamaBaseUrl !== null) {
      const normalized = normalizeOllamaBaseUrl(body.ollamaBaseUrl);
      if (!normalized) {
        return NextResponse.json(
          { error: "Invalid Ollama URL. Example: http://100.x.x.x:11434" },
          { status: 400 },
        );
      }
    }

    if (body.ollamaModel !== undefined && body.ollamaModel !== null) {
      const model = body.ollamaModel.trim();
      if (!model) {
        return NextResponse.json({ error: "Model name cannot be empty" }, { status: 400 });
      }
    }

    const prefs = await prisma.userPreferences.upsert({
      where: { userId },
      create: {
        userId,
        aiMode: body.aiMode ?? "online",
        primaryResumeId: body.primaryResumeId ?? null,
        ollamaBaseUrl:
          body.ollamaBaseUrl === undefined
            ? null
            : body.ollamaBaseUrl === null
              ? null
              : normalizeOllamaBaseUrl(body.ollamaBaseUrl),
        ollamaModel:
          body.ollamaModel === undefined
            ? null
            : body.ollamaModel === null
              ? null
              : body.ollamaModel.trim(),
      },
      update: {
        ...(body.aiMode !== undefined ? { aiMode: body.aiMode } : {}),
        ...(body.primaryResumeId !== undefined
          ? { primaryResumeId: body.primaryResumeId }
          : {}),
        ...(body.ollamaBaseUrl !== undefined
          ? {
              ollamaBaseUrl:
                body.ollamaBaseUrl === null
                  ? null
                  : normalizeOllamaBaseUrl(body.ollamaBaseUrl),
            }
          : {}),
        ...(body.ollamaModel !== undefined
          ? {
              ollamaModel:
                body.ollamaModel === null ? null : body.ollamaModel.trim(),
            }
          : {}),
      },
    });

    const ollama = await ollamaConfigForUser(userId);

    return NextResponse.json({
      mode: prefs.aiMode as AIMode,
      primaryResumeId: prefs.primaryResumeId,
      onlineProviders: getConfiguredProviders("online"),
      localProviders: getConfiguredProviders("local"),
      ollamaBaseUrl: ollama.baseUrl,
      ollamaModel: ollama.model,
      ollamaBaseUrlOverride: prefs.ollamaBaseUrl,
      ollamaModelOverride: prefs.ollamaModel,
    });
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ error: "Failed to update preferences" }, { status: 500 });
  }
}