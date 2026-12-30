import { isNew, localDay } from "./format";
import { score } from "./match";
import { search, titleMatches, type SearchIndex } from "./search";
export { makeIndex } from "./search";
import { ALL_FIELDS, ALL_TYPES, BOARD_LABELS, BOARDS, type Board, type Field, type Job, type JobType, type Place } from "./types";

/** "match" = what fits the student's skills and fields first; without any it is the newest order. */
export type Sort = "match" | "newest" | "company";

export interface Filters {
  city: Board; // a city's board (only jobs there), "global" (global companies), "remote" (only remote jobs) or "all"
  q: string;
  types: JobType[];
  fields: Field[];
  english: boolean;
  german: boolean; // only jobs that state German B1–B2 or no German at all
  fresh: boolean; // only jobs first seen in the last 7 days
  hours: boolean; // only jobs that state at most HOURS_LIMIT h/week
  since: string | null; // "YYYY-MM-DD": only jobs first seen after this day ("new since your last visit")
  sort: Sort;
  company: string | null; // only this employer's jobs (exact name, from "All jobs at …")
  country: string | null; // only jobs with a place in this country, as the global board names it
  job: string | null; // the expanded job; not a filter, but shared through the URL
}

const SORTS: Sort[] = ["match", "newest", "company"];

export const DEFAULT_FILTERS: Filters = {
  city: "dresden",
  q: "",
  types: [],
  fields: [],
  english: false,
  german: false,
  fresh: false,
  hours: false,
  since: null,
  sort: "match",
  company: null,
  country: null,
  job: null,
};

/** The "Up to 20 h/week" filter: the most a student may work during the semester. */
export const HOURS_LIMIT = 20;

/** Known to be at most HOURS_LIMIT h/week. Only hoursMin, or a range above it, doesn't count. */
export function withinHours(job: Job): boolean {
  return typeof job.hoursMax === "number" && job.hoursMax <= HOURS_LIMIT;
}

const list = (v: string | null) => (v ? v.split(",").filter(Boolean) : []);
/** A real calendar date "YYYY-MM-DD" not after today, else null (so "2026-02-30" can't reach date formatting). */
function day(v: string | null): string | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v) && v <= localDay(new Date()) ? v : null;
}

// URL <-> filters, so a filtered view can be bookmarked or shared.
/** The page of a board: "/" for Dresden, "/berlin/" etc. for the others. */
export function boardPath(board: Board): string {
  return board === "dresden" ? "/" : `/${board}/`;
}

/** "in Berlin", "at global companies", "remote" or "in all locations", for titles and shared text. */
export function boardWhere(board: Board): string {
  return board === "remote" ? "remote" : board === "global" ? "at global companies" : `in ${board === "all" ? "all locations" : BOARD_LABELS[board]}`;
}

/** "Student tech jobs in Berlin": a board page's title. */
export function boardTitle(board: Board): string {
  return board === "remote" ? "Remote student tech jobs" : board === "all" ? "All student tech jobs" : `Student tech jobs ${boardWhere(board)}`;
}

// `home` is the board the page itself shows (/berlin/ = berlin); a ?city= in the URL wins over it.
export function filtersFromParams(p: URLSearchParams, home: Board = "dresden"): Filters {
  const city = p.get("city");
  return {
    city: BOARDS.includes(city as Board) ? (city as Board) : home,
    q: p.get("q") ?? "",
    types: list(p.get("type")).filter((t): t is JobType => ALL_TYPES.includes(t as JobType)),
    fields: list(p.get("field")).filter((f): f is Field => ALL_FIELDS.includes(f as Field)),
    english: p.get("en") === "1",
    german: p.get("de") === "b2",
    fresh: p.get("new") === "1",
    hours: p.get("hours") === String(HOURS_LIMIT),
    since: day(p.get("since")),
    sort: SORTS.find((s) => s === p.get("sort")) ?? "match",
    company: p.get("company")?.trim().slice(0, 200) || null,
    country: p.get("country")?.trim().slice(0, 60) || null,
    job: p.get("job") || null,
  };
}

