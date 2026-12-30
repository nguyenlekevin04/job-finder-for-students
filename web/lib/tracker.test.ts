import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { httpsUrl, isOwn, ownJob, todo } from "./tracker";

const job = { ...ownJob("Intern", "ACME", new URL("https://www.acme.com/x"), "1", "2027-01-01"), deadline: "2027-01-14" };

describe("tracker", () => {
  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 10, 12));
  });
  afterAll(() => void vi.useRealTimers());

  it("names the most pressing step", () => {
    expect(todo(job, undefined, false)).toEqual({ text: "Apply by 14 Jan 2027", days: 4 });
    expect(todo(job, undefined, true)).toBeNull(); // closed
    expect(todo(job, { status: "applied", date: "2027-01-05" }, false)).toBeNull();
    expect(todo(job, { status: "applied", date: "2026-12-20" }, true)?.text).toBe("No answer for 21 days. Follow up?");
    const next = (date: string) => todo(job, { status: "interview", date: "2027-01-05", next: { date, text: "Call" } }, false)?.text;
    expect(next("2027-01-11")).toBe("Call tomorrow");
    expect(next("2027-01-08")).toBe("Call was on 8 Jan 2027. How did it go?");
    expect(todo(job, { status: "rejected", date: "2026-12-01", next: { date: "2027-01-11", text: "" } }, false)).toBeNull();
  });

  it("takes only https links for own jobs", () => {
    expect(httpsUrl("javascript:alert(1)")).toBeNull();
    expect(httpsUrl("acme.com")).toBeNull();
    expect(job.links[0]).toEqual({ source: "acme.com", url: "https://www.acme.com/x" });
    expect(isOwn(job)).toBe(true);
  });
});
