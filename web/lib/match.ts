// "Best match": ranks jobs by what the student said they can do. Runs in the browser; the skills never leave it.
import { getPref, setPref } from "./prefs";
import type { Field, Job } from "./types";

export const SKILLS_KEY = "dsj:skills:v1";
/** At most this many jobs are called "Best matches"; the rest follow under "More jobs". */
export const BEST = 10;

export function rememberSkills(skills: string[]): void {
  setPref(SKILLS_KEY, JSON.stringify(skills));
}

export function storedSkills(): string[] {
  try {
    const v: unknown = JSON.parse(getPref(SKILLS_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string").slice(0, 50) : [];
  } catch {
    return [];
  }
}

/** The student's skills this posting names. */
export function matched(job: Job, skills: string[]): string[] {
  return (job.skills ?? []).filter((s) => skills.includes(s));
}

/**
 * Higher fits better. A named skill always beats none (4 > 2 + 1); then how much the job is about the
 * chosen fields (a "Data" job beats one tagged Data, Software and Business IT), then how new it is.
 */
export function score(job: Job, skills: string[], fields: Field[], date: string, now = Date.now()): number {
  const hits = matched(job, skills).length;
  const focus = fields.length && job.fields.length ? job.fields.filter((f) => fields.includes(f)).length / job.fields.length : 0;
  const days = (now - Date.parse(date)) / 86_400_000;
  return (hits ? 3 + Math.min(hits, 4) : 0) + 2 * focus + Math.max(0, 1 - Math.max(0, days) / 60);
}

/** The skills these jobs ask for most, to offer in the setup. */
export function topSkills(jobs: Job[], max = 18): string[] {
  const n = new Map<string, number>();
  for (const j of jobs) for (const s of j.skills ?? []) n.set(s, (n.get(s) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, max).map(([s]) => s);
}
