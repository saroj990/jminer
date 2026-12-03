import type { ParsedUpworkJob } from "@/types/upwork-lead";
import { isUsableJobUrl } from "@/lib/upwork-posted-at";

export type UpworkImportCheckId =
  | "title"
  | "description"
  | "connects"
  | "client"
  | "posted";

export type UpworkImportCheck = {
  id: UpworkImportCheckId;
  label: string;
  hint: string;
  ok: boolean;
};

const MIN_TITLE_CHARS = 8;
const MIN_DESCRIPTION_CHARS = 120;
const PLACEHOLDER_TITLES = new Set([
  "untitled upwork job",
  "untitled job",
  "untitled",
  "n/a",
]);

function isPlaceholderTitle(title: string): boolean {
  const t = title.trim().toLowerCase();
  if (!t) return true;
  if (PLACEHOLDER_TITLES.has(t)) return true;
  if (t.startsWith("untitled")) return true;
  return false;
}

function hasClientSignal(parsed: ParsedUpworkJob): boolean {
  const c = parsed.client;
  if (!c) return false;
  const loc = c.location?.trim() ?? "";
  const ind = c.industry?.trim() ?? "";
  const name = c.displayName?.trim() ?? "";
  if (loc.length >= 2) return true;
  if (ind.length >= 2) return true;
  if (name.length >= 3 && !/^client in\b/i.test(name)) return true;
  return false;
}

/** Mandatory fields before a screenshot import can be saved to the pipeline. */
export function evaluateUpworkImportReadiness(parsed: ParsedUpworkJob): {
  ready: boolean;
  checks: UpworkImportCheck[];
} {
  const title = parsed.title?.trim() ?? "";
  const description = parsed.description?.trim() ?? "";
  const connects = parsed.connectsRequired;
  const posted = parsed.postedAtText?.trim() ?? "";

  const checks: UpworkImportCheck[] = [
    {
      id: "title",
      label: "Job title",
      hint: "Use a full screenshot that includes the job headline (not “Untitled” or a fragment).",
      ok: title.length >= MIN_TITLE_CHARS && !isPlaceholderTitle(title),
    },
    {
      id: "description",
      label: `Job description (≥${MIN_DESCRIPTION_CHARS} characters)`,
      hint: "Capture the main posting body on screenshot 1, or add a second full-page shot.",
      ok: description.length >= MIN_DESCRIPTION_CHARS,
    },
    {
      id: "connects",
      label: "Required Connects",
      hint: "Connects appear top-right on screenshot 1 (e.g. “13 Connects required”). Re-import with a wider crop if missing.",
      ok: typeof connects === "number" && Number.isFinite(connects) && connects >= 1,
    },
    {
      id: "client",
      label: "Client sidebar",
      hint: "Screenshot 1 should include the client panel (location, industry, or company name).",
      ok: hasClientSignal(parsed),
    },
    {
      id: "posted",
      label: "Posted time",
      hint: "Include “Posted X ago” from the job header so duplicates and sorting work.",
      ok: posted.length >= 3,
    },
  ];

  return {
    ready: checks.every((c) => c.ok),
    checks,
  };
}

export function upworkImportFailureSummary(checks: UpworkImportCheck[]): string {
  const failed = checks.filter((c) => !c.ok);
  if (!failed.length) return "";
  return `Missing required data: ${failed.map((c) => c.label).join(", ")}.`;
}

/** Soft hint only — not required to save. */
export function hasUsableJobUrlHint(parsed: ParsedUpworkJob): boolean {
  return isUsableJobUrl(parsed.jobUrl ?? "");
}