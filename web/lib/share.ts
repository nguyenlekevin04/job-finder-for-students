import { useSyncExternalStore } from "react";
import { isNew } from "./format";
import { boardPath, boardWhere, filtersToParams, type Filters } from "./filters";
import { FIELD_LABELS, TYPE_LABELS, type Job } from "./types";

const noSubscribe = () => () => {};
// Native share sheet only on touch devices; desktop share dialogs are clumsy, copying is better there.
const canNativeShare = () => typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches;
export const useNativeShare = () => useSyncExternalStore(noSubscribe, canNativeShare, () => false);

/** A posting written in German: not marked English-friendly, and not one that says no German is needed. */
export function isGermanPosting(job: Job): boolean {
  return !job.englishFriendly && job.germanLevel !== "none";
}

/** The original posting through Google Translate (German → English). No API, nothing sent until clicked. */
export function translateUrl(url: string): string {
  return `https://translate.google.com/translate?sl=de&tl=en&u=${encodeURIComponent(url)}`;
}

export const DIGEST_MAX = 10;

/** Text from job data on one line, so a name can't add lines (fake links) to the shared text. */
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** The jobs worth posting in a group: new this week, newest first, at most DIGEST_MAX. */
export function digestJobs(jobs: Job[]): Job[] {
  return jobs
    .filter((j) => isNew(j.firstSeen))
    .sort((a, b) => b.firstSeen.localeCompare(a.firstSeen))
    .slice(0, DIGEST_MAX);
}

/**
 * This week's new jobs for the current board and filters, as plain text for WhatsApp, Discord or Telegram.
 * Links point to our board (one job each, plus the filtered board), with no tracking parameters.
 * The search text isn't included: it may be personal.
 */
export function digestText(jobs: Job[], filters: Filters, origin: string): string {
  const picked = digestJobs(jobs);
  const where = boardWhere(filters.city);
  const what = [...filters.types.map((t) => TYPE_LABELS[t]), ...filters.fields.map((f) => FIELD_LABELS[f])].join(", ");
  const params = filtersToParams({ ...filters, q: "", job: null, fresh: true, since: null }, filters.city);
  const boardUrl = `${origin}${boardPath(filters.city)}?${params}`;
  const lines = [
    `New student tech jobs ${where} this week${what ? ` (${what})` : ""}:`,
    "",
    ...picked.flatMap((j) => [`• ${oneLine(j.title)} – ${oneLine(j.company)}`, `  ${origin}/?job=${encodeURIComponent(j.id)}`]),
    "",
    `All new jobs: ${boardUrl}`,
  ];
  return lines.join("\n");
}
