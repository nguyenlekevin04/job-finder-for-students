import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import fixture from "./fixtures/jobs.json" with { type: "json" };

// Release smoke test: the site built from e2e/fixtures/jobs.json (see e2e/build.mjs).
// The default board is Dresden: remote jobs and global companies' jobs have their own boards.
const onBoard = (board: string) => fixture.jobs.filter((j) => !j.remote && (j.cities ?? [j.city ?? "dresden"]).includes(board));
const TOTAL = onBoard("dresden").length;
const REMOTE = fixture.jobs.filter((j) => j.remote).length;
const GLOBAL = onBoard("global");
const BOOKMARKS = "dsj:bookmarks:v1";

const count = (page: Page) => page.getByTestId("results-count");
const savedLink = (page: Page) => page.getByRole("link", { name: /^Saved/ });
const panel = (page: Page) => page.getByRole("group", { name: "Filters" });
const filtersButton = (page: Page) => page.getByRole("button", { name: /^Filters/ });
const option = (page: Page, name: string) => panel(page).getByRole("button", { name: new RegExp(`^${name}`) });
/** Opens the filter panel, taps an option and closes it again. */
async function pick(page: Page, name: string) {
  await filtersButton(page).click();
  await option(page, name).click();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
}
/** The filter panel shows this option as on. */
async function expectOn(page: Page, name: string, on = true) {
  await filtersButton(page).click();
  await expect(option(page, name)).toHaveAttribute("aria-pressed", String(on));
  await page.keyboard.press("Escape");
}
const row = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title}`) }); // not the row's "Save …" star
const pane = (page: Page) => page.getByRole("region", { name: "Job details" });

// Every test is a first visit; the 3-step setup card is tested on its own below.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("e2e:welcome")) localStorage.setItem("dsj:welcome:v1", "skip");
  });
});

async function openBoard(page: Page, path = "/") {
  await page.goto(path);
  await expect(count(page)).toBeVisible();
}

test("loads every job", async ({ page }) => {
  await openBoard(page);
  await expect(count(page)).toHaveText(new RegExp(`^${TOTAL} jobs`));
  await expect(page.locator('li[id^="row-"]')).toHaveCount(TOTAL);
  await expect(page).toHaveTitle("internstack · Student tech jobs");
});

test("the global board lists global companies' jobs at their real places; the company menu filters them", async ({ page }) => {
  await openBoard(page, "/global/");
  await expect(page).toHaveTitle("Student tech jobs at global companies · internstack");
  await expect(count(page)).toHaveText(new RegExp(`^${GLOBAL.length} jobs`));
  await expect(page.getByRole("list").getByText("Zurich, Switzerland · Shanghai, China")).toBeVisible();
  const companies = page.getByRole("combobox", { name: "Company" });
  await filtersButton(page).click();
  await expect(companies.getByRole("option")).toHaveText(["All companies", "NVIDIA (2)", "SAP (1)"]); // largest first
  await companies.selectOption("NVIDIA");
  await expect(count(page)).toHaveText(new RegExp(`^2 of ${GLOBAL.length} jobs`));
  await expect(page).toHaveURL(/\/global\/\?company=NVIDIA/);

  await companies.selectOption("All companies"); // the panel stays open
  await page.keyboard.press("Escape");
  await expect(count(page)).toHaveText(new RegExp(`^${GLOBAL.length} jobs`));
  await expect(page).not.toHaveURL(/company=/);

  // SAP's own page is hosted by SmartRecruiters: the button names SAP.
  await row(page, "Working Student Cloud Development").click();
  await expect(page.getByRole("link", { name: "Apply at SAP" })).toBeVisible();
});

test("interests are remembered for the next visit and never change a shared link", async ({ page }) => {
  const software = onBoard("dresden").filter((j) => j.fields.includes("software")).length;
  await openBoard(page);
  await pick(page, "Software");
  await expect(count(page)).toHaveText(new RegExp(`^${software} of ${TOTAL} jobs`));

  await openBoard(page, "/"); // the next visit, on the plain address
  await expect(count(page)).toHaveText(new RegExp(`^${software} of ${TOTAL} jobs`));
  await expectOn(page, "Software");

  await openBoard(page, "/?type=thesis"); // someone else's link: shown as sent
  await expectOn(page, "Software", false);

  await openBoard(page, "/");
  await pick(page, "Software");
  await openBoard(page, "/");
  await expect(count(page)).toHaveText(new RegExp(`^${TOTAL} jobs`));
});

test("the company list follows the chosen interest", async ({ page }) => {
  await openBoard(page, "/global/");
  await filtersButton(page).click();
  await option(page, "AI").click();
  await expect(page.getByRole("combobox", { name: "Company" }).getByRole("option")).toHaveText(["All companies", "NVIDIA (1)"]);
});

test("a long board shows 25 jobs at a time, keeps its length and closes the job on another board", async ({ page }) => {
  await page.route("**/jobs.json", async (route) => {
    const res = await route.fetch();
    const data = await res.json();
    const job = data.jobs.find((j: { remote: boolean }) => !j.remote);
    data.jobs = Array.from({ length: 60 }, (_, i) => ({ ...job, id: `many-${i}`, title: `Many ${i}`, city: "dresden", cities: ["dresden"] }));
    await route.fulfill({ response: res, json: data });
  });
  await openBoard(page);
  const rows = page.locator('li[id^="row-"]');
  await expect(rows).toHaveCount(25);
  await page.getByRole("button", { name: "Show 25 more" }).click();
  await expect(rows).toHaveCount(50);
  await expect(rows.nth(25).getByRole("button").first()).toBeFocused();

  await openBoard(page, "/?job=many-40"); // a shared link reaches past the first page
  await expect(rows).toHaveCount(41);
  await rows.nth(3).getByRole("button").first().click();
  await expect(pane(page).getByRole("heading", { level: 2 })).toHaveText("Many 3");
  await expect(rows).toHaveCount(41);

  await page.getByRole("combobox", { name: "Location" }).selectOption("berlin");
  await expect(page).toHaveURL(/\/berlin\/$/); // not pulled back by the open job
});

test("'All locations' comes first and lists every job exactly once", async ({ page }) => {
  await openBoard(page);
  const boards = page.getByRole("combobox", { name: "Location" });
  await expect(boards.getByRole("option").first()).toHaveText(`All locations (${fixture.jobs.length})`);
  await boards.selectOption("all");
  await expect(page).toHaveURL(/\/all\/$/);
  await expect(count(page)).toHaveText(new RegExp(`^${fixture.jobs.length} jobs`));
  const ids = await page.locator('li[id^="row-"]').evaluateAll((rows) => rows.map((r) => r.id));
  expect(ids.sort()).toEqual(fixture.jobs.map((j) => `row-${j.id}`).sort());

  await openBoard(page, "/all/");
  await expect(page).toHaveTitle("All student tech jobs · internstack");
});

test("a visit forwarded from the old address brings saved jobs and searches along; other links bring nothing", async ({ page }) => {
  const job = fixture.jobs[0];
  const carried = { [BOOKMARKS]: JSON.stringify({ [job.id]: job }), "dsj:searches:v1": JSON.stringify([{ key: "type=thesis", newest: null }]) };
  const hash = `#dsj-move=${encodeURIComponent(JSON.stringify(carried))}`;
  await page.goto(`/${hash}`, { referer: "https://example.org/" }); // a crafted link
  await expect(count(page)).toBeVisible();
  await expect(savedLink(page)).toContainText("0");
  expect(page.url()).not.toContain("dsj-move");

  await page.goto(`/leipzig/${hash}`, { referer: "https://dresden-jobs.vercel.app/" }); // a new page, not a hash change
  await expect(savedLink(page)).toContainText("1");
  expect(await page.evaluate(() => localStorage.getItem("dsj:searches:v1"))).toContain("type=thesis");
});

