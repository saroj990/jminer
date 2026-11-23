import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  envOllamaConfig,
  fetchOllamaModelNames,
  ollamaConfigForUser,
  ollamaModelMatches,
  normalizeOllamaBaseUrl,
} from "@/lib/ollama-config";

/**
 * Health check for local (Ollama) and online AI configuration.
 * Uses signed-in user's Ollama settings when available.
 */
export async function GET(request: Request) {
  const baseUrlParam = new URL(request.url).searchParams.get("baseUrl");
  const env = envOllamaConfig();

  let configuredModel = env.model;
  let baseUrl = env.baseUrl;

  try {
    const session = await auth();
    if (session?.user?.id) {
      const userOllama = await ollamaConfigForUser(session.user.id);
      baseUrl = userOllama.baseUrl;
      configuredModel = userOllama.model;
    }
  } catch {
    /* guest / unauthenticated */
  }

  if (baseUrlParam) {
    const normalized = normalizeOllamaBaseUrl(baseUrlParam);
    if (normalized) baseUrl = normalized;
  }

  const online = {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    cerebras: Boolean(process.env.CEREBRAS_API_KEY?.trim()),
    groq: Boolean(process.env.GROQ_API_KEY?.trim()),
  };
  const onlineReady = online.gemini || online.cerebras || online.groq;

  const tags = await fetchOllamaModelNames(baseUrl);
  const modelFound = tags.models.some((name) =>
    ollamaModelMatches(configuredModel, name),
  );

  const ollama = {
    ok: tags.ok,
    baseUrl: tags.baseUrl,
    configuredModel,
    modelFound,
    models: tags.models,
    latencyMs: tags.latencyMs,
    error: tags.error
      ? tags.error
      : modelFound
        ? null
        : tags.ok
          ? `Connected, but model "${configuredModel}" was not found on this server.`
          : null,
  };

  return NextResponse.json({
    ollama,
    online: {
      ready: onlineReady,
      providers: online,
    },
    checkedAt: new Date().toISOString(),
  });
}