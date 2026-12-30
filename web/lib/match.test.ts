import { describe, expect, it, vi } from "vitest";
import { applyFilters, DEFAULT_FILTERS } from "./filters";
import { matched, nextSkills, similar, storedSkills, topSkills } from "./match";
import { setPref } from "./prefs";
import type { Job } from "./types";

const job = (id: string, patch: Partial<Job>): Job => ({
  id, title: id, company: "X", location: "", remote: false, type: "internship", types: ["internship"], fields: ["data"],
  englishFriendly: false, postedAt: "2026-12-01", deadline: null, firstSeen: "2026-12-01", lastSeen: "2026-12-01", links: [], snippet: "", ...patch,
});
const jobs = [
  job("vague", { fields: ["data", "software", "business"], postedAt: "2026-12-20" }),
  job("focused", { fields: ["data"], postedAt: "2026-12-10" }),
  job("one-skill", { fields: ["data", "software", "business"], skills: ["SQL", "Java"], postedAt: "2026-06-01" }),
  job("two-skills", { skills: ["Python", "SQL"] }),
];
const ids = (sort: "match" | "newest", skills: string[]) =>
  applyFilters(jobs, { ...DEFAULT_FILTERS, fields: ["data"], sort }, null, skills).map((j) => j.id);

describe("best match", () => {
  it("puts named skills first, then jobs focused on the chosen field", () => {
    expect(ids("match", ["Python", "SQL"])).toEqual(["two-skills", "one-skill", "focused", "vague"]);
  });
  it("leaves the newest order alone", () => {
    expect(ids("newest", ["Python", "SQL"])).toEqual(["vague", "focused", "two-skills", "one-skill"]);
  });
  it("without fields or skills is the newest order", () => {
    expect(applyFilters(jobs, DEFAULT_FILTERS, null).map((j) => j.id)[0]).toBe("vague");
  });
  it("names the matching skills and offers the most wanted ones", () => {
    expect(matched(jobs[3], ["SQL", "Go"])).toEqual(["SQL"]);
    expect(matched(jobs[0], ["SQL"])).toEqual([]); // saved before skills existed
    expect(topSkills(jobs)).toEqual(["SQL", "Java", "Python"]);
  });
  it("finds similar jobs at other employers, of the same type", () => {
    const py = job("py", { company: "A", skills: ["Python"] });
    const others = [job("same-employer", { company: "A", skills: ["Python"] }), job("thesis", { types: ["thesis"], skills: ["Python"] }), job("fits", { skills: ["Python"] }), job("no-skill", {})];
    expect(similar(py, [py, ...others]).map((j) => j.id)).toEqual(["fits"]);
    const many = job("many", { company: "A", skills: ["AWS", "Azure", "C++", "Docker", "Java", "Python"] }); // all of them count
    expect(similar(many, others).map((j) => j.id)).toEqual(["fits"]);
  });
  it("names the skills to learn next, once enough jobs ask for them", () => {
    const pool = [1, 2, 3].map((n) => job(`${n}`, { skills: n < 3 ? ["Python", "Docker", "Git"] : ["Python", "Docker"] }));
    expect(nextSkills([...pool, job("other", { skills: ["Java"] })], ["Python"], [])).toEqual({ skills: [{ name: "Docker", count: 3 }], of: 3 });
    expect(nextSkills(pool, [], []).skills).toEqual([]);
  });
  it("ignores broken stored values", () => {
    vi.stubGlobal("window", {});
    setPref("dsj:skills:v1", "{oops");
    expect(storedSkills()).toEqual([]);
    setPref("dsj:skills:v1", '["SQL",3]');
    expect(storedSkills()).toEqual(["SQL"]);
  });
});