test("search narrows the list, syncs ?q= and clearing returns focus to the field", async ({ page }) => {
  await openBoard(page);
  const search = page.getByRole("searchbox", { name: "Search jobs" });
  await search.fill("Frontend");
  await expect(count(page)).toHaveText(new RegExp(`^1 of ${TOTAL} jobs`));
  await expect(page).toHaveURL(/[?&]q=Frontend/);

  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(count(page)).toHaveText(new RegExp(`^${TOTAL} jobs`));
  await expect(page).not.toHaveURL(/q=/);
});

test("type filter narrows, syncs the URL and survives a reload", async ({ page }) => {
  await openBoard(page);
  await pick(page, "Internship");
  await expect(count(page)).toHaveText(new RegExp(`^2 of ${TOTAL} jobs`));
  await expect(page).toHaveURL(/[?&]type=internship/);

  await page.reload();
  await expect(count(page)).toHaveText(new RegExp(`^2 of ${TOTAL} jobs`));
  await expectOn(page, "Internship");
});

test("hours and pay show in the row and as facts when the posting states them", async ({ page }) => {
  const [ml, , thesis, backend, , frontend] = fixture.jobs;
  const rowItem = (title: string) => page.locator("li", { has: row(page, title) });
  await openBoard(page);
  await expect(rowItem(ml.title)).toContainText("15–20 h/week · €15/h");
  await expect(rowItem(frontend.title)).toContainText("from 25 h/week");
  await expect(rowItem(thesis.title)).not.toContainText("h/week");

  await row(page, ml.title).click();
  const facts = pane(page).locator("dl");
  await expect(facts.locator("div").first()).toHaveText("Hours15–20 h/week");
  await expect(facts.locator("div").nth(1)).toHaveText("Pay€15/h Is this fair?");

  await row(page, thesis.title).click();
  await expect(pane(page).getByRole("heading", { level: 2 })).toHaveText(thesis.title);
  await expect(pane(page).locator("dt", { hasText: /^(Hours|Pay)$/ })).toHaveCount(0);

  await openBoard(page, "/?city=remote"); // the remote job has its own board
  await expect(rowItem(backend.title)).toContainText("up to 20 h/week");
});

test("on a phone the terms follow the type on its line", async ({ page }) => {
  const ml = fixture.jobs[0];
  await page.setViewportSize({ width: 375, height: 812 });
  await openBoard(page);
  const item = page.locator("li", { has: row(page, ml.title) });
  await expect(item).toContainText("New · Werkstudent · 15–20 h/week · €15/h");
});

test("'Up to 20 h/week' keeps jobs stating at most 20 hours, syncs ?hours=20 and survives a reload", async ({ page }) => {
  await openBoard(page);
  await pick(page, "Up to 20 h/week");
  await expect(count(page)).toHaveText(new RegExp(`^1 of ${TOTAL} jobs`));
  await expect(page.locator('li[id^="row-"]')).toHaveCount(1);
  await expect(page.locator("#row-e2e-ml-werkstudent")).toBeVisible();
  await expect(page).toHaveURL(/[?&]hours=20/);
  await expect(filtersButton(page)).toHaveText("Filters · 1");

  await page.reload();
  await expect(count(page)).toHaveText(new RegExp(`^1 of ${TOTAL} jobs`));
  await expectOn(page, "Up to 20 h/week");

  await pick(page, "Werkstudent");
  await expect(filtersButton(page)).toHaveText("Filters · 2");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(count(page)).toHaveText(new RegExp(`^${TOTAL} jobs`));
  await expect(page).not.toHaveURL(/hours=/);
});

