import type { ParsedUpworkJob } from "@/types/upwork-lead";
import { extractJson } from "@/lib/ai/prompts";

export const UPWORK_PARSE_SYSTEM = `You extract structured data from OCR text of Upwork job posting screenshots.
Images are ordered oldest→newest by capture time (filename or file date). SCREENSHOT 1 (primary) has the job title, description start, client sidebar, and **Required Connects** (top-right, e.g. "Required Connects to submit a proposal: 23" — use that number, NOT "Available Connects"). Later screenshots add description continuation, Skills tags, Activity (proposals/interviewing), and client history — merge into one job; do not treat a skills-only screenshot as the title.
OCR may have typos or broken layout — infer carefully. Always set connectsRequired when any "N Connects" pattern appears on screenshot 1 (integer N only).
Merge all visible facts into one JSON object. Use null for unknown numbers.
Return ONLY valid JSON matching this schema (no markdown):
{
  "title": string,
  "postedAtText": string,
  "jobUrl": string (full https URL from OCR, or "N/A"),
  "description": string,
  "techStack": string[],
  "connectsRequired": number | null,
  "hourlyRateText": string,
  "durationText": string,
  "experienceLevel": string,
  "projectType": string,
  "client": {
    "displayName": string,
    "location": string,
    "rating": number | null,
    "reviewCount": number | null,
    "paymentVerified": boolean,
    "phoneVerified": boolean,
    "jobsPosted": number | null,
    "hireRatePercent": number | null,
    "totalSpentUsd": number | null,
    "hires": number | null,
    "activeHires": number | null,
    "avgHourlyPaid": number | null,
    "memberSince": string,
    "industry": string,
    "companySize": string,
    "recentHistoryNote": string
  },
  "activity": {
    "proposalsRange": string,
    "lastViewedByClient": string,
    "interviewing": number | null,
    "invitesSent": number | null,
    "unansweredInvites": number | null
  }
}
For client.displayName prefer company/industry label; if missing use "Client in {location}".
techStack = skill tags plus obvious stack from description.`;

export const UPWORK_PARSE_FROM_PASTE_SYSTEM = `You extract structured data from text copied from an Upwork job posting (browser copy/paste, not OCR).
Chunks are ordered. PASTE 1 is usually the job title, summary, client sidebar, and Required Connects. Later pastes may add description, Skills and Expertise, Activity on this job, To apply, and client history.
Use section labels when present: "About the client", "Skills and Expertise", "Activity on this job", "Required Connects to submit a proposal".
Always set connectsRequired from **Required** connects (e.g. 23), never from "Available Connects: 0".
techStack = only skill tags from Skills sections or explicit skill lists — not random words from the description.
Merge all chunks into one JSON object. Use null for unknown numbers.
Return ONLY valid JSON matching this schema (no markdown):
{
  "title": string,
  "postedAtText": string,
  "jobUrl": string (full https URL from paste, or "N/A"),
  "description": string,
  "techStack": string[],
  "connectsRequired": number | null,
  "hourlyRateText": string,
  "durationText": string,
  "experienceLevel": string,
  "projectType": string,
  "client": {
    "displayName": string,
    "location": string,
    "rating": number | null,
    "reviewCount": number | null,
    "paymentVerified": boolean,
    "phoneVerified": boolean,
    "jobsPosted": number | null,
    "hireRatePercent": number | null,
    "totalSpentUsd": number | null,
    "hires": number | null,
    "activeHires": number | null,
    "avgHourlyPaid": number | null,
    "memberSince": string,
    "industry": string,
    "companySize": string,
    "recentHistoryNote": string
  },
  "activity": {
    "proposalsRange": string,
    "lastViewedByClient": string,
    "interviewing": number | null,
    "invitesSent": number | null,
    "unansweredInvites": number | null
  }
}
For client.displayName prefer company/industry label; if missing use "Client in {location}".`;

export function joinUpworkPasteChunks(chunks: string[]): string {
  return chunks
    .map((c) => c.trim())
    .filter(Boolean)
    .map((text, i) => `--- PASTE ${i + 1} ---\n${text}`)
    .join("\n\n");
}

export function buildUpworkParseFromOcrMessages(ocrText: string) {
  const user = `OCR TEXT FROM UPWORK SCREENSHOT(S):
${ocrText}

Return the merged JSON only.`;

  return [
    { role: "system" as const, content: UPWORK_PARSE_SYSTEM },
    { role: "user" as const, content: user },
  ];
}

export function buildUpworkParseFromPasteMessages(pasteText: string) {
  const user = `COPIED UPWORK JOB TEXT (one or more paste blocks):
${pasteText}

Return the merged JSON only.`;

  return [
    { role: "system" as const, content: UPWORK_PARSE_FROM_PASTE_SYSTEM },
    { role: "user" as const, content: user },
  ];
}

export function buildUpworkAnalyzeMessages(lead: {
  title: string;
  description: string;
  techStack: string[];
  connectsRequired: number | null;
  hourlyRateText: string;
  durationText: string;
  experienceLevel: string;
  projectType: string;
  postedAtText: string;
  clientInfo: Record<string, unknown>;
  activity: Record<string, unknown>;
}) {
  const system = `You help a freelancer decide whether to spend Upwork Connects on a job proposal.
Be conservative and skeptical. When data is missing, assume weaker signals — never give high scores to fill gaps.
Use ONLY fields present in the user message. Do not invent client facts, spend, or activity.
Return ONLY JSON:
{
  "engagementScore": number,
  "genuinenessScore": number,
  "recommendApply": boolean,
  "summary": string,
  "engagementFactors": string[],
  "riskFlags": string[],
  "creditWorthIt": "yes" | "maybe" | "no"
}

Scoring anchors (use the full 0–100 range; most jobs should land 35–70):
- engagementScore: Will this client realistically read and respond? Weight: last viewed by client (recent = better), interviewing count, invites, proposal competition (50+ = bad), hire rate, review count, total spend, active hires.
- genuinenessScore: Real job vs scam/vague bait. Weight: payment verified, phone verified, spend history, coherent detailed description, realistic rate/duration, client history (jobs posted vs reviews).

Hard rules:
- If payment verified is false or missing → genuineness rarely above 65.
- If client/activity blocks are empty or mostly null → both scores should stay below 55 and list risks.
- If description is short/vague or rate seems unrealistic → lower genuineness and add riskFlags.
- recommendApply true only when both scores ≥ 58 AND no serious riskFlags.
- creditWorthIt "no" when connects are high vs weak client signals or heavy competition.

engagementFactors and riskFlags: short concrete bullets tied to actual provided fields (cite numbers when present).`;

  const user = `JOB:
Title: ${lead.title}
Posted: ${lead.postedAtText || "unknown"}
Connects required: ${lead.connectsRequired ?? "unknown"}
Rate: ${lead.hourlyRateText || "unknown"}
Duration: ${lead.durationText || "unknown"}
Experience: ${lead.experienceLevel || "unknown"}
Type: ${lead.projectType || "unknown"}
Skills: ${lead.techStack.join(", ") || "none"}

DESCRIPTION:
${lead.description}

CLIENT JSON:
${JSON.stringify(lead.clientInfo, null, 2)}

ACTIVITY JSON:
${JSON.stringify(lead.activity, null, 2)}`;

  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: user },
  ];
}

export function parseUpworkExtractJson(text: string): ParsedUpworkJob {
  return extractJson<ParsedUpworkJob>(text);
}