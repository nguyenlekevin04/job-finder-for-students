# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**Asked to add, find or fix jobs or companies? Follow `docs/adding-jobs.md`** (which list to edit, live check, how to ship). Contributors other than the owner have no Supabase, Vercel or secrets access and don't need it.

## What this is

`docs/architecture.md` describes the system in depth (components, data model, availability rules, environments, security, key decisions). Keep it current when the architecture changes.

A job board for student roles (Werkstudent, internship, thesis) in AI/ML/CS around Dresden, Leipzig, Chemnitz and Berlin (`CITIES` in `fetcher/models.py` and `web/lib/types.ts`; Dresden is the default board), global tech companies in Europe and Asia (`/global/`) plus remote-in-Germany:

```
GitHub Action (daily) ─▶ fetcher/ (Python) ─writes─▶ Supabase Postgres (jobs, fetch_runs)
                                                            ▲ read-only REST (anon key)
                              Vercel (static): web/ (Next.js export) ─fetch() in browser
```

- **Production only** (user, 2026-11-17: "we don't need staging as solo devs"): feature branch → PR into `main` → CI → merge → production. No staging step. Production schema changes go in via the Supabase MCP before merge. Local runs without `SUPABASE_*` write `web/public/jobs.json`; `main.py` still refuses to write to `PRODUCTION_PROJECT_REF` without `ALLOW_PRODUCTION_WRITE`.
- `.github/workflows/ci.yml`: fetcher tests, plus website lint / tsc / vitest / build, on every PR and on pushes to `main`.
- `.github/workflows/update-jobs.yml` (`timeout-minutes: 30`; a run takes about 10 min since the global companies, backoff can add 3): daily fetch into production on an ARM runner (`ubuntu-24.04-arm`: Workday answers 429 to many x64 runner IPs; `SUPABASE_*` secrets plus `ALLOW_PRODUCTION_WRITE=1`, `VAPID_PRIVATE_KEY` for alerts); the button runs it on demand. HTTP retries pause longer on 429/5xx (`net._backoff`: Retry-After capped at 15 s, 180 s per run), replies are capped at 15 MB / 60 s (an oversized one isn't retried) (`net._read_capped`), a broken JSON reply gets one more try, and a source that fails only once (it was fine in the previous `fetch_runs` row) is a warning, not an alarm.
- Hosting is **Vercel** (project root `web/`, config `web/vercel.json`). Production deploys from `main`; PR previews exist but aren't part of the flow. `NEXT_PUBLIC_*` values are inlined at **build time**, so redeploy after changing them. `render.yaml` is the legacy Render site, kept only to forward its old address.
- **Name and address:** the product is **internstack** (wordmark `intern/stack`, orange slash), at `https://internstack.vercel.app` (renamed from dresden/jobs on 2026-12-03). `web/lib/legacyHost.ts` forwards the old addresses (`OLD_ORIGINS`: the Render site and `dresden-jobs.vercel.app`) and carries every `dsj:` localStorage key in the URL hash; the new address imports them only when `document.referrer` is an old address, never overwrites a key, and keeps the `dsj:` names. Brand images come from `node web/scripts/brand-images.mjs`.
- `docs/capacity.md` covers free-tier limits for 5,000 users and the switch point: at 100 jobs, or above 2.5 GB/month of Supabase egress, serve the job list from the CDN.
- `supabase/schema.sql` is the source of truth for tables and RLS (anon = select only; the fetcher uses the service_role / secret key, which bypasses RLS). Re-runnable.
- **Local fallback:** with no Supabase env vars, the fetcher writes `web/public/jobs.json` (git-ignored) and the site reads it. Both paths must keep working.

## Commands

All Python commands run from the repo root (the fetcher imports itself as the `fetcher` package).

```bash
pip install -r fetcher/requirements.txt
python fetcher/main.py                       # fetch all sources (~10 min, live network) → Supabase if SUPABASE_* set, else web/public/jobs.json
python fetcher/main.py --require-db          # fail instead of falling back to jobs.json (used in CI)
python -m pytest fetcher/tests -q            # all tests (offline, use saved fixtures)
python -m pytest fetcher/tests/test_classify.py::test_drops_other_jobs -q   # single test
```

```bash
cd web
npm run dev        # dev server on :3000
npm run build      # static export to web/out/
npm run lint       # eslint
npx tsc --noEmit   # type-check (on a fresh checkout run `npx next typegen` first, as CI does)
npm test           # vitest unit tests (lib/*.test.ts)
npm run test:e2e   # Playwright smoke tests (e2e/); run before pushing layout changes, CI needs them green
```

`web/.env.local` (from `web/.env.example`) makes `dev`/`build` read from Supabase; without it the site reads `web/public/jobs.json`.

`.claude/launch.json` has a `static-site` config that serves `web/out` on :4173 for browser checks of the real build.

Root `.env` (read by a minimal loader in `main.py`; real env vars win) may hold `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; leave them unset locally (the fetcher then writes `web/public/jobs.json`, and it refuses production without `ALLOW_PRODUCTION_WRITE`). Production values are GitHub secrets.

## Fetcher architecture

- **Sources** (`fetcher/sources/*.py`): each module exposes `NAME` and `fetch() -> list[Job]`, with parsing split into pure `parse*()` functions that take raw text/JSON so tests can run against `fetcher/tests/fixtures/`. Optional `is_enabled()` lets a source be skipped. Register new sources in `SOURCES` in `fetcher/main.py`.
- **`Job.tags` vs `Job.description`** (`fetcher/models.py`) matters for classification: `tags` is short, reliable context (BA occupation names, HZDR's category heading like "Master theses / Compulsory internship") and is treated like the title; `description` is long free text with stricter rules.
- **Classifier** (`fetcher/classify.py`) returns tag dict or `None` (drop):
  - Type comes from title+tags; description is only a fallback for werkstudent/internship (never thesis). HiWi / "Studentische Hilfskraft" (also "… mit anschließender Abschlussarbeit"), Ausbildung, PhD, senior, school-pupil posts are excluded **on purpose** (user requirement) — this is why TU Dresden yields ~0 jobs and many Fraunhofer posts drop.
  - Field from title+tags; description-only evidence needs `MIN_DESC_HITS` distinct terms (AI/ML alone needs `MIN_AI_DESC_HITS` = 2 AI terms) and is blocked by `NON_TECH_TITLE`, which also stops tags from making a non-tech title tech. `IT` and `BI` are matched case-sensitively (`IT_WORD`, `BI_WORD`) to avoid false hits like "Co-Bi".
  - Fields: `ai`, `data`, `software`, `hardware` (Electrical / Embedded), `media` (Media & UX = Medieninformatik: UX/UI, web, games, XR, visual, motion and video design; title and tags only, not marketing or social media), `business` (Business IT = Wirtschaftsinformatik: IT consulting, SAP/ERP, IT governance/compliance, business processes) and `other`. Consulting, audit and governance titles count only when they name IT work; tax, strategy and plain consulting stay out. A new field must also go into `FIELD_LABELS` in `web/lib/types.ts` and the `subscribe_push` field list in `supabase/schema.sql` (applied to production before merge).
  - Global companies' postings (`"global"` in `job.cities`): fields come from title and tags only (their descriptions are marketing text), and the company's own name in the title ("SAP iXp Intern") is ignored.
  - When tuning keywords, re-check with the parametrized cases in `test_classify.py`.
- **`main.py`** pipeline: run sources (one failing source never stops the others; per-source status is saved) → strip "Company: " title prefixes → classify → dedupe by `job_id()` = sha1 of normalized title|company → `store.save()`. If every source fails, nothing is written.
  - `SOURCES` order matters: direct employer/institute sources come before aggregators, because a merged job's first link is its "Apply now" button.
  - **Links and merges are hardened** (security attack #1): `safe_link()` accepts only `https://` URLs on the hosts in `LINK_HOSTS` (per source; add the host when you add a source, or all its postings are skipped). When duplicates merge, the first (highest-priority) posting keeps its snippet, dates and language; later copies only fill empty fields.
  - **Source health alarm:** after saving, `health_problems()` flags sources that failed or returned 0 postings (unless the module sets `MAY_BE_EMPTY = True`). `main()` then returns 3, so the Action fails and GitHub emails the owner.
  - Errors and tracebacks go through `redact()`, which strips URL query strings. They may carry API keys, and the status is stored in the publicly readable `fetch_runs` table.
- **Employer career feeds** (Infineon/Eightfold, GlobalFoundries/Workday, Bosch/SmartRecruiters, Amazon) list every role without descriptions. Their sources fetch the full posting only when `classify.is_student_title()` matches, which keeps it to a handful of requests per run. Each strips the company's boilerplate intro so the snippet starts with the role. Workday search needs POST (`net.post_json`). The session asks for gzip only, because amazon.jobs answers the default zstd offer with a body urllib3 can't decode.
- **`store.py`** has two backends behind `get_store()`: `SupabaseStore` (plain `requests` against PostgREST: `previous()` pages through every row, `save(jobs, removed, …)` upserts with `on_conflict=id` + `resolution=merge-duplicates`, deletes `removed` by id and inserts a `fetch_runs` row) and `JsonFileStore` (same on the file). `COLUMNS` maps the camelCase job dict to snake_case columns — keep it, `schema.sql`, `web/lib/types.ts` and `JOB_SELECT` in `web/lib/useJobs.ts` in sync. Legacy JWT keys (`eyJ…`) also go in `Authorization`; new `sb_secret_`/`sb_publishable_` keys only in `apikey`.
- **Open jobs only** (`fetcher/availability.py`, pure, tested offline): `decide()` gives every link open/closed/unknown and every job a verdict. Sources default to a complete feed (listed = open, not listed while the source worked = closed); aggregators set `FEED = "partial"` and may define `check(url)`. A posting the source still lists (`raw_urls`) but that didn't become a job today (detail page timed out, reclassified) is unknown, not closed. `lastSeen` means "last confirmed open"; unconfirmed jobs stay `UNCONFIRMED_DAYS` (2), and closed links are dropped from every job that stays. A guard keeps a source's jobs and raises the alarm when the source's own closed links would remove at least `GUARD_MIN_REMOVALS` (3) and more than half of its jobs in one run; removals after the grace period are never blocked. To approve a real mass closure, run "Update jobs" with `accept_removals=<Source>` (env `ACCEPT_REMOVALS`). Per-source link counts go into `fetch_runs.sources[name].links`. The employer is authoritative: complete-feed links sort before aggregator links, and when a job's first (complete-feed) link closes, the job closes even if an aggregator still lists a copy. Employer closures are remembered: `decide(closed=…)` gets tombstones from the `closed_jobs` table (`store.closed()` / `save_closed()`, `"closedJobs"` in jobs.json); for `TOMBSTONE_DAYS` (30) an aggregator-only job with a tombstoned id is rejected, and a complete feed listing it again clears the tombstone. Hours and pay come only from the first (highest-priority) posting. New sources: set `FEED = "partial"` if the feed is capped or search-ranked, and then also add the source to `AGGREGATORS` in `web/lib/types.ts` (the Apply button says "View on …" for those).
- **German level** (`terms.extract_german`): `none` / `basic` / `fluent` only when the posting states it, never guessed; stored in `german_level` from the first (highest-priority) posting like hours and pay. The board's "German B2 is enough" filter (`?de=b2`) and language label use it; jobs past their `deadline` are hidden client-side. "Apply" names its target (`AGGREGATORS` in `web/lib/types.ts`; for `ATS` sources like SmartRecruiters and Greenhouse it names the company).
- **Cities:** each `Job` has `city` (a `CITIES` key, "" for remote-only). Arbeitsagentur and Fraunhofer search every city (30 km around Arbeitsagentur's), Arbeitnow matches the location text; the employer feeds GF, Bosch, HZDR and TU Dresden are Dresden only, Infineon and Amazon read every Dresden job plus student jobs for the global board; Berlin employers come from `greenhouse.py` and `smartrecruiters.py` (company lists in `COMPANIES`, complete feeds, links on the ATS host). SAP is in `smartrecruiters.py` (`GLOBAL`: every posting in Europe and Asia; its Dresden and Berlin jobs also show on those boards). Deloitte (`deloitte.py`, student category pages + JobPosting data) and PwC (`pwc.py`, Phenom search with embedded `phApp.ddo` JSON) are complete feeds over all of Germany; a multi-city posting goes on the first board city in `CITIES` order and its location lists every board city. KPMG has no readable job list; EY comes through the Arbeitsagentur. Every job also has `cities` (all board cities it names; same posting merged across cities unions them; `jobCities()` falls back to `city`), so a "Leipzig, Berlin" job shows on both boards and alerts for both. The board filters with `?city=` (`inCity()`): a city's board shows only jobs open in that city, and remote jobs have their own board (`?city=remote`, `BOARDS` in `web/lib/types.ts`); there is no "include remote" toggle any more. Each board other than Dresden has a static page (`app/[board]/page.tsx`: `/leipzig/`, `/chemnitz/`, `/berlin/`, `/global/`, `/remote/`, own title and link preview); `JobBoard` gets the page's board as `home`, keeps the board in the path and the other filters in the query, and a `?city=` link moves to the board's page.
- **All locations board** (`/all/`, key `all`, first in `BOARDS`): every job once (`inCity(job, "all")` and `on_board(job, "all")` are always true); no other-board suggestions. Dresden stays the home board (`/`).
- **Unicorns** on the global board: `greenhouse_global.py` (its own source "Greenhouse Global", so a failing unicorn board never leaves the Berlin Greenhouse companies' links unknown: Databricks, Stripe, Datadog, …), `lever.py` (Palantir) and `ashby.py` (Snowflake, Doctolib, …): one request per company, complete feeds, a 404 board skips only that company with a `::warning`; an oversized reply (`TooLarge`, never retried) fails the source instead. OpenAI and Anthropic are left out: their boards are 11–15 MB with no student roles. Place text without a country resolves through `regions.HUBS` only when it is a single hub name ("Dublin", "Bangkok based"); Snowflake's "CH-Zurich-…" form is read as ISO code + city. Lever, Ashby and Greenhouse Global are in `ATS` (web/lib/types.ts), so Apply names the company. Long place lists shorten to "… · +N more" (`main.short_location`).
- **Global companies board** (`/global/`, key `global` in `BOARDS`): student roles at NVIDIA, Intel, Micron, Adobe, Logitech, Samsung (`workday.py`, one source per entry in `TENANTS`, filtered to the tenant's intern/student job type read from the reply's `workerSubType` facet; tenants with `asia_only` (Samsung, NAB, Citi, MUFG, DBS, Mastercard, AIA, Manulife, Cisco, P&G, ABB, Microchip) instead read every posting in Vietnam, Singapore and Taiwan through the country facet), Infineon (Eightfold "Join as" student filter), SAP (`GLOBAL` in `smartrecruiters.py`, every posting paged) and Amazon (`is_intern[]` filter), in Europe and Asia only. `fetcher/regions.py` holds the country allowlist (EU/EEA, UK, Switzerland, Western Balkans; East, Southeast, South Asia and Israel) and `place()`, which turns a source's place text into "Zurich, Switzerland" or None (unclear, "Remote", "N Locations" and two-letter state codes never guess a country). A global job gets `cities` = its board cities (a SAP Dresden job: `["dresden", "global"]`) plus `"global"`, and `location` = only its allowlisted places joined by " · " (merged copies add theirs).  TSMC's careers site sits behind a Cloudflare bot challenge, so it isn't a source.
- **Changing `norm_title` / `norm_company` changes job IDs**, which resets `firstSeen` ("New" badges) and orphans users' browser bookmarks.
- The HTTP helper module is `fetcher/net.py`, deliberately not `http.py`: running `python fetcher/main.py` puts `fetcher/` on `sys.path`, and a local `http.py` shadows the stdlib and breaks `requests`.

## Web architecture

- **Next.js 16** — read `web/AGENTS.md`: APIs differ from older versions; check `web/node_modules/next/dist/docs/` before using framework features.
- `output: "export"` (static only). `cacheComponents` / `partialPrefetching` (PPR) **cannot** be enabled with export — the build fails. No server features (route handlers, server actions, rewrites, image optimization).
- Optional `basePath` from `NEXT_BASE_PATH` (unused on Vercel) is re-exposed as `NEXT_PUBLIC_BASE_PATH` for the `jobs.json` fallback URL. `trailingSlash: true` so `/saved/` exports as `saved/index.html`.
- `lib/useJobs.ts` loads data client-side once and caches it module-wide: from Supabase REST (jobs + latest `fetch_runs` row, aliased to camelCase in `JOB_SELECT`) when the `NEXT_PUBLIC_SUPABASE_*` vars are set, else `jobs.json`. All job rendering is client-only, so there are no SSR date/locale mismatches.
- **Filters** (`lib/filters.ts` + `components/JobBoard.tsx`): component state is the source of truth and is mirrored to the URL after 250 ms via `router.replace`; external URL changes (back/forward) flow back through the `seenParams`/`pushed` render-time check. Don't derive filters directly from `useSearchParams` on each click — fast consecutive clicks lose updates. `JobBoard` uses `useSearchParams`, so it must stay inside the `<Suspense>` in `app/page.tsx` or the export build fails.
- **Bookmarks** (`lib/useBookmarks.ts`): `useSyncExternalStore` over localStorage (all access in try/catch), storing whole `Job` objects so the Saved page can show jobs that vanished from the data ("No longer listed").
- **Application tracker** (`lib/useApplications.ts`, `lib/tracker.ts`, `Tracker.tsx`): same localStorage pattern (`dsj:applications:v1`, id → `{status, date, next?, note?}`; status null = not applied yet), edited in the open job once it's saved. The Saved page groups jobs by status and lists "To do" (`todo()`: next steps, follow up after 14 days without an answer, deadlines within 7 days). "Add a job from another site" (`AddJob.tsx`) stores an `own-…` job among the bookmarks: https links only, never "Closed", and only `own` is counted in analytics. After Apply the job asks "Did you apply?".
- **Accounts (optional)**: Google sign-in through Supabase Auth (`@supabase/auth-js`, loaded only for students who sign in), `lib/account.ts` + `/account/`, on only when `NEXT_PUBLIC_AUTH_URL` is set. localStorage stays what the pages read; signed in, saved jobs, applications, skills and interests are three-way merged (`lib/sync.ts`, `internstack-sync` holds the last common version) with the student's own rows in `user_items` (RLS, 600 rows, 16 KB each; `delete_account()`). Signing out clears them from the device. **Recommended for you** on the Saved page: `recommend()` in `lib/match.ts`, works without an account.
- **Saved searches** (`lib/useSavedSearches.ts`, `dsj:searches:v1`, max 10): the filters as a query string plus the newest `firstSeen` when last opened; the Saved page counts "N new" with `applyFilters`. **Calendar**: `lib/ics.ts` builds a deadline .ics in the browser.
- **Job alerts (web push)**: `lib/push.ts` + `components/AlertButton.tsx` + `public/sw.js`. The browser subscription is stored through the `subscribe_push` / `unsubscribe_push` database functions (anon can't touch `push_subscriptions` directly; the functions validate the push host, keys, board, types and fields). The daily fetch sends at most one notification per subscription and day for jobs first seen today (`fetcher/push.py`, production only via the `VAPID_PRIVATE_KEY` secret; the public key is `NEXT_PUBLIC_VAPID_PUBLIC_KEY`). Alerts cover board + types + fields, not search text. A new sign-up must receive an "Alerts are on" push before it counts (`confirmed`); rows that fail any send are deleted (Kevin, 2026-11-03).
- **Dark mode**: Tailwind v4 `@custom-variant dark` on the `.dark` class; an inline script in `app/layout.tsx` sets it before paint (`suppressHydrationWarning` on `<html>`), and `ThemeToggle` stores the choice under `dsj:theme`.
- **Design tokens**: colors are CSS variables in `app/globals.css` (`--c-*`, overridden under `.dark`) exposed as Tailwind colors (`bg-canvas`, `text-ink`, `text-muted`, `border-rule`, `bg-btn`, `text-orange-text`, …). Use those instead of raw palette classes. `orange` is decoration only (it fails text contrast); use `orange-text` for orange text. Fonts: Schibsted Grotesk (`font-sans`) and Instrument Serif italic (`font-serif`, accent words only).
- **Board layout** (`JobBoard.tsx`, `FilterBar.tsx`, `JobRow.tsx`): search + location select on top, then two buttons, "Find my matches" and "Filters" (one panel: interest, type, options, company (`track("company_chip")`), "Save search"; `FilterBar.tsx`), then the list, 25 jobs at a time ("Show 25 more"). From `lg` (64rem) the open job shows in a sticky pane beside the list (`JobDetail`, the first job by default); below that it opens under its row, and the panel is a bottom sheet.
- **Matching** (`lib/match.ts`): the fetcher reads the skills a posting names from its full text (`terms.SKILLS` → `jobs.skills`; the snippet cuts most of them off). "Find my matches" (`Welcome.tsx`: type, field, skills, place) keeps the student's skills in `dsj:skills:v1` (never sent). `sort: "match"` is the default: named skills first, then focus on the chosen fields, then newest; without skills and fields it equals "newest". Up to 10 jobs show as "Best matches for you", each row says why ("✓ Python, SQL").
- **Search** (`lib/search.ts`): whole-word matching on umlaut-folded text plus `SYNONYMS` groups (a group with `field` also returns jobs tagged with it, so "machine learning" ⊇ the AI/ML filter), and Fuse for typos on queries longer than 3 characters.
- **Interests** (`lib/interests.ts`, `dsj:interests:v1`): the field filter is the first row ("Interest", always visible, with counts). The student's own choice is remembered and applied on a plain board link; a link with any query string is shown exactly as sent and never changes the stored choice.
- **Company filter** `?company=` (exact employer name, from "All jobs at …" in the job panel) shows "N jobs at X" plus links to the other boards that have its jobs. **First-visit setup** (`components/Welcome.tsx`, `dsj:welcome:v1`): 4 skippable taps (type, field, skills, place) on a plain first visit, then the alert offer; answers are normal filters but aren't counted in analytics; a city on another board resumes at the alert step there. **Install offer** (`components/InstallOffer.tsx`, `lib/install.ts`, `dsj:install:v1`): after a save or on a return visit; Chrome's prompt or the iPhone two taps; Not now = 30 days. **Hidden jobs** (`lib/useHidden.ts`, `dsj:hidden:v1`, id → day, max 500): "Not for me" hides a job from the list with Undo; "N hidden jobs · Show" brings them back; saving a job un-hides it.
- The open job on the board is `Filters.job` (`?job=` in the URL); it isn't a filter, so `applyFilters` and `activeFilterCount` ignore it.
- **Content-Security-Policy:** `npm run build` = `next build` + `scripts/csp.mjs`, which writes a per-page meta CSP (hashes of the inline scripts, `connect-src` = self + Supabase + Umami gateway). New external hosts (APIs, fonts, images) must be added there, or the browser blocks them. Never add `'unsafe-inline'` to `script-src`.
- **Analytics** (`lib/analytics.ts`): Umami Cloud, tracker pinned in `public/vendor/umami.js` (read a new version before replacing it), cookieless, on only when `NEXT_PUBLIC_UMAMI_WEBSITE_ID` is set (Vercel Production only). Send events through `track()`, never free text, search terms or job ids; filter events come from the tested `filterEvents()`. A new event or counted value must also go into the "Usage statistics" section of the privacy page.
- The footer links to arbeitnow.com because Arbeitnow's API terms ask for a backlink — keep it.

## Team (project agents in `.claude/agents/`)

The user calls these by name; start them only when asked or when `/feature` or `/release` runs.

- **Tech lead and project manager: the main Claude session.**
  - Acts as an architect and tech lead with 10+ years of big-tech experience.
  - Decides what is technically necessary and how and when things get built.
  - Briefs the agents, checks their output against the code, implements, and commits.
- **Mia (`mia`): senior full-stack engineer**, managed entirely by the tech lead.
  - Builds across `web/`, `fetcher/`, `supabase/` and the workflows, in her own git worktree on her own branch.
  - Commits only on her branch. Never pushes, merges, changes settings or touches production. The tech lead integrates, pushes and opens the PR.
- **Otto (`otto`): senior product owner.**
  - Says what he wants for students and why, as user stories with acceptance criteria.
  - May only edit `docs/backlog.md`.
- **Iris (`iris`): UI/UX expert** (master's in design, 15 years).
  - Analyses the real page when asked and discusses proposals with the tech lead, who decides what gets implemented.
  - Doesn't edit code.
- **Kevin (`kevin`): ethical hacker (red team).**
  - Attacks our own system (production read-only; write attempts only as anon, which must be refused) and reports findings with proof.
  - Run with `/hackerattack [focus]` once per sprint before the release, and before logins or new secrets: Kevin attacks → the tech lead triages → the review team fixes and verifies against his proof. Kevin isn't part of code or release review. Results go to `docs/security.md`.
- **Review team: staff engineers.**
  - `code-reviewer` is read-only and covers bugs, security and code quality in existing code, never missing features.
  - `review-fixer` applies confirmed findings.

**End of every sprint:** the review team removes dead code before the release (`docs/workflow.md`).

**Flow** (production only since 2026-11-17): Otto states the want → the tech lead designs and builds → the review team reviews (the author never approves their own change), Kevin attacks once per sprint, dead-code sweep at sprint end → PR into `main` with CI green → merge (merge commit, never squash) → production fetch and check. Details in `docs/workflow.md`.

New agent files only load as agent types after a session restart. Until then, run them as general-purpose agents told to follow their file.