test("'Up to 20 h/week' is hidden while no job states its hours", async ({ page }) => {
  // Serve the built fixture with every hours value removed.
  await page.route("**/jobs.json", async (route) => {
    const res = await route.fetch();
    const data = await res.json();
    for (const j of data.jobs) j.hoursMin = j.hoursMax = null;
    await route.fulfill({ response: res, json: data });
  });
  await openBoard(page);
  await filtersButton(page).click();
  await expect(option(page, "English-friendly")).toBeVisible();
  await expect(option(page, "Up to 20 h/week")).toHaveCount(0);
});

test("back and forward restore filters", async ({ page }) => {
  await openBoard(page);
  await pick(page, "Thesis");
  await expect(page).toHaveURL(/[?&]type=thesis/);

  await savedLink(page).click();
  await expect(page).toHaveURL(/\/saved\/$/);

  await page.goBack();
  await expect(page).toHaveURL(/[?&]type=thesis/);
  await expect(count(page)).toHaveText(new RegExp(`^1 of ${TOTAL} jobs`));

  await page.goForward();
  await expect(page).toHaveURL(/\/saved\/$/);
});

test("opening a job sets ?job= and shows an https Apply link", async ({ page }) => {
  const job = fixture.jobs[0];
  await openBoard(page);
  await row(page, job.title).click();
  await expect(page).toHaveURL(new RegExp(`[?&]job=${job.id}`));
  // The button names where it leads: the employer's site, or the job board's copy.
  const apply = page.getByRole("link", { name: `Apply at ${job.links[0].source}` });
  await expect(apply).toHaveAttribute("href", job.links[0].url);
  expect(job.links[0].url).toMatch(/^https:\/\//);
});

test("save a job, find it on /saved/, remove it and undo", async ({ page }) => {
  const job = fixture.jobs[1];
  await openBoard(page);
  await expect(savedLink(page)).toContainText("0");
  await row(page, job.title).click();
  await page.getByRole("button", { name: "Save for later" }).click();
  await expect(savedLink(page)).toContainText("1");
  await expect(page).toHaveURL(/job=/); // the URL settled, so it can't override the navigation

  await savedLink(page).click();
  await expect(page).toHaveURL(/\/saved\/$/);
  await expect(page).toHaveTitle("Saved jobs · internstack");
  await row(page, job.title).click();

  const remove = page.getByRole("button", { name: "Remove from saved" });
  await remove.click();
  // The row stays for this visit; the same button now re-saves it and keeps focus.
  const undo = page.getByRole("button", { name: "Save for later" });
  await expect(undo).toBeFocused();
  await expect(savedLink(page)).toContainText("0");
  await expect(row(page, job.title)).toBeVisible();
  await expect(page.getByText("0 jobs kept for later, stored in this browser only.")).toBeVisible();
  await expect(page.getByText("Jobs you save show up here.", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: /Removed .+ from saved/ })).toBeAttached();

  await undo.click();
  await expect(page.getByRole("button", { name: "Remove from saved" })).toBeFocused();
  await expect(savedLink(page)).toContainText("1");
  await expect(page.getByRole("status").filter({ hasText: /Saved .+ again/ })).toBeAttached();

  await page.getByRole("button", { name: "Remove from saved" }).click();
  await page.reload();
  await expect(page.getByText("Nothing saved yet")).toBeVisible();
});

test("a saved job that left the data shows as closed", async ({ page }) => {
  const live = fixture.jobs[0]; // has a future deadline
  const gone = {
    ...live,
    id: "e2e-closed-job",
    title: "Werkstudent Closed Position",
    deadline: "2099-12-31",
    links: [{ source: "Example", url: "https://jobs.example.com/closed-position" }],
  };
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    [BOOKMARKS, JSON.stringify({ [live.id]: live, [gone.id]: gone })],
  );
  await page.goto("/saved/");

  const closedRow = page.locator("li", { has: row(page, gone.title) });
  await expect(closedRow).toContainText("Closed");
  await row(page, gone.title).click();
  await expect(closedRow).toContainText("This job is no longer available.");
  await expect(closedRow.getByRole("link", { name: "View original posting" })).toHaveAttribute("href", gone.links[0].url);
  await expect(closedRow).not.toContainText("Apply by");

  // The live job still shows its deadline, so the check above means something.
  await row(page, live.title).click();
  await expect(page.locator("li", { has: row(page, live.title) })).toContainText("Apply by");
});

test("?job= for an unknown job shows a notice that Dismiss clears", async ({ page }) => {
  await openBoard(page, "/?job=unknown");
  const notice = page.getByText("This job is no longer available.");
  await expect(notice).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(notice).toBeHidden();
  await expect(count(page)).toBeFocused();
  await expect(page).not.toHaveURL(/job=/);
});

for (const path of ["/", "/saved/", "/imprint/", "/privacy/", "/guide/"]) {
  test(`no console errors on ${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });

  test(`no horizontal scroll at 375px on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("Copy link copies a ?job= link and confirms it", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  const job = fixture.jobs[2];
  await openBoard(page);
  await row(page, job.title).click();
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeAttached();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`${baseURL}/?job=${job.id}`);
});

test("a failed copy says so briefly and gives the full hint to screen readers", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("denied")) },
      configurable: true,
    });
  });
  const job = fixture.jobs[2];
  await openBoard(page);
  await row(page, job.title).click();
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Copy failed" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Couldn't copy, use the address bar" })).toBeAttached();
});

test("a first visit shows this week's new jobs", async ({ page }) => {
  await openBoard(page);
  await page.getByRole("button", { name: "1 new this week" }).click();
  await expect(page).toHaveURL(/[?&]new=1/);
  await expect(count(page)).toHaveText(new RegExp(`^1 of ${TOTAL} jobs`));
});

