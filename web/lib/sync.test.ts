import { describe, expect, it } from "vitest";
import { canon, ITEM_ID, merge, validJob, withoutOther } from "./sync";
import { ownJob } from "./tracker";

const app = (note: string, date = "2027-01-01", status = "applied") => ({ status, date, note });

describe("account sync", () => {
  it("first sign-in joins what is here with what is in the account", () => {
    const r = merge({}, { "job:a": 1 }, { "job:b": 2 });
    expect(r).toEqual({ items: { "job:a": 1, "job:b": 2 }, push: ["job:a"], remove: [] });
  });
  it("carries changes and deletions both ways", () => {
    const base = { "job:a": "1", "job:b": "1", "job:c": "1", "job:d": "1" };
    const r = merge(base, { "job:a": 1, "job:b": 2, "job:d": 1 }, { "job:a": 3, "job:b": 1, "job:c": 1 });
    expect(r.items).toEqual({ "job:a": 3, "job:b": 2 }); // a changed there, b here, c deleted here, d deleted there
    expect(r.push).toEqual(["job:b"]);
    expect(r.remove).toEqual(["job:c"]);
  });
  it("never loses a note when both sides changed", () => {
    const r = merge({ "app:a": canon(app("")) }, { "app:a": app("phone") }, { "app:a": app("laptop", "2027-01-02", "interview") });
    expect(r.items["app:a"]).toEqual({ status: "interview", date: "2027-01-02", note: "laptop\nphone" });
    expect(r.push).toEqual(["app:a"]);
    expect(merge({ "app:a": canon(app("")) }, {}, { "app:a": app("x") }).items).toEqual({ "app:a": app("x") });
    expect(merge({}, { skills: ["SQL"] }, { skills: ["Python"] }).items).toEqual({ skills: ["SQL", "Python"] });
  });
  it("leaves nothing of another student's account behind, not even an edited note", () => {
    const local = { "job:a": 1, "app:a": app("private, never synced"), "job:new": 1, skills: ["SQL"] };
    expect(withoutOther(local, { "job:a": "1", skills: '["Python"]' })).toEqual({ "job:new": 1 });
  });
  it("sees the same object in another key order as unchanged", () => {
    expect(merge({}, { "job:a": { x: 1, y: { b: 1, a: 2 } } }, { "job:a": { y: { a: 2, b: 1 }, x: 1 } }).push).toEqual([]);
  });
  it("accepts only complete jobs with https links and known ids", () => {
    const job = ownJob("Intern", "ACME", new URL("https://acme.com/1"), "1", "2027-01-01");
    expect(validJob(job, job.id)).toBe(true);
    expect(validJob({ ...job, links: [{ source: "x", url: "javascript:alert(1)" }] }, job.id)).toBe(false);
    for (const bad of [{ deadline: "zzz" }, { postedAt: 5 }, { payAmount: {} }, { links: [{ source: "x", url: ["https://a"] }] }])
      expect(validJob({ ...job, ...bad }, job.id)).toBe(false);
    expect(validJob(job, "other")).toBe(false);
    expect(ITEM_ID.test("job:own-1")).toBe(true);
    expect(ITEM_ID.test("other")).toBe(false);
  });
});
