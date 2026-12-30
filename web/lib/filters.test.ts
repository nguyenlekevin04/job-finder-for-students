import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  activeFilterCount,
  boardTitle,
  inCity,
  applyFilters,
  DEFAULT_FILTERS,
  filtersFromParams,
  isExpired,
  jobCountries,
  filtersToParams,
  makeIndex,
  type Filters,
} from "./filters";
import type { Job } from "./types";

function job(over: Partial<Job>): Job {
  return {
    id: "x",
    title: "Werkstudent Software",
    company: "ACME",
    location: "Dresden",
    remote: false,
    type: "werkstudent",
    types: ["werkstudent"],
    fields: ["software"],
    englishFriendly: false,
    postedAt: null,
    deadline: null,
    firstSeen: "2026-10-01",
    lastSeen: "2026-10-29",
    links: [{ source: "Test", url: "https://example.com" }],
    snippet: "",
    ...over,
  };
}

const f = (over: Partial<Filters> = {}): Filters => ({ ...DEFAULT_FILTERS, ...over });

describe("countries", () => {
  it("reads them from the places, never from a shortened rest", () => {
    expect(jobCountries(job({ cities: ["global"], location: "Zurich, Switzerland · Singapore · Basel, Switzerland · +2 more" }))).toEqual(["Switzerland", "Singapore"]);
    expect(jobCountries(job({ cities: ["dresden", "global"], location: "Dresden, Germany · Hanoi, Vietnam" }))).toEqual(["Germany", "Vietnam"]);
    expect(jobCountries(job({ cities: ["dresden", "global"], location: "Dresden · Singapore" }))).toEqual(["Germany", "Singapore"]);
    expect(jobCountries(job({}))).toEqual(["Germany"]);
    expect(jobCountries(job({ remote: true, location: "Remote" }))).toEqual([]);
  });
  it("filters by one", () => {
    const jobs = [job({ id: "a", cities: ["global"], location: "Taipei, Taiwan" }), job({ id: "b" })];
    expect(applyFilters(jobs, f({ city: "all", country: "Taiwan" }), null).map((j) => j.id)).toEqual(["a"]);
  });
});

describe("URL <-> filters", () => {
  it("leaves the URL empty for the default view", () => {
    expect(filtersToParams(DEFAULT_FILTERS).toString()).toBe("");
    expect(filtersFromParams(new URLSearchParams())).toEqual(DEFAULT_FILTERS);
  });

  it("round-trips every filter and the open job", () => {
    const all = f({
      q: "python",
      types: ["thesis", "internship"],
      fields: ["ai"],
      english: true,
      fresh: true,
      hours: true,
      since: "2026-10-27",
      sort: "company",
      company: "Deloitte",
      country: "South Korea",
      job: "abc123",
    });
    const qs = filtersToParams(all).toString();
    expect(qs).toBe(
      "q=python&type=thesis%2Cinternship&field=ai&en=1&new=1&hours=20&since=2026-10-27&sort=company&company=Deloitte&country=South+Korea&job=abc123",
    );
    expect(filtersFromParams(new URLSearchParams(qs))).toEqual(all);
  });

  it("ignores unknown values from hand-edited links", () => {
    const parsed = filtersFromParams(new URLSearchParams("type=hiwi,thesis&field=cooking&sort=random&job="));
    expect(parsed.types).toEqual(["thesis"]);
    expect(parsed.fields).toEqual([]);
    expect(parsed.sort).toBe("match");
    expect(parsed.job).toBeNull();
  });

  it("only accepts a real YYYY-MM-DD date for ?since=", () => {
    expect(filtersFromParams(new URLSearchParams("since=2026-10-27")).since).toBe("2026-10-27");
    expect(filtersFromParams(new URLSearchParams("since=yesterday")).since).toBeNull();
    expect(filtersFromParams(new URLSearchParams("since=2026-10-27T10:00")).since).toBeNull();
  });

  it("rejects impossible calendar dates for ?since=", () => {
    for (const bad of ["2020-13-45", "0000-00-00", "2026-02-30"]) {
      expect(filtersFromParams(new URLSearchParams(`since=${bad}`)).since).toBeNull();
    }
    expect(filtersFromParams(new URLSearchParams("since=2024-02-29")).since).toBe("2024-02-29"); // leap day
  });

  it("rejects a ?since= date in the future", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 29, 12)); // local noon, 29 Oct 2026
    try {
      expect(filtersFromParams(new URLSearchParams("since=2026-10-29")).since).toBe("2026-10-29"); // today
      expect(filtersFromParams(new URLSearchParams("since=2026-10-30")).since).toBeNull();
      expect(filtersFromParams(new URLSearchParams("since=2028-02-29")).since).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("only turns the hours filter on for ?hours=20", () => {
    expect(filtersFromParams(new URLSearchParams("hours=20")).hours).toBe(true);
    for (const bad of ["hours=1", "hours=25", "hours=", "hours=yes"]) {
      expect(filtersFromParams(new URLSearchParams(bad)).hours).toBe(false);
    }
  });

  it("trims the search text", () => {
    expect(filtersToParams(f({ q: "  ml  " })).get("q")).toBe("ml");
    expect(filtersToParams(f({ q: "   " })).has("q")).toBe(false);
  });
});

