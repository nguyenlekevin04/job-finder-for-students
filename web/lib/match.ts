// "Best match": ranks jobs by what the student said they can do. Runs in the browser; the skills leave it only for the student's own account (lib/account.ts).
import { getPref, setPref } from "./prefs";
import { inCity, isExpired, jobCities, jobDate } from "./filters";
import type { Field, Job } from "./types";

export const SKILLS_KEY = "dsj:skills:v1";
/** At most this many jobs are called "Best matches"; the rest follow under "More jobs". */
export const BEST = 10;

export function rememberSkills(skills: string[]): void {
  setPref(SKILLS_KEY, JSON.stringify(skills));
  window.dispatchEvent?.(new Event("dsj:profile")); // lib/account.ts keeps it the same on every device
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

/**
 * Open jobs that fit the student: their own skills and fields, plus what the jobs they saved have in common.
 * Only in places they saved jobs in (remote always), once they saved any.
 */
export function recommend(jobs: Job[], saved: Job[], skills: string[], fields: Field[], skip: (id: string) => boolean, max = 5): Job[] {
  const wanted = [...new Set([...skills, ...topSkills(saved, 5)])];
  const areas = [...new Set([...fields, ...saved.flatMap((j) => j.fields)])];
  if (!wanted.length && !areas.length) return [];
  const places = new Set(saved.filter((j) => j.fields.length && !j.remote).flatMap(jobCities)); // own jobs name no place
  return jobs
    .filter((j) => !skip(j.id) && !isExpired(j) && (!places.size || j.remote || [...places].some((c) => inCity(j, c))))
    .filter((j) => (wanted.length ? matched(j, wanted).length : j.fields.some((f) => areas.includes(f))))
    .map((j) => ({ j, s: score(j, wanted, areas, jobDate(j)) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, max)
    .map(({ j }) => j);
}

/** Up to three of these jobs like this one, from other employers: the same type, its skills or fields, its boards. */
export const similar = (job: Job, jobs: Job[]): Job[] =>
  recommend(jobs.filter((j) => j.company !== job.company && j.types.some((t) => job.types.includes(t))), [job], job.skills ?? [], [], () => false, 3);

/** Skills to learn next: what the open jobs that already want one of the student's skills also ask for most. */
export function nextSkills(jobs: Job[], skills: string[], fields: Field[]): { skills: { name: string; count: number }[]; of: number } {
  const pool = jobs.filter((j) => !isExpired(j) && matched(j, skills).length && (!fields.length || j.fields.some((f) => fields.includes(f))));
  const names = topSkills(pool, Infinity).filter((s) => !skills.includes(s)).slice(0, 3);
  const all = names.map((name) => ({ name, count: pool.filter((j) => j.skills!.includes(name)).length }));
  return { skills: all.filter((s) => s.count >= 3), of: pool.length }; // below 3 it says nothing
}