/** Filters as a query string. `home` = the board the page shows, so its city isn't repeated. */
export function filtersToParams(f: Filters, home: Board = "dresden"): URLSearchParams {
  const p = new URLSearchParams();
  if (f.city !== home) p.set("city", f.city);
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.types.length) p.set("type", f.types.join(","));
  if (f.fields.length) p.set("field", f.fields.join(","));
  if (f.english) p.set("en", "1");
  if (f.german) p.set("de", "b2");
  if (f.fresh) p.set("new", "1");
  if (f.hours) p.set("hours", String(HOURS_LIMIT));
  if (f.since) p.set("since", f.since);
  if (f.sort !== "match") p.set("sort", f.sort);
  if (f.company) p.set("company", f.company);
  if (f.country) p.set("country", f.country);
  if (f.job) p.set("job", f.job);
  return p;
}

export function activeFilterCount(f: Filters): number {
  return (
    f.types.length +
    f.fields.length +
    (f.english ? 1 : 0) +
    (f.german ? 1 : 0) +
    (f.fresh ? 1 : 0) +
    (f.hours ? 1 : 0) +
    (f.since ? 1 : 0) +
    (f.company ? 1 : 0) +
    (f.country ? 1 : 0)
  );
}

export function jobDate(job: Job): string {
  return job.postedAt ?? job.firstSeen;
}

/** The boards of a non-remote job: every city it names, and "global" (data saved before `cities` has only `city`). */
export function jobCities(job: Job): Place[] {
  return job.cities?.length ? job.cities : [(job.city || "dresden") as Place];
}

const cityNames = Object.values(BOARD_LABELS); // our own cities' feeds say "Dresden", without the country

/** The countries a job names: "Zurich, Switzerland · Singapore · +2 more" → Switzerland, Singapore. City boards are in Germany. */
export function jobCountries(job: Job): string[] {
  const places = jobCities(job);
  const named = places.includes("global") ? job.location.split(" · ").filter((p) => !p.startsWith("+") && !cityNames.includes(p)).map((p) => p.split(", ").pop()!) : [];
  const german = !job.remote && places.some((p) => p !== "global");
  return [...new Set(german ? ["Germany", ...named] : named)];
}

/** On this board: a job open in this city or at a global company (also when it names others), on "remote" only remote jobs, on "all" every job. */
export function inCity(job: Job, board: Board): boolean {
  return board === "all" || (board === "remote" ? job.remote : !job.remote && jobCities(job).includes(board));
}

/** The posting says German B1–B2 is enough, or that no German is needed. */
export function b2IsEnough(job: Job): boolean {
  return job.germanLevel === "none" || job.germanLevel === "basic";
}

/** Past its deadline: no longer worth applying, even before the daily update removes it. */
export function isExpired(job: Job, today = localDay(new Date())): boolean {
  return !!job.deadline && job.deadline < today;
}

export function applyFilters(jobs: Job[], f: Filters, index: SearchIndex | null, skills: string[] = []): Job[] {
  let result = jobs;
  const q = f.q.trim();
  if (q && index) {
    const hits = search(jobs, q, index);
    result = result.filter((j) => hits.has(j.id));
  }
  result = result.filter(
    (j) =>
      (!f.types.length || j.types.some((t) => f.types.includes(t))) &&
      (!f.fields.length || j.fields.some((x) => f.fields.includes(x))) &&
      (!f.english || j.englishFriendly) &&
      (!f.german || b2IsEnough(j)) &&
      inCity(j, f.city) &&
      (!f.fresh || isNew(j.firstSeen)) &&
      (!f.hours || withinHours(j)) &&
      (!f.since || j.firstSeen > f.since) &&
      (!f.company || j.company === f.company) &&
      (!f.country || jobCountries(j).includes(f.country))
  );
  // With a search, jobs whose title or company matches come first; the chosen sort applies within.
  const top = q && index ? titleMatches(result, q, index) : null;
  const rank = (j: Job) => (top?.has(j.id) ? 0 : 1);
  const fit = f.sort === "match" && (skills.length || f.fields.length) ? new Map(result.map((j) => [j.id, score(j, skills, f.fields, jobDate(j))])) : null;
  return [...result].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (fit ? fit.get(b.id)! - fit.get(a.id)! : 0) ||
      (f.sort === "company"
        ? a.company.localeCompare(b.company, "de") || a.title.localeCompare(b.title, "de")
        : jobDate(b).localeCompare(jobDate(a)) || b.firstSeen.localeCompare(a.firstSeen)),
  );
}
