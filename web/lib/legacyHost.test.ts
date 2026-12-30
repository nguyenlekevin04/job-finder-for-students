import { describe, expect, it } from "vitest";
import { moveScript, NEW_ORIGIN } from "./legacyHost";

function storage(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init));
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

/** Runs the inline script on a fake page; returns where it forwarded to, if anywhere. */
function run(url: string, local: ReturnType<typeof storage>, referrer = "") {
  const u = new URL(url);
  let forwarded: string | null = null;
  const location = { origin: u.origin, pathname: u.pathname, search: u.search, hash: u.hash, replace: (to: string) => (forwarded = to) };
  const history = { replaceState: () => {} };
  new Function("location", "localStorage", "history", "document", moveScript)(location, local, history, { referrer });
  return forwarded as string | null;
}

const job = (url: string) => JSON.stringify({ j1: { id: "j1", title: "Werkstudent", links: [{ source: "X", url }] } });
const SEARCH = JSON.stringify([{ key: "type=thesis", newest: "2026-11-01" }]);

describe("moving to the new address", () => {
  it("carries every dsj: key from an old address, and imports them when the visitor came from there", () => {
    const old = storage({ "dsj:bookmarks:v1": job("https://example.org/a"), "dsj:searches:v1": SEARCH, "dsj:theme": "dark", other: "x" });
    const to = run("https://dresden-jobs.vercel.app/berlin/?type=thesis", old)!;
    expect(to.startsWith(`${NEW_ORIGIN}/berlin/?type=thesis#dsj-move=`)).toBe(true);
    expect(to).not.toContain("other");

    const fresh = storage({ "dsj:theme": "light" });
    run(to, fresh, "https://dresden-jobs.vercel.app/");
    expect(JSON.parse(fresh.getItem("dsj:bookmarks:v1")!).j1.title).toBe("Werkstudent");
    expect(fresh.getItem("dsj:searches:v1")).toBe(SEARCH);
    expect(fresh.getItem("dsj:theme")).toBe("light"); // never overwrites what the new address has
  });

  it("imports once per old address, so removed jobs don't come back", () => {
    const to = run("https://dresden-jobs.vercel.app/", storage({ "dsj:bookmarks:v1": job("https://example.org/a") }))!;
    const fresh = storage();
    run(to, fresh, "https://dresden-jobs.vercel.app/");
    fresh.setItem("dsj:bookmarks:v1", "{}");
    run(to, fresh, "https://dresden-jobs.vercel.app/");
    expect(fresh.getItem("dsj:bookmarks:v1")).toBe("{}");
    run(to, fresh, "https://dresden-student-jobs.onrender.com/");
    expect(fresh.getItem("dsj:bookmarks:v1")).toContain("j1");
  });

  it("imports nothing without the old address as referrer", () => {
    const to = run("https://dresden-jobs.vercel.app/", storage({ "dsj:searches:v1": SEARCH }))!;
    const fresh = storage();
    run(to, fresh, "https://evil.example/");
    run(to, fresh, "");
    expect(fresh.data.size).toBe(0);
  });

  it("drops bookmarks with non-https links and a made-up theme, and still reads the Render site's old format", () => {
    const hash = encodeURIComponent(JSON.stringify({ b: job("javascript:alert(1)"), t: "pink" }));
    const fresh = storage();
    run(`${NEW_ORIGIN}/#dsj-move=${hash}`, fresh, "https://dresden-student-jobs.onrender.com/");
    expect(JSON.parse(fresh.getItem("dsj:bookmarks:v1")!)).toEqual({});
    expect(fresh.getItem("dsj:theme")).toBeNull();
  });

  it("does nothing on the new address without a hash", () => {
    const local = storage();
    expect(run(`${NEW_ORIGIN}/`, local, "https://dresden-jobs.vercel.app/")).toBeNull();
    expect(local.data.size).toBe(0);
  });
});
