"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui";
import { ocrImageFiles } from "@/lib/upwork-ocr-client";
import {
  formatJobPostedAt,
  isUsableJobUrl,
} from "@/lib/upwork-posted-at";
import type { ParsedUpworkJob } from "@/types/upwork-lead";
import {
  evaluateUpworkImportReadiness,
  upworkImportFailureSummary,
  type UpworkImportCheck,
} from "@/lib/upwork-import-requirements";

type LeadRow = {
  id: string;
  title: string;
  clientName: string;
  jobUrl: string;
  connectsRequired: number | null;
  postedAtText: string;
  postedAt: string | null;
  engagementScore: number | null;
  genuinenessScore: number | null;
  atsScore: number | null;
  status: string;
};

function scoreBadge(score: number | null) {
  if (score == null) return "—";
  if (score >= 70) return `${score} · high`;
  if (score >= 45) return `${score} · mid`;
  return `${score} · low`;
}

function ImportReadinessChecklist({ checks }: { checks: UpworkImportCheck[] }) {
  const failed = checks.some((c) => !c.ok);
  return (
    <div
      className={`rounded-lg border px-3 py-3 text-sm ${
        failed
          ? "border-[var(--danger)]/40 bg-[var(--danger)]/5"
          : "border-[var(--accent)]/40 bg-[var(--accent-soft)]"
      }`}
      role="status"
    >
      <p className="font-semibold text-[var(--ink)]">
        {failed ? "Cannot save yet — required checklist" : "Ready to save"}
      </p>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        {failed
          ? "Fix the items below and re-import screenshots. Saving is blocked to avoid incomplete leads."
          : "All required fields were detected from your screenshots."}
      </p>
      <ul className="mt-3 space-y-2">
        {checks.map((check) => (
          <li key={check.id} className="flex gap-2 text-xs">
            <span
              className={`mt-0.5 shrink-0 font-bold ${check.ok ? "text-[var(--accent)]" : "text-[var(--danger)]"}`}
              aria-hidden
            >
              {check.ok ? "✓" : "✗"}
            </span>
            <div>
              <p className={`font-medium ${check.ok ? "text-[var(--ink)]" : "text-[var(--ink)]"}`}>
                {check.label}
              </p>
              {!check.ok ? (
                <p className="mt-0.5 text-[var(--ink-muted)]">{check.hint}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function UpworkLeadsPage() {
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [parsed, setParsed] = useState<ParsedUpworkJob | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsePhase, setParsePhase] = useState<"ocr" | "ai" | null>(null);
  const [atsRunningId, setAtsRunningId] = useState<string | null>(null);
  const [ocrCapturedAt, setOcrCapturedAt] = useState<string | null>(null);
  const [duplicateExisting, setDuplicateExisting] = useState<{
    id: string;
    title: string;
    clientName: string;
    postedAtText: string;
  } | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [importReadiness, setImportReadiness] = useState<{
    ready: boolean;
    checks: UpworkImportCheck[];
  } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    fetch("/api/upwork/leads")
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load");
        return res.json();
      })
      .then((data) => {
        setLeads(data.leads);
        setSelectedIds((prev) => {
          const valid = new Set(data.leads.map((l: LeadRow) => l.id));
          return new Set([...prev].filter((id) => valid.has(id)));
        });
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const allSelected = leads.length > 0 && selectedIds.size === leads.length;
  const someSelected = selectedIds.size > 0;

  const toggleAll = () => {
    setSelectedIds(allSelected ? new Set() : new Set(leads.map((l) => l.id)));
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const bulkDelete = async () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    const ok = window.confirm(
      `Delete ${ids.length} lead${ids.length === 1 ? "" : "s"}? This cannot be undone.`,
    );
    if (!ok) return;
    setBulkDeleting(true);
    setError(null);
    try {
      const res = await fetch("/api/upwork/leads/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed");
      setSelectedIds(new Set());
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBulkDeleting(false);
    }
  };

  useEffect(() => {
    load();
  }, [load]);

  const onParseFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setParsing(true);
    setParseError(null);
    setParsed(null);
    setDuplicateExisting(null);
    setOcrCapturedAt(null);
    setImportReadiness(null);
    try {
      const picked = Array.from(files).slice(0, 3); // re-sorted inside ocrImageFiles
      setParsePhase("ocr");
      const ocrText = await ocrImageFiles(picked);
      const capturedAt = new Date().toISOString();
      setOcrCapturedAt(capturedAt);
      if (ocrText.trim().length < 80) {
        throw new Error(
          "OCR could not read enough text. Use full-page screenshots at normal zoom.",
        );
      }
      setParsePhase("ai");
      const res = await fetch("/api/upwork/parse-from-ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ocrText, capturedAt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Parse failed");
      setParsed(data.parsed);
      setImportReadiness(
        data.importReadiness ??
          evaluateUpworkImportReadiness(data.parsed),
      );
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Parse failed");
    } finally {
      setParsing(false);
      setParsePhase(null);
    }
  };

  const runAtsForLead = async (leadId: string) => {
    setAtsRunningId(leadId);
    setError(null);
    try {
      const res = await fetch(`/api/upwork/leads/${leadId}/ats`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "ATS failed");
      setLeads((prev) =>
        prev.map((row) =>
          row.id === leadId
            ? { ...row, atsScore: data.lead?.atsScore ?? data.analysis?.score ?? null }
            : row,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "ATS failed");
    } finally {
      setAtsRunningId(null);
    }
  };

  const saveParsed = async (allowDuplicate = false) => {
    if (!parsed) return;
    const readiness =
      importReadiness ?? evaluateUpworkImportReadiness(parsed);
    if (!readiness.ready) {
      setImportReadiness(readiness);
      setParseError(upworkImportFailureSummary(readiness.checks));
      return;
    }
    setSaving(true);
    if (!allowDuplicate) setError(null);
    try {
      const res = await fetch("/api/upwork/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parsed,
          capturedAt: ocrCapturedAt ?? undefined,
          allowDuplicate,
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.duplicate) {
        setDuplicateExisting(data.existingLead);
        setParseError(data.error);
        return;
      }
      if (res.status === 422 && data.importReadiness) {
        setImportReadiness(data.importReadiness);
        setParseError(data.error || upworkImportFailureSummary(data.importReadiness.checks));
        return;
      }
      if (!res.ok) throw new Error(data.error || "Save failed");
      setParsed(null);
      setDuplicateExisting(null);
      setParseError(null);
      setImportReadiness(null);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            Pipeline
          </p>
          <h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold text-[var(--ink)]">
            Project leads
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--ink-muted)]">
            Upload job screenshots (1–3 images). OCR runs in your browser; structuring uses
            Settings → AI mode (Ollama when local).
          </p>
        </div>
      </div>

      <section className="mb-8 max-w-3xl rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-[var(--shadow)]">
        <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-[var(--ink)]">
          Import from screenshots
        </h2>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          Tip: one screenshot with title + connects (top-right) + client sidebar; more images
          are ordered by filename timestamp or file date. Second shot is often Skills + Activity on
          job.
        </p>
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={parsing}
          className="mt-4 block w-full text-sm text-[var(--ink-muted)] file:mr-4 file:rounded-lg file:border-0 file:bg-[var(--accent-soft)] file:px-4 file:py-2 file:text-sm file:font-semibold file:text-[var(--accent)]"
          onChange={(e) => {
            onParseFiles(e.target.files);
            e.target.value = "";
          }}
        />
        {parsing ? (
          <p className="mt-3 text-sm text-[var(--accent)]">
            {parsePhase === "ocr"
              ? "Running OCR in browser (first time may download language data)…"
              : "Structuring fields with AI…"}
          </p>
        ) : null}
        {parseError ? (
          <p className="mt-3 text-sm text-[var(--danger)]">{parseError}</p>
        ) : null}

        {parsed ? (
          <div className="mt-5 space-y-3 rounded-xl border border-[var(--line)] bg-[var(--panel-muted)] p-4">
            <p className="text-sm font-semibold text-[var(--ink)]">{parsed.title}</p>
            <p className="text-xs text-[var(--ink-muted)]">
              Posted:{" "}
              {formatJobPostedAt(parsed.postedAtIso, parsed.postedAtText ?? "")}
              {parsed.postedAtText ? ` (${parsed.postedAtText})` : ""} · Job URL:{" "}
              {parsed.jobUrl ?? "N/A"} · Connects: {parsed.connectsRequired ?? "?"} · Client:{" "}
              {parsed.client?.location || parsed.client?.industry || "—"}
            </p>
            <p className="line-clamp-4 text-sm text-[var(--ink-soft)]">{parsed.description}</p>
            {parsed.techStack?.length ? (
              <p className="text-xs text-[var(--ink-muted)]">
                Skills: {parsed.techStack.join(", ")}
              </p>
            ) : null}
            {duplicateExisting ? (
              <div
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-[var(--ink)]"
                role="alert"
              >
                <p className="font-semibold">Duplicate job</p>
                <p className="mt-1 text-[var(--ink-muted)]">
                  A lead already exists for this title, client, and posted time.{" "}
                  <Link
                    href={`/upwork/${duplicateExisting.id}`}
                    className="font-semibold text-[var(--accent)] hover:underline"
                  >
                    View existing
                  </Link>
                </p>
              </div>
            ) : null}
            {importReadiness ? (
              <ImportReadinessChecklist checks={importReadiness.checks} />
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => saveParsed(false)}
                disabled={saving || !importReadiness?.ready}
              >
                {saving ? "Saving…" : "Save to list"}
              </Button>
              {duplicateExisting ? (
                <Button
                  variant="secondary"
                  onClick={() => saveParsed(true)}
                  disabled={saving || !importReadiness?.ready}
                >
                  Save anyway
                </Button>
              ) : null}
              <Button
                variant="secondary"
                onClick={() => {
                  setParsed(null);
                  setDuplicateExisting(null);
                  setParseError(null);
                  setImportReadiness(null);
                }}
              >
                Discard
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      {error ? <p className="mb-4 text-sm text-[var(--danger)]">{error}</p> : null}

      <section className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] shadow-[var(--shadow)]">
        {someSelected ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--panel-muted)] px-4 py-3">
            <p className="text-sm text-[var(--ink-muted)]">
              <span className="font-semibold text-[var(--ink)]">{selectedIds.size}</span> selected
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setSelectedIds(new Set())}>
                Clear selection
              </Button>
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={bulkDelete}
                className="rounded-xl bg-[var(--danger)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {bulkDeleting ? "Deleting…" : `Delete selected`}
              </button>
            </div>
          </div>
        ) : null}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[var(--panel-muted)] text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                <th className="w-10 px-3 py-3">
                  <input
                    type="checkbox"
                    aria-label="Select all leads"
                    checked={allSelected}
                    disabled={loading || leads.length === 0}
                    onChange={toggleAll}
                    ref={(el) => {
                      if (el) el.indeterminate = someSelected && !allSelected;
                    }}
                    className="h-4 w-4 rounded border-[var(--line)] accent-[var(--accent)]"
                  />
                </th>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Connects</th>
                <th className="px-4 py-3">Job URL</th>
                <th className="px-4 py-3">Posted</th>
                <th className="px-4 py-3">Engagement</th>
                <th className="px-4 py-3">Genuine</th>
                <th className="px-4 py-3">ATS</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-[var(--ink-muted)]">
                    Loading…
                  </td>
                </tr>
              ) : leads.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-[var(--ink-muted)]">
                    No leads yet. Import screenshots above.
                  </td>
                </tr>
              ) : (
                leads.map((lead) => (
                  <tr
                    key={lead.id}
                    className={`border-b border-[var(--line)] transition hover:bg-[var(--panel-muted)] ${
                      selectedIds.has(lead.id) ? "bg-[var(--accent-soft)]/40" : ""
                    }`}
                  >
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${lead.title}`}
                        checked={selectedIds.has(lead.id)}
                        onChange={() => toggleOne(lead.id)}
                        className="h-4 w-4 rounded border-[var(--line)] accent-[var(--accent)]"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/upwork/${lead.id}`}
                        className="font-semibold text-[var(--accent)] hover:underline"
                      >
                        {lead.title}
                      </Link>
                      <span className="ml-2 text-xs text-[var(--ink-muted)]">{lead.status}</span>
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-soft)]">{lead.clientName}</td>
                    <td className="px-4 py-3">{lead.connectsRequired ?? "—"}</td>
                    <td className="max-w-[8rem] truncate px-4 py-3 text-[var(--ink-muted)]">
                      {isUsableJobUrl(lead.jobUrl) ? (
                        <a
                          href={lead.jobUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[var(--accent)] hover:underline"
                        >
                          Open
                        </a>
                      ) : (
                        "N/A"
                      )}
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-muted)]">
                      {formatJobPostedAt(lead.postedAt, lead.postedAtText)}
                    </td>
                    <td className="px-4 py-3">{scoreBadge(lead.engagementScore)}</td>
                    <td className="px-4 py-3">{scoreBadge(lead.genuinenessScore)}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {lead.atsScore != null ? `${lead.atsScore}` : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={atsRunningId === lead.id}
                        onClick={(e) => {
                          e.preventDefault();
                          runAtsForLead(lead.id);
                        }}
                        className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                      >
                        {atsRunningId === lead.id ? "…" : "ATS"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}