test("a returning visit shows what's new since then and filters to it", async ({ page }) => {
  // e2e/build.mjs sets the first job's firstSeen to today; the others are months old.
  // The stored record says the last visit was three days ago and the newest job then was
  // from that day, so this load rolls it forward and shows the job from today as new.
  const at = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const day = at.slice(0, 10);
  const record = JSON.stringify({ seen: null, seenAt: at, next: day, nextAt: at });
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem("e2e-seeded")) return; // seed once, not on reload
      localStorage.setItem(key, value);
      sessionStorage.setItem("e2e-seeded", "1");
    },
    ["dsj:lastVisit", record],
  );
  await openBoard(page);
  const since = page.getByRole("button", { name: /^1 new since \w+day$/ });
  await expect(page.getByRole("button", { name: /new this week/ })).toHaveCount(0); // it would compete with "since"
  await since.click();
  await expect(page).toHaveURL(/[?&]since=\d{4}-\d{2}-\d{2}/);
  await expect(count(page)).toHaveText(new RegExp(`^1 of ${TOTAL} jobs`));
  await expect(since).toHaveAttribute("aria-pressed", "true");
  await expect(filtersButton(page)).toHaveText("Filters · 1");

  // A reload within 30 minutes is the same visit: the record isn't rolled again.
  await page.reload();
  await expect(since).toHaveAttribute("aria-pressed", "true");
  await expect(count(page)).toHaveText(new RegExp(`^1 of ${TOTAL} jobs`));
});

test("when every job is new since the last visit, the board falls back to the 7-day view", async ({ page }) => {
  // The newest job on the last visit is older than every job in the fixture.
  const at = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const record = JSON.stringify({ seen: "2000-01-01", seenAt: at, next: "2000-01-01", nextAt: at });
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), ["dsj:lastVisit", record]);
  await page.setViewportSize({ width: 375, height: 812 });
  await openBoard(page);
  await expect(count(page)).toHaveText(new RegExp(`^${TOTAL} jobs`));
  // No "since" view that would highlight everything; the normal 7-day switch instead,
  // which in this fixture has exactly one job first seen today.
  await expect(page.getByRole("button", { name: "1 new this week" })).toBeVisible();
  await expect(page.locator('li[id^="row-"]').filter({ hasText: "New · " })).toHaveCount(1);
});

test("an impossible ?since= date is ignored instead of crashing the board", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?since=2020-13-45");
  await expect(count(page)).toHaveText(new RegExp(`^${TOTAL} jobs`));
  expect(errors).toEqual([]);
});

test("the footer links to the imprint and privacy pages", async ({ page }) => {
  await openBoard(page);
  const legal = page.getByRole("navigation", { name: "More" });
  await legal.getByRole("link", { name: "Imprint" }).click();
  await expect(page).toHaveURL(/\/imprint\/$/);
  await expect(page).toHaveTitle("Imprint · internstack");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Who runs this board.");

  await legal.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy\/$/);
  await expect(page).toHaveTitle("Privacy · internstack");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your privacy.");
});

test("on a phone the first job is visible without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBoard(page);
  const first = page.locator('li[id^="row-"]').first();
  const box = await first.boundingBox();
  expect(box && box.y + 60).toBeLessThanOrEqual(700); // room for the browser's own toolbars
});

test("on a phone the filters open as a sheet whose button shows the result", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBoard(page);
  await filtersButton(page).click();
  await option(page, "Internship").click();
  await page.getByRole("button", { name: "Show 2 jobs" }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(filtersButton(page)).toBeFocused();
  await expect(count(page)).toHaveText(new RegExp(`^2 of ${TOTAL} jobs`));
});

test("Find my matches puts jobs that ask for my skills first, says why and remembers it", async ({ page }) => {
  await openBoard(page, "/all/");
  await page.getByRole("button", { name: "Find my matches" }).click();
  const card = page.getByTestId("welcome");
  await card.getByRole("button", { name: "Anything" }).click();
  await card.getByRole("button", { name: "Any field" }).click();
  await card.getByRole("button", { name: "Python" }).click();
  await card.getByRole("button", { name: "SQL" }).click();
  await card.getByRole("button", { name: "Next" }).click();
  await card.getByRole("button", { name: /^All locations/ }).click();
  await card.getByRole("button", { name: "Done, show my jobs" }).click();
  const check = async () => {
    const items = page.locator("ol > li");
    await expect(items.nth(0)).toHaveText("Best matches for you");
    await expect(items.nth(1)).toHaveAttribute("id", "row-e2e-remote-backend"); // two skills beat one
    await expect(items.nth(1)).toContainText("✓ Python, SQL");
    await expect(items.nth(2)).toHaveAttribute("id", "row-e2e-ml-werkstudent");
    await expect(items.nth(3)).toHaveText("More jobs");
    await expect(page.getByTestId("my-matches")).toHaveText("For you: Python, SQL");
  };
  await check();
  await page.reload();
  await check();
  await page.getByRole("combobox", { name: "Sort jobs" }).selectOption("newest");
  await expect(page.getByText("Best matches for you")).toHaveCount(0);
});

test("track an application on a saved job, keep it after a reload and filter by it", async ({ page }) => {
  await openBoard(page);
  const first = page.locator('li[id^="row-"]').first();
  await first.getByRole("button").first().click();
  await expect(page.getByRole("combobox", { name: "Status" })).toHaveCount(0); // only for saved jobs
  await first.getByRole("button", { name: /^Save / }).click(); // the star in the row
  await page.getByRole("combobox", { name: "Status" }).selectOption("applied");
  await expect(first.getByTestId("app-status")).toContainText("Applied");

  await page.goto("/saved/");
  await page.reload();
  await expect(page.getByTestId("app-status")).toContainText("Applied");
  await page.getByRole("button", { name: /^Applied 1/ }).click();
  await expect(page.locator('li[id^="row-"]:not([data-testid="recommended"] *)')).toHaveCount(1);
  await page.getByRole("button", { name: /^Not applied/ }).waitFor({ state: "detached" }); // nothing else saved
});

