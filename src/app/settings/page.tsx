"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { useTheme, type Theme } from "@/components/theme-provider";
import { Button, TextField } from "@/components/ui";
import type { AIMode } from "@/lib/ai/providers";

type Prefs = {
  mode: AIMode;
  onlineProviders: string[];
  localProviders: string[];
  ollamaBaseUrl: string;
  ollamaModel: string;
  ollamaBaseUrlOverride: string | null;
  ollamaModelOverride: string | null;
  ollamaFromUserPrefs?: boolean;
  ollamaEnvDefaults?: { baseUrl: string; model: string };
};

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [ollamaUrl, setOllamaUrl] = useState("");
  const [ollamaModel, setOllamaModel] = useState("");
  const [modelOptions, setModelOptions] = useState<string[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [modelsLatency, setModelsLatency] = useState<number | null>(null);

  const load = () => {
    fetch("/api/preferences")
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load settings");
        return res.json();
      })
      .then((data: Prefs) => {
        setPrefs(data);
        setOllamaUrl(data.ollamaBaseUrlOverride ?? data.ollamaBaseUrl);
        setOllamaModel(data.ollamaModelOverride ?? data.ollamaModel);
      })
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    load();
  }, []);

  const setMode = async (aiMode: AIMode) => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aiMode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setPrefs((prev) =>
        prev
          ? {
              ...prev,
              mode: data.mode,
              onlineProviders: data.onlineProviders,
              localProviders: data.localProviders,
            }
          : data,
      );
      setMessage(
        aiMode === "local"
          ? "AI mode set to Local (Ollama)."
          : "AI mode set to Online (Gemini → Cerebras → Groq).",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const fetchModels = async () => {
    setModelsLoading(true);
    setModelsError(null);
    setMessage(null);
    try {
      const q = new URLSearchParams();
      if (ollamaUrl.trim()) q.set("baseUrl", ollamaUrl.trim());
      const res = await fetch(`/api/ollama/models?${q.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not fetch models");
      if (!data.ok) throw new Error(data.error || "Ollama unreachable");
      setModelOptions(data.models ?? []);
      setModelsLatency(data.latencyMs ?? null);
      if (data.models?.length && !data.models.includes(ollamaModel)) {
        const preferred =
          data.models.find((m: string) => data.modelFound && m === data.selectedModel) ??
          data.models[0];
        setOllamaModel(preferred);
      }
      setMessage(`Found ${data.models?.length ?? 0} models on ${data.baseUrl}.`);
    } catch (err) {
      setModelsError(err instanceof Error ? err.message : "Fetch failed");
      setModelOptions([]);
    } finally {
      setModelsLoading(false);
    }
  };

  const saveOllama = async () => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ollamaBaseUrl: ollamaUrl.trim() || null,
          ollamaModel: ollamaModel.trim() || null,
          aiMode: "local",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setPrefs((prev) =>
        prev
          ? {
              ...prev,
              mode: data.mode,
              ollamaBaseUrl: data.ollamaBaseUrl,
              ollamaModel: data.ollamaModel,
              ollamaBaseUrlOverride: data.ollamaBaseUrlOverride,
              ollamaModelOverride: data.ollamaModelOverride,
            }
          : data,
      );
      setMessage("Ollama server and model saved. Local AI mode is active.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const resetOllamaToEnv = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ollamaBaseUrl: null, ollamaModel: null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset");
      load();
      setMessage("Using Ollama defaults from .env again.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="mb-6">
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
          Preferences
        </p>
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold text-[var(--ink)]">
          Settings
        </h1>
      </div>

      <section className="mb-6 max-w-2xl rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-[var(--shadow)]">
        <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-[var(--ink)]">
          Appearance
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
          Switch between the light workspace and a black theme. Preference is saved in this
          browser. Resume preview stays paper-white for export accuracy.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {(
            [
              ["light", "Light", "Soft mint canvas"],
              ["dark", "Black", "Near-black panels with teal accents"],
            ] as const
          ).map(([value, label, hint]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value as Theme)}
              className={`rounded-xl border p-4 text-left transition ${
                theme === value
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-[var(--line)] hover:border-[var(--accent)]"
              }`}
            >
              <p className="font-semibold text-[var(--ink)]">{label}</p>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">{hint}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="max-w-2xl rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-[var(--shadow)]">
        <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-[var(--ink)]">
          AI provider mode
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
          Toggle between online cloud providers and local or remote Ollama. Online uses automatic
          fallback: Gemini Flash → Cerebras → Groq.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => setMode("online")}
            className={`rounded-xl border p-4 text-left transition ${
              prefs?.mode === "online"
                ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                : "border-[var(--line)] hover:border-[var(--accent)]"
            }`}
          >
            <p className="font-semibold text-[var(--ink)]">Online</p>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Gemini Flash → Cerebras → Groq
            </p>
            <p className="mt-2 text-xs text-[var(--ink-muted)]">
              Configured: {(prefs?.onlineProviders ?? []).join(", ") || "none (add API keys)"}
            </p>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => setMode("local")}
            className={`rounded-xl border p-4 text-left transition ${
              prefs?.mode === "local"
                ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                : "border-[var(--line)] hover:border-[var(--accent)]"
            }`}
          >
            <p className="font-semibold text-[var(--ink)]">Local / remote Ollama</p>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              {prefs?.ollamaModel || "—"}
            </p>
            <p className="mt-2 text-xs text-[var(--ink-muted)]">
              {prefs?.ollamaBaseUrl || "http://127.0.0.1:11434"}
            </p>
          </button>
        </div>

        <div className="mt-8 border-t border-[var(--line)] pt-6">
          <h3 className="font-semibold text-[var(--ink)]">Ollama server</h3>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            Point at a machine on your LAN or Tailscale (e.g.{" "}
            <code className="text-[var(--ink-soft)]">http://100.x.x.x:11434</code>). Fetch models
            from that host, pick one, then save. Settings override <code>.env</code> for your
            account.
          </p>

          <div className="mt-4 space-y-4">
            <TextField
              label="Ollama base URL"
              value={ollamaUrl}
              onChange={(e) => setOllamaUrl(e.target.value)}
              placeholder="http://100.126.67.28:11434"
              hint="No trailing path — port 11434 by default"
            />

            <div className="flex flex-wrap gap-2">
              <Button onClick={fetchModels} disabled={modelsLoading || saving}>
                {modelsLoading ? "Fetching…" : "Fetch models"}
              </Button>
              {modelsLatency != null ? (
                <span className="self-center text-xs text-[var(--ink-muted)]">
                  {modelsLatency}ms
                </span>
              ) : null}
            </div>

            {modelsError ? (
              <p className="text-sm text-[var(--danger)]">{modelsError}</p>
            ) : null}

            {modelOptions.length > 0 ? (
              <label className="block text-sm">
                <span className="mb-1.5 block font-medium text-[var(--ink)]">Model</span>
                <select
                  value={ollamaModel}
                  onChange={(e) => setOllamaModel(e.target.value)}
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-sm text-[var(--ink)]"
                >
                  {modelOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <TextField
                label="Model name"
                value={ollamaModel}
                onChange={(e) => setOllamaModel(e.target.value)}
                placeholder="glm-4.7-flash:latest"
                hint='Fetch models above, or type the exact name from "ollama list" on the server'
              />
            )}

            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={saveOllama} disabled={saving}>
                Save Ollama settings
              </Button>
              <Button onClick={resetOllamaToEnv} disabled={saving}>
                Use .env defaults
              </Button>
            </div>

            {prefs?.ollamaEnvDefaults ? (
              <p className="text-xs text-[var(--ink-muted)]">
                .env fallback: {prefs.ollamaEnvDefaults.baseUrl} ·{" "}
                {prefs.ollamaEnvDefaults.model}
              </p>
            ) : null}
          </div>
        </div>

        {message ? (
          <p className="mt-4 text-sm font-medium text-[var(--accent)]">{message}</p>
        ) : null}
        {error ? <p className="mt-4 text-sm text-[var(--danger)]">{error}</p> : null}

        <div className="mt-6 rounded-xl bg-[var(--panel-muted)] p-4 text-sm text-[var(--ink-soft)]">
          <p className="font-semibold text-[var(--ink)]">Setup tips</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Add keys in <code>.env</code>: GEMINI_API_KEY, CEREBRAS_API_KEY, GROQ_API_KEY</li>
            <li>
              Thinking models (e.g. GLM) work best with JSON tasks when thinking is disabled
              server-side — already handled in the app
            </li>
            <li>You can override mode per AI request in the builder</li>
          </ul>
          <Button className="mt-3" onClick={load} disabled={saving}>
            Refresh status
          </Button>
        </div>
      </section>
    </AppShell>
  );
}