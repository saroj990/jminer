import { prisma } from "@/lib/prisma";

export type OllamaRuntimeConfig = {
  baseUrl: string;
  model: string;
  fromUserPrefs: boolean;
};

export type OllamaTagsResult = {
  ok: boolean;
  baseUrl: string;
  models: string[];
  latencyMs: number | null;
  error: string | null;
};

export function envOllamaConfig(): OllamaRuntimeConfig {
  return {
    baseUrl: (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(
      /\/$/,
      "",
    ),
    model: process.env.OLLAMA_MODEL || "llama3.2",
    fromUserPrefs: false,
  };
}

/** Validates http(s) Ollama base URLs (host, Tailscale IP, etc.). */
export function normalizeOllamaBaseUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

export async function ollamaConfigForUser(userId: string): Promise<OllamaRuntimeConfig> {
  const prefs = await prisma.userPreferences.findUnique({
    where: { userId },
    select: { ollamaBaseUrl: true, ollamaModel: true },
  });
  const env = envOllamaConfig();
  const baseUrl =
    normalizeOllamaBaseUrl(prefs?.ollamaBaseUrl ?? "") ?? env.baseUrl;
  const model = prefs?.ollamaModel?.trim() || env.model;
  const fromUserPrefs = Boolean(
    (prefs?.ollamaBaseUrl && normalizeOllamaBaseUrl(prefs.ollamaBaseUrl)) ||
      prefs?.ollamaModel?.trim(),
  );
  return { baseUrl, model, fromUserPrefs };
}

export function ollamaModelMatches(configured: string, available: string): boolean {
  if (available === configured) return true;
  if (available.startsWith(`${configured}-`) || available.startsWith(`${configured}:`)) {
    return true;
  }
  return false;
}

export async function fetchOllamaModelNames(baseUrl: string): Promise<OllamaTagsResult> {
  const normalized = normalizeOllamaBaseUrl(baseUrl);
  if (!normalized) {
    return {
      ok: false,
      baseUrl: baseUrl,
      models: [],
      latencyMs: null,
      error: "Invalid URL. Use http://host:11434",
    };
  }

  const started = Date.now();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    const res = await fetch(`${normalized}/api/tags`, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timeout);
    const latencyMs = Date.now() - started;

    if (!res.ok) {
      return {
        ok: false,
        baseUrl: normalized,
        models: [],
        latencyMs,
        error: `Ollama responded with HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      models?: Array<{ name?: string; model?: string }>;
    };
    const models = (data.models ?? [])
      .map((m) => m.name || m.model || "")
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));

    return {
      ok: true,
      baseUrl: normalized,
      models,
      latencyMs,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      baseUrl: normalized,
      models: [],
      latencyMs: Date.now() - started,
      error:
        err instanceof Error
          ? err.name === "AbortError"
            ? "Timed out reaching Ollama"
            : `Cannot reach Ollama (${err.message})`
          : "Cannot reach Ollama",
    };
  }
}