test("a job-board posting says where Apply leads", async ({ page }) => {
  const job = fixture.jobs.find((j) => j.links[0].source === "Arbeitnow")!;
  await openBoard(page);
  await row(page, job.title).click();
  await expect(page.getByRole("link", { name: `View on ${new URL(job.links[0].url).hostname.replace(/^www\./, "")}` })).toBeVisible();
});

test("save a search, see it on the Saved page and open it again", async ({ page }) => {
  await openBoard(page, "/?type=thesis");
  await filtersButton(page).click();
  await page.getByRole("button", { name: "Save search" }).click();
  await expect(page.getByRole("button", { name: "Saved ✓" })).toBeDisabled();

  await page.goto("/saved/");
  const link = page.getByRole("link", { name: "Thesis" });
  await expect(link).toBeVisible();
  await expect(page.getByTestId("search-new")).toHaveText(/\d+ jobs?/); // nothing new since saving
  await link.click();
  await expect(page).toHaveURL(/[?&]type=thesis/);
  await expectOn(page, "Thesis");
});

test("a deadline can be added to the calendar", async ({ page }) => {
  const job = fixture.jobs.find((j) => j.deadline)!;
  await openBoard(page);
  await row(page, job.title).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Add to calendar" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`deadline-${job.id}.ics`);
});

test("the board can be installed as an app", async ({ page, request }) => {
  await openBoard(page);
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(href!)).json();
  expect(manifest.display).toBe("standalone");
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status()).toBe(200);
});

test("switching the city updates the URL and the headline", async ({ page }) => {
  await openBoard(page);
  await page.getByRole("combobox", { name: "Location" }).selectOption("leipzig");
  await expect(page).toHaveURL(/\/leipzig\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Leipzig");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Leipzig");
});

test("students can send feedback and report a wrong job", async ({ page }) => {
  const job = fixture.jobs[0];
  await openBoard(page);
  await expect(page.getByRole("link", { name: "Send feedback" })).toHaveAttribute("href", /^mailto:.*subject=Feedback/);
  await row(page, job.title).click();
  const report = page.getByRole("link", { name: "Report a problem" });
  await expect(report).toHaveAttribute("href", new RegExp(`^mailto:.*${job.id}`));
});

