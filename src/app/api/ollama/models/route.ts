import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserId } from "@/lib/api";
import {
  fetchOllamaModelNames,
  normalizeOllamaBaseUrl,
  ollamaConfigForUser,
  envOllamaConfig,
  ollamaModelMatches,
} from "@/lib/ollama-config";

const querySchema = z.object({
  baseUrl: z.string().optional(),
});

export async function GET(request: Request) {
  try {
    const userId = await requireUserId();
    const { baseUrl: baseUrlParam } = querySchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );

    const userConfig = await ollamaConfigForUser(userId);
    const baseUrl =
      (baseUrlParam && normalizeOllamaBaseUrl(baseUrlParam)) || userConfig.baseUrl;

    const tags = await fetchOllamaModelNames(baseUrl);
    const selectedModel = userConfig.model;
    const modelFound = tags.models.some((name) =>
      ollamaModelMatches(selectedModel, name),
    );

    return NextResponse.json({
      ...tags,
      selectedModel,
      modelFound,
      envDefaults: envOllamaConfig(),
    });
  } catch (err) {
    if (err instanceof Response) return err;
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid query" }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to list models" }, { status: 500 });
  }
}