describe("activeFilterCount", () => {
  it("counts real filters but not search, sort or the open job", () => {
    expect(activeFilterCount(f({ q: "x", sort: "company", job: "abc" }))).toBe(0);
    expect(activeFilterCount(f({ types: ["thesis"], fields: ["ai", "data"], english: true, fresh: true }))).toBe(5);
    expect(activeFilterCount(f({ since: "2026-10-27" }))).toBe(1);
    expect(activeFilterCount(f({ hours: true }))).toBe(1);
  });
});

describe("applyFilters", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-29T10:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  const jobs = [
    job({ id: "a", company: "Zeta", types: ["werkstudent"], fields: ["software"], postedAt: "2026-10-20" }),
    job({ id: "b", company: "Alpha", types: ["thesis"], fields: ["ai"], englishFriendly: true, postedAt: "2026-10-25" }),
    job({ id: "c", company: "Mid", types: ["internship"], fields: ["data"], firstSeen: "2026-10-28" }),
  ];
  const ids = (list: Job[]) => list.map((j) => j.id);

  it("sorts newest first by default and by company on request", () => {
    expect(ids(applyFilters(jobs, f(), null))).toEqual(["c", "b", "a"]);
    expect(ids(applyFilters(jobs, f({ sort: "company" }), null))).toEqual(["b", "c", "a"]);
  });

  it("filters by type, field and English", () => {
    expect(ids(applyFilters(jobs, f({ types: ["thesis", "werkstudent"] }), null))).toEqual(["b", "a"]);
    expect(ids(applyFilters(jobs, f({ fields: ["data"] }), null))).toEqual(["c"]);
    expect(ids(applyFilters(jobs, f({ english: true }), null))).toEqual(["b"]);
  });

  it("'fresh' keeps only jobs first seen within the last 7 days", () => {
    expect(ids(applyFilters(jobs, f({ fresh: true }), null))).toEqual(["c"]);
  });

  it("'since' keeps only jobs first seen after that day", () => {
    const seen = [
      job({ id: "old", firstSeen: "2026-10-26" }),
      job({ id: "same", firstSeen: "2026-10-27" }),
      job({ id: "new", firstSeen: "2026-10-28" }),
    ];
    expect(ids(applyFilters(seen, f({ since: "2026-10-27" }), null))).toEqual(["new"]);
    expect(applyFilters(seen, f({ since: "2026-10-29" }), null)).toEqual([]);
  });

  it("'hours' keeps only jobs that state at most 20 h/week", () => {
    const stated = [
      job({ id: "exact", hoursMin: 20, hoursMax: 20 }),
      job({ id: "range", hoursMin: 15, hoursMax: 20 }),
      job({ id: "upto", hoursMax: 12 }),
      job({ id: "wide", hoursMin: 15, hoursMax: 25 }),
      job({ id: "from", hoursMin: 10 }),
      job({ id: "nulls", hoursMin: null, hoursMax: null }),
      job({ id: "unknown" }),
    ];
    expect(ids(applyFilters(stated, f({ hours: true }), null)).sort()).toEqual(["exact", "range", "upto"]);
    expect(applyFilters(stated, f(), null)).toHaveLength(stated.length);
  });

  it("never hides jobs because one is open", () => {
    expect(ids(applyFilters(jobs, f({ job: "b" }), null))).toEqual(["c", "b", "a"]);
  });

  it("shows only a city's own jobs, remote jobs on their own board; old data without a city is Dresden", () => {
    const list = [
      job({ id: "dd" }),
      job({ id: "dd2", city: "dresden" }),
      job({ id: "le", city: "leipzig" }),
      job({ id: "remote", city: "", remote: true }),
    ];
    expect(ids(applyFilters(list, f(), null)).sort()).toEqual(["dd", "dd2"]);
    expect(ids(applyFilters(list, f({ city: "leipzig" }), null))).toEqual(["le"]);
    expect(ids(applyFilters(list, f({ city: "remote" }), null))).toEqual(["remote"]);
    expect(filtersFromParams(new URLSearchParams("city=remote")).city).toBe("remote");
    expect(filtersToParams(f({ city: "leipzig" })).get("city")).toBe("leipzig");
    expect(filtersFromParams(new URLSearchParams("city=paris")).city).toBe("dresden");
  });

  it("shows a job on every board city it names", () => {
    const list = [job({ id: "multi", city: "leipzig", cities: ["leipzig", "berlin"] }), job({ id: "be", city: "berlin" })];
    expect(ids(applyFilters(list, f({ city: "leipzig" }), null))).toEqual(["multi"]);
    expect(ids(applyFilters(list, f({ city: "berlin" }), null)).sort()).toEqual(["be", "multi"]);
    expect(ids(applyFilters(list, f(), null))).toEqual([]);
  });

  it("'company' keeps only that employer's jobs (exact name) and counts as a filter", () => {
    const list = [job({ id: "d", company: "Deloitte" }), job({ id: "dd", company: "Deloitte Digital" })];
    expect(ids(applyFilters(list, f({ company: "Deloitte" }), null))).toEqual(["d"]);
    expect(activeFilterCount(f({ company: "Deloitte" }))).toBe(1);
    expect(filtersFromParams(new URLSearchParams("company=%20%20")).company).toBeNull();
  });

  it("treats a job as expired only after its deadline day", () => {
    expect(isExpired(job({ deadline: "2026-10-28" }))).toBe(true);
    expect(isExpired(job({ deadline: "2026-10-29" }))).toBe(false);
    expect(isExpired(job({}))).toBe(false);
  });

  it("keeps only jobs that state German B2 or none is enough", () => {
    const list = [
      job({ id: "none", germanLevel: "none" }),
      job({ id: "basic", germanLevel: "basic" }),
      job({ id: "fluent", germanLevel: "fluent" }),
      job({ id: "unknown", englishFriendly: true }),
    ];
    expect(ids(applyFilters(list, f({ german: true }), null)).sort()).toEqual(["basic", "none"]);
    expect(filtersToParams(f({ german: true })).get("de")).toBe("b2");
    expect(filtersFromParams(new URLSearchParams("de=b2")).german).toBe(true);
  });

  it("searches title and company", () => {
    const index = makeIndex(jobs);
    expect(ids(applyFilters(jobs, f({ q: "alpha" }), index))).toEqual(["b"]);
  });
});

describe("global board", () => {
  it("shows global companies' jobs, and a German-city one on its city board too", () => {
    const sap = job({ id: "sap", city: "dresden", cities: ["dresden", "global"] });
    const nv = job({ id: "nv", city: "global", cities: ["global"] });
    expect([sap, nv].filter((j) => inCity(j, "global")).map((j) => j.id)).toEqual(["sap", "nv"]);
    expect([sap, nv].filter((j) => inCity(j, "dresden")).map((j) => j.id)).toEqual(["sap"]);
    expect(filtersFromParams(new URLSearchParams("city=global")).city).toBe("global");
    expect(boardTitle("global")).toBe("Student tech jobs at global companies");
    expect(boardTitle("berlin")).toBe("Student tech jobs in Berlin");
  });

  it("the all board has every job once", () => {
    const list = [job({ id: "be", city: "berlin" }), job({ id: "r", city: "", remote: true }), job({ id: "g", city: "global", cities: ["global"] })];
    expect(list.filter((j) => inCity(j, "all")).map((j) => j.id)).toEqual(["be", "r", "g"]);
    expect(boardTitle("all")).toBe("All student tech jobs");
  });
});