test("remote jobs have their own board and never show on a city's", async ({ page }) => {
  await openBoard(page);
  await expect(page.locator("#row-e2e-remote-backend")).toHaveCount(0);
  await page.getByRole("combobox", { name: "Location" }).selectOption("remote");
  await expect(page).toHaveURL(/\/remote\/$/);
  await expect(count(page)).toHaveText(new RegExp(`^${REMOTE} jobs?`));
  await expect(page.locator("#row-e2e-remote-backend")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("fully remote");
});

test("each board has a short link with its own title and link preview", async ({ page }) => {
  await page.goto("/berlin/");
  await expect(count(page)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Berlin");
  await expect(page).toHaveTitle(/Student tech jobs in Berlin/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Student tech jobs in Berlin");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/og\.png$/);
  // An old ?city= link moves to the short link.
  await page.goto("/?city=leipzig");
  await expect(page).toHaveURL(/\/leipzig\/$/);
});

test("the work-rules guide opens from the footer and links back to jobs up to 20 h", async ({ page }) => {
  await openBoard(page);
  await page.getByRole("navigation", { name: "More" }).getByRole("link", { name: "Work rules" }).click();
  await expect(page).toHaveURL(/\/guide\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Can I take this job?");
  await expect(page.locator('a[href^="https://www.gesetze-im-internet.de/"]')).toHaveCount(3);
  await page.getByRole("link", { name: "Show jobs up to 20 h/week" }).click();
  await expect(page).toHaveURL(/[?&]hours=20/);
});

test("German postings offer Read in English through Google Translate", async ({ page }) => {
  const [ml, data] = fixture.jobs;
  await openBoard(page);
  await row(page, ml.title).click();
  const link = page.getByRole("link", { name: "Read in English" });
  await expect(link).toHaveAttribute(
    "href",
    `https://translate.google.com/translate?sl=de&tl=en&u=${encodeURIComponent(ml.links[0].url)}`,
  );
  await expect(link).toHaveAttribute("target", "_blank");
  await row(page, data.title).click(); // English-friendly: no link
  await expect(page.getByRole("link", { name: "Read in English" })).toHaveCount(0);
});

test("Copy this week's jobs copies the new jobs with links", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  const [ml] = fixture.jobs;
  await openBoard(page);
  await page.getByRole("button", { name: "Copy this week's jobs" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Copied" })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text.split("\n")[0]).toBe("New student tech jobs in Dresden this week:");
  expect(text).toContain(`• ${ml.title} – ${ml.company}`);
  expect(text).toContain(`${baseURL}/?job=${encodeURIComponent(ml.id)}`);
  expect(text).toContain(`All new jobs: ${baseURL}/?new=1`);
});

test("a job open in two cities shows on both boards and names both", async ({ page }) => {
  await openBoard(page, "/leipzig/");
  await expect(count(page)).toHaveText(/^1 job/);
  const chip = page.locator("#row-e2e-thesis-chip");
  await expect(chip).toContainText("Dresden, Leipzig");
  await openBoard(page);
  await expect(page.locator("#row-e2e-thesis-chip")).toBeVisible();
});

test("All jobs at a company filters by employer, syncs the URL and clears", async ({ page }) => {
  const [ml] = fixture.jobs;
  await openBoard(page);
  await row(page, ml.title).click();
  await page.getByRole("button", { name: `All jobs at ${ml.company}` }).click();
  await expect(page.getByTestId("company-filter")).toContainText(`1 job at ${ml.company}`);
  await expect(page.getByTestId("company-filter")).toBeFocused();
  await expect(count(page)).toHaveText(new RegExp(`^1 of ${TOTAL} jobs`));
  await expect(page).toHaveURL(new RegExp(`company=${encodeURIComponent(ml.company).replace(/%20/g, "\\+")}`));
  await page.reload();
  await expect(page.getByTestId("company-filter")).toBeVisible();
  await page.getByTestId("company-filter").getByRole("button", { name: "All companies" }).click();
  await expect(count(page)).toHaveText(new RegExp(`^${TOTAL} jobs`));
  await expect(page).not.toHaveURL(/company=/);
});

test("Not for me hides a job, Undo and Show bring it back, and it survives a reload", async ({ page }) => {
  const [, data] = fixture.jobs;
  await openBoard(page);
  await row(page, data.title).click();
  await page.getByRole("button", { name: "Not for me" }).click();
  await expect(page.locator(`#row-${data.id}`)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo" })).toBeFocused();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(`#row-${data.id}`)).toBeVisible();

  await row(page, data.title).click();
  await page.getByRole("button", { name: "Not for me" }).click();
  await expect(page).toHaveURL(new RegExp(`job=(?!${data.id})`)); // the next job took its place
  await page.reload();
  await expect(page.locator(`#row-${data.id}`)).toHaveCount(0);
  await expect(page.getByText("1 hidden job.")).toBeVisible();
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page.locator(`#row-${data.id}`)).toBeVisible();
  await row(page, data.title).click();
  await page.getByRole("button", { name: "Show again" }).click();
  await page.getByRole("button", { name: "Hide them again" }).click();
  await expect(page.locator(`#row-${data.id}`)).toBeVisible();
});

test("a short board points to other boards with the same filters", async ({ page }) => {
  await openBoard(page, "/leipzig/");
  const more = page.getByTestId("more-jobs");
  await expect(more).toContainText("More with the same filters:");
  await more.getByRole("button", { name: new RegExp(`^Dresden \\(${TOTAL}\\)$`) }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(count(page)).toHaveText(new RegExp(`^${TOTAL} jobs`));
});

test("an empty result names the filter to drop", async ({ page }) => {
  await openBoard(page);
  await pick(page, "Thesis");
  await page.getByRole("searchbox", { name: "Search jobs" }).fill("Frontend");
  await expect(count(page)).toHaveText(new RegExp(`^0 of ${TOTAL} jobs`));
  const drop = page.getByTestId("more-jobs").getByRole("button", { name: /^Remove / });
  await expect(drop).toBeVisible();
  await drop.click();
  await expect(count(page)).toHaveText(new RegExp(`^1 of ${TOTAL} jobs`));
  await expect(count(page)).toBeFocused(); // the clicked suggestion is gone
});

test("a first visit offers a short setup that sets the filters and never comes back", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("e2e:welcome", "1");
    if (!sessionStorage.getItem("e2e:cleared")) {
      localStorage.removeItem("dsj:welcome:v1");
      sessionStorage.setItem("e2e:cleared", "1");
    }
  });
  await openBoard(page);
  const card = page.getByTestId("welcome");
  await expect(card).toContainText("What are you looking for?");
  await card.getByRole("button", { name: "Werkstudent" }).click();
  await expect(card).toContainText("Your field?");
  await expect(card.getByRole("heading", { level: 2 })).toBeFocused();
  await card.getByRole("button", { name: "Any field" }).click();
  await card.getByRole("button", { name: "None of these" }).click();
  await card.getByRole("button", { name: /^Dresden/ }).click();
  await expect(card).toContainText("Hear about new jobs like these?");
  await expect(page).toHaveURL(/[?&]type=werkstudent/);
  await card.getByRole("button", { name: "Done, show my jobs" }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(count(page)).toBeVisible();
  await expect(page.getByTestId("welcome")).toHaveCount(0);
});

test("picking another city in the setup continues on that board's page", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("e2e:welcome", "1");
    if (!sessionStorage.getItem("e2e:cleared")) {
      localStorage.removeItem("dsj:welcome:v1");
      sessionStorage.setItem("e2e:cleared", "1");
    }
  });
  await openBoard(page);
  const card = page.getByTestId("welcome");
  await card.getByRole("button", { name: "Thesis" }).click();
  await card.getByRole("button", { name: "Any field" }).click();
  await card.getByRole("button", { name: /^Leipzig/ }).click();
  await expect(page).toHaveURL(/\/leipzig\/\?type=thesis$/);
  await expect(page.getByTestId("welcome")).toContainText("Hear about new jobs like these?");
  await page.getByTestId("welcome").getByRole("button", { name: "Done, show my jobs" }).click();
  await expect(page.getByTestId("welcome")).toHaveCount(0);
});

test("the setup card stays away on shared links with filters or a job", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("e2e:welcome", "1");
    localStorage.removeItem("dsj:welcome:v1");
  });
  await openBoard(page, "/?type=thesis");
  await expect(page.getByTestId("welcome")).toHaveCount(0);
  await openBoard(page, `/?job=${fixture.jobs[0].id}`);
  await expect(page.getByTestId("welcome")).toHaveCount(0);
});

test.describe("on iPhone", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1" });

  test("a student who saved a job gets the home-screen offer; Not now hides it", async ({ page }) => {
    await openBoard(page);
    await expect(page.getByTestId("install-offer")).toHaveCount(0); // never on a first load
    await row(page, fixture.jobs[0].title).click();
    await page.getByRole("button", { name: "Save for later" }).click();
    const offer = page.getByTestId("install-offer");
    await expect(offer).toContainText("Add to Home Screen");
    await offer.getByRole("button", { name: "Not now" }).click();
    await expect(offer).toHaveCount(0);
    await page.reload();
    await expect(count(page)).toBeVisible();
    await expect(page.getByTestId("install-offer")).toHaveCount(0);
  });
});

test("the guide explains pay, and stated pay links to it", async ({ page }) => {
  const [ml] = fixture.jobs;
  await openBoard(page);
  await row(page, ml.title).click();
  await page.getByRole("link", { name: "Is this fair?" }).click();
  await expect(page).toHaveURL(/\/guide\/#pay$/);
  const pay = page.locator("#pay");
  await expect(pay).toContainText("€13.90");
  await expect(pay).toContainText("€14.60");
  await expect(pay.locator('a[href^="https://www.gesetze-im-internet.de/"]')).toHaveCount(2);
});

test("the tracker keeps status, next step and notes, and lists what to do", async ({ page }) => {
  const id = "e2e-ml-werkstudent";
  await openBoard(page, `/?job=${id}`);
  await page.getByRole("button", { name: /^Save .*/ }).first().waitFor();
  await page.locator(`#row-${id}`).getByRole("button", { name: /^Save / }).click();
  await page.goto("/saved/");
  const item = page.locator(`#row-${id}`);
  await item.getByRole("button").first().click();
  await item.getByRole("textbox", { name: "What" }).fill("Call with HR");
  await item.getByRole("combobox", { name: "Status" }).selectOption("interview"); // moves the row, keeps the text
  await expect(item.getByRole("combobox", { name: "Status" })).toBeFocused();
  await expect(item.getByText("Pick a date to save this step.")).toBeVisible();
  const tomorrow = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  });
  await item.getByLabel("When").fill(tomorrow);
  await item.getByRole("textbox", { name: "Notes" }).fill("Ask about hours");

  await page.reload();
  await expect(page.getByTestId("todo")).toContainText("Call with HR tomorrow");
  await expect(page.getByRole("heading", { name: "Interview" })).toBeVisible();
  await page.getByTestId("todo").getByRole("button").click();
  await expect(item.getByRole("textbox", { name: "Notes" })).toHaveValue("Ask about hours");
});

test("a job from another site can be tracked, only with an https link", async ({ page }) => {
  await page.goto("/saved/");
  await page.getByRole("button", { name: "Add a job from another site" }).click();
  await page.getByLabel("Job title").fill("Robotics Intern");
  await page.getByLabel("Company").fill("ACME");
  await page.getByLabel("Link to the posting").fill("http://acme.example/1");
  await page.getByRole("button", { name: "Add job" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "https://" })).toBeVisible();
  await page.getByLabel("Link to the posting").fill("https://acme.example/1");
  await page.getByRole("button", { name: "Add job" }).click();
  await page.reload();
  const row = page.locator('li[id^="row-own-"]');
  await expect(row).toContainText("Robotics Intern");
  await expect(row).toContainText("Added by you"); // never "Closed", though the daily data doesn't have it
});

test("after Apply the board asks whether to track the application", async ({ page, context }) => {
  await context.route(/^https:\/\/(?!localhost)/, (r) => r.fulfill({ body: "ok" }));
  await openBoard(page, "/?job=e2e-ml-werkstudent");
  await pane(page).getByRole("link", { name: /^(Apply|View on)/ }).click();
  await pane(page).getByRole("button", { name: "Yes, track it" }).click();
  await expect(pane(page).getByRole("combobox", { name: "Status" })).toHaveValue("applied");
  await expect(page.locator("#row-e2e-ml-werkstudent").getByTestId("app-status")).toContainText("Applied");
});

/** Stands in for Supabase: Google says yes at once, and all contexts given the same `rows` share one account. */
async function fakeAccount(context: BrowserContext, rows: Map<string, unknown>, n = 1) {
  const user = { id: `00000000-0000-0000-0000-00000000000${n}`, email: n === 1 ? "student@example.com" : `student${n}@example.com`, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2027-01-01" };
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, exp })}.${b64({ s: 1 })}`;
  await context.route("https://auth.e2e.test/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers, json: body });
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/auth/v1/authorize") {
      expect(url.searchParams.get("provider")).toBe("google");
      return route.fulfill({ status: 302, headers: { location: `${url.searchParams.get("redirect_to")}?code=abc` } });
    }
    if (url.pathname === "/auth/v1/token") return json({ access_token: token, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user });
    if (url.pathname === "/rest/v1/user_items") {
      expect(req.headers().authorization).toBe(`Bearer ${token}`);
      if (req.method() === "GET") return json([...rows].map(([id, data]) => ({ id, data })));
      if (req.method() === "POST") for (const r of req.postDataJSON() as { id: string; data: unknown }[]) rows.set(r.id, r.data);
      if (req.method() === "DELETE") for (const m of url.searchParams.get("id")!.matchAll(/"([^"]+)"/g)) rows.delete(m[1]);
      return route.fulfill({ status: 204, headers });
    }
    if (url.pathname === "/rest/v1/rpc/delete_account") rows.clear();
    return json({});
  });
}

async function signIn(page: Page, email = "student@example.com") {
  await page.goto("/account/");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByText("up to date on all your devices")).toBeVisible();
  expect(new URL(page.url()).search).toBe(""); // the sign-in code doesn't stay in the address
}

test("signed in, saved jobs follow the student to the phone and back, and leave with the sign-out", async ({ page, context, browser, baseURL }) => {
  const rows = new Map<string, unknown>();
  await fakeAccount(context, rows);
  await openBoard(page);
  await page.locator("#row-e2e-ml-werkstudent").getByRole("button", { name: /^Save / }).click();
  await signIn(page);
  expect([...rows.keys()]).toEqual(["job:e2e-ml-werkstudent"]); // what was saved before signing in moved along

  const phone = await browser.newContext({ baseURL, viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true });
  await fakeAccount(phone, rows);
  const mobile = await phone.newPage();
  await signIn(mobile);
  expect(await mobile.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await mobile.goto("/saved/");
  const item = mobile.locator("#row-e2e-ml-werkstudent");
  await item.getByRole("button").first().click();
  await item.getByRole("textbox", { name: "Notes" }).fill("Written on the phone");
  await expect.poll(() => JSON.stringify(rows.get("app:e2e-ml-werkstudent") ?? "")).toContain("Written on the phone");
  expect(await mobile.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.goto("/saved/");
  const desk = page.locator("#row-e2e-ml-werkstudent");
  await desk.getByRole("button").first().click();
  await expect(desk.getByRole("textbox", { name: "Notes" })).toHaveValue("Written on the phone");

  await page.goto("/account/");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await page.goto("/saved/");
  await expect(page.getByText("Nothing saved yet")).toBeVisible();
  expect(rows.size).toBe(2); // still in the account
  await phone.close();
});

test("deleting the account empties it and keeps this device's copy", async ({ page, context }) => {
  const rows = new Map<string, unknown>([["skills", ["Python"]]]);
  await fakeAccount(context, rows);
  await openBoard(page);
  await page.locator("#row-e2e-ml-werkstudent").getByRole("button", { name: /^Save / }).click();
  await signIn(page);
  page.on("dialog", (d) => (d.message().startsWith("Delete") ? d.accept() : d.dismiss())); // keep this device's copy
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  expect(rows.size).toBe(0);
  await page.goto("/saved/");
  await expect(page.locator("#row-e2e-ml-werkstudent")).toBeVisible();
  await expect(page.getByTestId("recommended")).toBeVisible(); // skills came from the account, jobs that ask for them follow
});

test("another student on the same device never gets the first one's jobs, only what was saved since", async ({ page, context }) => {
  const [first, second] = [new Map<string, unknown>(), new Map<string, unknown>()];
  const save = async (id: string) => {
    await openBoard(page, "/all/");
    await page.locator(`#row-${id}`).getByRole("button", { name: /^Save / }).click();
  };
  await fakeAccount(context, first);
  await save("e2e-ml-werkstudent");
  await signIn(page);
  await page.evaluate(() => localStorage.removeItem("internstack-auth")); // the session ran out
  await save("e2e-remote-backend");

  await context.unrouteAll();
  await fakeAccount(context, second, 2);
  await signIn(page, "student2@example.com");
  expect([...second.keys()]).toEqual(["job:e2e-remote-backend"]);
  expect([...first.keys()]).toEqual(["job:e2e-ml-werkstudent"]);
});

test("changes that can't reach the account are never lost by signing out", async ({ page, context }) => {
  await fakeAccount(context, new Map());
  await openBoard(page);
  await signIn(page);
  await context.route("https://auth.e2e.test/rest/**", (r) => r.abort());
  await page.goto("/");
  await page.locator("#row-e2e-ml-werkstudent").getByRole("button", { name: /^Save / }).click();
  await page.goto("/account/");
  await expect(page.getByText("aren’t in your account yet")).toBeVisible();
  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/saved/");
  await expect(page.locator("#row-e2e-ml-werkstudent")).toBeVisible();
});

test("interests and skills from another device show on the open board", async ({ page, context }) => {
  await fakeAccount(context, new Map<string, unknown>([["interests", ["software"]], ["skills", ["Python"]]]));
  await openBoard(page);
  await signIn(page);
  await page.evaluate(() => ["dsj:skills:v1", "dsj:interests:v1", "internstack-sync"].forEach((k) => localStorage.removeItem(k)));
  await openBoard(page);
  await expect(page.getByTestId("my-matches")).toHaveText("For you: Python");
  await expectOn(page, "Software");
});

test("the country menu narrows the global board, syncs the URL and leaves with the board", async ({ page }) => {
  await openBoard(page, "/global/");
  await filtersButton(page).click();
  const countries = page.getByRole("combobox", { name: "Country" });
  await expect(countries.getByRole("option")).toHaveText(["All countries", "China (1)", "Germany (1)", "Switzerland (1)", "Taiwan (1)"]);
  await countries.selectOption("Taiwan");
  await expect(count(page)).toHaveText(new RegExp(`^1 of ${GLOBAL.length} jobs`));
  await expect(page).toHaveURL(/country=Taiwan/);
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "Location" }).selectOption("dresden");
  await expect(count(page)).toHaveText(new RegExp(`^${onBoard("dresden").length} jobs`));
  await expect(page).not.toHaveURL(/country=/);
});

test("an open job leads to similar ones, beside the list and on a phone", async ({ page }) => {
  await openBoard(page, "/all/?job=e2e-frontend-werkstudent");
  const similar = page.getByRole("region", { name: "Similar jobs" });
  await expect(similar).toHaveCount(0); // no other job asks for its skills
  await openBoard(page, "/all/?job=e2e-remote-backend");
  await similar.getByRole("button").first().click();
  await expect(page).toHaveURL(/job=e2e-ml-werkstudent/);
  await expect(pane(page).getByRole("heading", { level: 2 })).toContainText("Machine Learning");

  await page.setViewportSize({ width: 360, height: 780 });
  await openBoard(page, "/all/?job=e2e-remote-backend");
  await similar.getByRole("button").first().click();
  await expect(page.locator("#row-e2e-ml-werkstudent")).toBeInViewport();
  await expect(page.locator("#row-e2e-ml-werkstudent").getByRole("link", { name: /Apply|View on/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
