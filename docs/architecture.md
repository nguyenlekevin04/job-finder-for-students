# Architecture

internstack is a job board for student roles (Werkstudent, internship, thesis) in AI, data and computer science around Dresden. This document describes how the system is built and why. For day-to-day commands see `CLAUDE.md`; for the team process see `docs/workflow.md`.

Last updated: 2026-10-30 (after sprint 3).

Architecture style in one line: a **3-tier** system (static site → read-only REST → Postgres) whose only custom backend is a **modular monolith** (the fetcher), with managed services for hosting, data and CI. Not microservices. `docs/architecture-styles.md` explains the three styles and why.

## 1. System overview

```mermaid
flowchart LR
  subgraph Sources["Job sources (third party)"]
    E["Employers & institutes<br/>Infineon, GlobalFoundries, Bosch, Amazon, SAP,<br/>NVIDIA, Intel, Micron, Samsung,<br/>unicorns on Greenhouse, Lever, Ashby,<br/>Fraunhofer, HZDR, TU Dresden"]
    A["Aggregators<br/>Arbeitsagentur, Arbeitnow"]
  end
  subgraph GH["GitHub Actions"]
    F["fetcher/ (Python)<br/>daily 05:00 UTC"]
    CI["CI on every PR<br/>pytest · lint · tsc · vitest · Playwright"]
  end
  subgraph SB["Supabase (Postgres + PostgREST)"]
    P[("production<br/>jobs, fetch_runs")]
  end
  subgraph V["Vercel (static CDN)"]
    PROD["internstack.vercel.app<br/>(main)"]
    PREV["PR previews, not part of the flow<br/>(login, noindex)"]
  end
  R["Render, dresden-jobs.vercel.app (legacy)<br/>forward to internstack.vercel.app"]
  U(("Student's browser"))

  E & A --> F
  F -- "service-role key, writes" --> P
  U -- "HTML/JS" --> PROD
  U -- "read-only REST, publishable key" --> P
  R -. redirect .-> PROD
```

Three properties define the design:
- **Static site, no server.** Next.js is exported to static files and served from Vercel's CDN. All job rendering happens in the browser, which reads the data directly from Supabase with a public, read-only key.
- **One writer.** Only the fetcher writes to the database, once a day, from a GitHub Action holding the service-role key. Nothing a visitor does can change shared data.
- **Free tiers only.** Vercel Hobby, Supabase Free (one project in use), GitHub Actions. `docs/capacity.md` shows this holds for 5,000 users at today's size.

## 2. Components

| Component | Where | Responsibility |
|---|---|---|
| Fetcher | `fetcher/` | Pull postings from 9 sources, classify, merge duplicates, decide which jobs are still open, save |
| Database | Supabase (`supabase/schema.sql`) | Two tables, RLS: anyone reads, only the service role writes |
| Website | `web/` (Next.js 16 static export) | Board, filters, saved jobs, legal pages; all client-side |
| CI/CD | `.github/workflows/`, Vercel Git integration | Tests on every PR; daily fetch; deploys on push |
| Legacy forward | `render.yaml`, `web/lib/legacyHost.ts` | Old addresses (Render, dresden-jobs.vercel.app) forward to internstack.vercel.app, carrying every `dsj:` key (remove after 2027-03-31). **The import trusts referrers from both old names: `dresden-jobs.vercel.app` and `dresden-student-jobs.onrender.com` must stay attached to our accounts until the import code is removed; never release either name before that** (docs/security.md, attack #6) |

### 2.1 Fetcher pipeline (`fetcher/main.py`)

```mermaid
flowchart TD
  A["run_sources()<br/>each source isolated; failures recorded"] --> B["build_jobs()<br/>safe_link · classify · terms · dedupe/merge"]
  B --> C["decide()<br/>availability.py: open / closed / unknown / moved"]
  C --> D["store.save(jobs, removed)"]
  D --> E["health_problems() → exit 3 alarm"]
  P["store.previous()"] --> C
```

1. **Sources** (`fetcher/sources/*.py`). Each module exposes `NAME` and `fetch()`; parsing is split into pure `parse*()` functions tested offline against `fetcher/tests/fixtures/`. Order in `SOURCES` matters: employers and institutes first, aggregators last, because the first link of a merged job is its "Apply now" button.
   - Employer feeds (Eightfold, Workday, SmartRecruiters, amazon.jobs) list every role; full postings are fetched only for student-looking titles.
   - Employer and institute feeds raise at their page cap instead of truncating, and fail when they end more than 2 postings (`FEED_SLACK`) short of their reported total, so a cut-off list can never look like closed jobs. Aggregators (partial feeds) simply stop at their cap; their missing postings are checked one by one instead.
2. **Links** (`safe_link`, `LINK_HOSTS`). Only `https://` URLs on each source's known host are accepted. A posting with any other link is skipped and counted; any rejection raises the alarm.
3. **Classification** (`classify.py`). Type (Werkstudent/internship/thesis) from title and tags; field (AI/ML, data, software, embedded, other CS) from title and tags, with strict rules for description-only evidence. HiWi, Ausbildung, PhD and senior roles are excluded on purpose.
4. **Terms** (`terms.py`). Hours per week and pay, extracted only when a posting states them; never guessed. Full-time boilerplate, office hours, breaks and overtime are ignored.
5. **Dedupe and merge.** `job_id()` = the first 12 hex characters of the sha1 of normalized title and company. The first (highest-priority) posting keeps title, snippet, dates, language, hours and pay; later copies add their link and their field tags, and fill an empty snippet or posting date. Arbeitsagentur's cut-off GlobalFoundries titles merge into the employer's job (`truncated_twin`).
6. **Availability** (`availability.py`, pure). See section 4.
7. **Save** (`store.py`). `SupabaseStore` upserts by id, deletes closed ids and writes a `fetch_runs` row. Without Supabase variables, `JsonFileStore` writes `web/public/jobs.json` for local development.
8. **Health alarm.** A source that failed, returned nothing (unless it sets `MAY_BE_EMPTY`, today only Amazon; disabled sources are skipped), had links rejected, lost all of its 2+ jobs (`EMPTIED_MIN_JOBS`), or tripped the removal guard makes the run exit with code 3; GitHub emails the owner.

### 2.2 Website (`web/`)

```mermaid
flowchart LR
  L["app/layout.tsx<br/>header, footer, theme, STAGING banner, forward script"] --> B["app/page.tsx → JobBoard"]
  L --> S["app/saved → SavedJobs"]
  L --> G["app/imprint, app/privacy"]
  B --> J["lib/useJobs<br/>Supabase REST or jobs.json, cached"]
  S --> J
  B --> FL["lib/filters<br/>state ↔ URL"]
  B --> LV["lib/useLastVisit<br/>localStorage"]
  B & S --> BK["lib/useBookmarks<br/>localStorage"]
```

- **Static export** (`output: "export"`, `trailingSlash: true`). No server features: no route handlers, server actions, rewrites or image optimisation.
- **Data:** `useJobs` loads the job list and the latest `fetch_runs` row once per page load and caches it module-wide. `NEXT_PUBLIC_*` values are inlined at build time, so a changed setting needs a redeploy.
- **State lives in the URL** (`lib/filters.ts`): the board in the path (`/berlin/`, `/global/`, `/remote/`, `/all/` = every job; old `city` links redirect), `q` (search), `type`, `field`, `en` (English-friendly), `de` (German B2 is enough), `new` (fresh this week), `hours`, `since`, `sort`, `company` (one employer) and the open job (`job`). Component state is the source of truth and is mirrored to the URL after 250 ms.
- **State in the browser only** (no accounts, no cookies): bookmarks (`dsj:bookmarks:v1`, whole job objects so closed jobs still show), application status (`dsj:applications:v1`), saved searches (`dsj:searches:v1`), hidden jobs (`dsj:hidden:v1`), theme (`dsj:theme`), last visit (`dsj:lastVisit`: newest job seen and visit times; a new visit starts after 30 minutes without a page load).
- **Design system:** CSS variables in `app/globals.css` exposed as Tailwind tokens; dark mode via a `.dark` class set before paint.
- **Usage counts** (`lib/analytics.ts`): Umami Cloud, cookieless, tracker served from our own pinned copy, loaded only when `NEXT_PUBLIC_UMAMI_WEBSITE_ID` is set at build time (Vercel Production only, so PR previews and local builds send nothing). Page views without query strings or hashes, Do Not Track respected. Events: `filter` (which filter was turned on, via `filterEvents()`; a search counts as `search`, never its text) and `apply` (the link's source). No job ids or free text are ever sent.
- **Legal pages:** operator name, address and email come from Vercel environment variables (`NEXT_PUBLIC_OPERATOR_*`), never from the repo. The pages are noindex.

## 3. Data model (`supabase/schema.sql`)

**`jobs`**, one row per job (camelCase in the app, snake_case in the database; `COLUMNS` in `store.py`, `types.ts` and `JOB_SELECT` in `useJobs.ts` must stay in sync):

| Column | Meaning |
|---|---|
| `id` | first 12 hex characters of the sha1 of normalized title and company; changing the normalisation changes ids (resets "New" and orphans bookmarks) |
| `title`, `company`, `location`, `remote` | from the first posting |
| `type`, `types`, `fields`, `english_friendly` | classification |
| `posted_at`, `deadline` | as stated by the source |
| `first_seen` | first day the job appeared ("New" badge, "new since your last visit") |
| `last_seen` | last day the job was **confirmed open** |
| `links` | JSON list of `{source, url}`; the first is "Apply now" |
| `snippet` | up to 700 characters of the description |
| `hours_min`, `hours_max`, `pay_amount`, `pay_unit` | only when the posting states them |
| `city` | the board's city (`dresden`, `leipzig`, `chemnitz`, `berlin`), `global` for a global company's job outside those cities; empty for remote-only postings |
| `cities` | every board the job is on, primary first (a job open in Leipzig and Berlin is on both boards; a global company's Dresden job has `dresden` and `global`); empty in rows saved before 2026-11-06, which means just `city` |
| `german_level` | `none` / `basic` (B1–B2) / `fluent` (C1+), only when the posting states it (`terms.extract_german`) |

**`fetch_runs`**: one row per daily run with the job count and per-source status (`ok`, `count`, `error`, `skipped`, `rejected`, `links: {open, closed, unknown, moved}`). It is public, so errors pass through `redact()`, which strips URL query strings.

**`closed_jobs`**: tombstones `(id, closed_on)` of jobs their employer closed. For 30 days a job with that id that only aggregators list is rejected; a complete feed listing it again clears it. Not readable by the public (RLS on, no policy). If the table is missing, the fetcher warns and runs without it.

**Access:** row-level security on every table. `anon` and `authenticated` may only `select`; insert, update and delete are revoked. The fetcher uses the service-role key, which bypasses RLS.

## 4. Availability: showing only open jobs (`fetcher/availability.py`)

Every link of every job gets a state, then every job a verdict.

| Situation | Link state |
|---|---|
| Listed today, complete feed (employer, institute) | open |
| Listed today, aggregator (`FEED = "partial"`) | open, unless its own check says closed |
| Not listed, but the URL now belongs to another job | closed (moved) |
| Not listed, but still in the raw feed (not classified today) | unknown |
| Not listed, source failed or skipped | unknown |
| Not listed, aggregator | its check: Arbeitsagentur detail API, Arbeitnow page status; both map 200 to open and 404/410 to closed, anything else to unknown |
| Not listed, complete feed that worked | closed |

**Verdict:** any open link keeps the job (`last_seen` = today). The employer is authoritative: if a job's first link is from a complete feed and closed, the job closes even if an aggregator still lists a copy. All links closed removes the job. A link that now belongs to another of today's jobs (a renamed title, a copy merged into its employer posting) is **moved**: it removes its old job like a closed link, but isn't counted as a closure by the guard or in `fetch_runs` link stats (`open` / `closed` / `unknown` / `moved`). Otherwise the job is unconfirmed and stays for 2 days after it was last confirmed open. An employer closure is remembered for 30 days (`closed_jobs`), so a job-board copy with the same title can't come back as "New".

**Guard:** if a source's own closed links would remove at least 3 and more than half of its jobs in one run, those jobs stay and the alarm fires. A real mass closure is approved once by running "Update jobs" with `accept_removals=<Source>`. A source losing all of its jobs in one run also raises the alarm when it had at least `EMPTIED_MIN_JOBS` (2); losing a single job is ordinary.

## 5. Environments and delivery

| | Development | Production |
|---|---|---|
| Code | feature branch | `main` branch |
| Site | `npm run dev` / local build | internstack.vercel.app |
| Database | `web/public/jobs.json` (or the project in `web/.env.local`) | production Supabase |
| Who writes data | developer's local fetch (never production) | **only** the scheduled/dispatched Action with `ALLOW_PRODUCTION_WRITE=1` |

There is no staging environment (production only since 2026-11-17). Vercel still builds a preview per PR (login, noindex, STAGING banner via `NEXT_PUBLIC_DEPLOY_ENV`, reading whatever Supabase project the Preview environment points at), but previews aren't part of the flow.

**Flow:** feature branch → review team (the author never approves their own change) → PR into `main` with CI green → merge commit (never squash) → production fetch and check. `main` is protected: a PR with "Fetcher tests" and "Website checks" green, admins included, no force-push.

**Guards that don't rely on discipline:**
- `main.py` refuses to write to the production project without `ALLOW_PRODUCTION_WRITE`, so local runs can't touch production.
- Schema changes go into production via the Supabase MCP before the merge.

**CI** (`ci.yml`): pytest; web lint, type-check, vitest, and Playwright smoke tests against a static build with fixture data. Actions are pinned to commit SHAs; Python dependencies install from a hashed lock (`fetcher/requirements.lock`).

**Daily fetch** (`update-jobs.yml`): runs the tests, then fetches into the production database. The staging Supabase project and `STAGING_*` secrets are no longer used.

**Rollback:** the site rolls back instantly in Vercel by promoting the previous deployment; the fetcher by reverting the merge. Schema changes are additive and nullable, so old code keeps working.

## 6. Security model

- **No secrets in the browser.** The site only holds the publishable key; RLS limits it to reading.
- **Third-party data is untrusted.** Links pass `safe_link`; text is rendered by React (no HTML injection); the highest-priority source wins merges, so an aggregator copy can't change an employer's text, dates, hours, pay or "Apply now" link (it can only add a link and field tags).
- **Headers** (`web/vercel.json`): `Content-Security-Policy` with `frame-ancestors 'none'`, `base-uri`, `object-src`, `form-action`; `X-Frame-Options: DENY`; `nosniff`; strict referrer policy. HSTS comes from Vercel.
- **Strict script policy per page** (`web/scripts/csp.mjs`, runs after `next build`): every exported page gets a `<meta http-equiv="Content-Security-Policy">` with `script-src 'self'` plus a sha256 hash of each inline script on that page (Next.js inlines different ones per page), and `connect-src` limited to us, the build's Supabase origin and, with analytics on, `gateway.umami.is`. An injected script can't run and can't send data elsewhere. The e2e tests build the same way, so a blocked script fails CI.
- **Supply chain:** SHA-pinned actions, hashed Python lock checked by `pip-audit` in CI, `npm audit` clean, PRs from forks get no secrets.
- **Privacy:** no accounts, no cookies, no cross-site tracking. Browser storage stays on the device; the privacy page lists every key. No third-party code runs on the site: the Umami tracker is a pinned copy served from our own origin (`web/public/vendor/umami.js`), on in production only, and only sends anonymous totals to Umami; the privacy page shows its section only when it's on.
- **Red team:** Kevin attacks once per sprint, read-only against production (anonymous write attempts must be refused; he never writes real data); results in `docs/security.md`.

## 7. Key decisions

| Decision | Why | Revisit when |
|---|---|---|
| Static export + client-side data | Free, fast from the CDN, nothing to run or patch | Logins (sessions need a server for HttpOnly cookies) |
| Supabase REST with the public key | No backend to write; RLS enforces read-only | Egress > 2.5 GB/month or 100+ jobs → serve the list from the CDN (`docs/capacity.md`) |
| Daily batch fetch in GitHub Actions | Sources change slowly; one writer keeps the model simple | Students need fresher data |
| Employer feeds before aggregators | The employer's posting is the source of truth for links, text, pay and closure | — |
| Only open jobs, with a guard | Stale jobs waste students' time; a broken source must never wipe the board | — |
| No accounts | Browser bookmarks cover the need; accounts add GDPR, security and support cost | Students ask for cross-device sync (preconditions in `docs/backlog.md`) |
| Vercel over Render | Free previews per branch/PR and 100 GB bandwidth vs 5 GB | Commercial use (Hobby is non-commercial) |
| Umami Cloud for usage counts | Cookieless and free (Hobby, ~100k events/month), counts custom events; Vercel Analytics counts events only on Pro, GoatCounter is free only for non-commercial use | Above the free limit, or once the site is commercial (Umami's paid plan or self-hosting) |
| Production only, no staging | Solo devs; CI, review and the `ALLOW_PRODUCTION_WRITE` guard protect production | The team grows |

## 8. Known limits

- **Employer closures aren't remembered:** an exact-title aggregator copy can reappear the next day as its own job (backlog, needs a tombstone table).
- **Moved links count as closures** in the guard wording and stats (backlog).
- **Every visit queries Supabase:** fine at today's size; the CDN switch point is in `docs/capacity.md`.
- **Free plans:** no Supabase backups (the data is rebuilt daily), projects pause after 7 days without writes (the daily fetch prevents it), Vercel Hobby is non-commercial.
- **Render forward** is temporary and goes after 2027-01-31.

## Accounts (optional sign-in)

Sign-in exists only where `NEXT_PUBLIC_AUTH_URL` (the Supabase project's address) is set at build time. Everything works without an account.

- **Sign-in:** Supabase Auth with Google, PKCE flow, back to `/account/`. No passwords and no emails of our own.
- **Data:** `user_items`, one row per saved job, application, the skills and the interests. Row level security limits every request to the caller's own rows; `anon` has no access. A trigger caps an account at 600 rows of 16 KB and stops all account writes once the table reaches 200 MB, so the job list keeps its space.
- **Sync:** the pages keep reading localStorage. `lib/sync.ts` merges device, account and the last common version, so deletions travel too and conflicting notes are joined, never dropped.
- **Leaving:** signing out clears the data from the device; `delete_account()` removes the user and, by cascade, every row.

Setup, once, by the owner:

1. Supabase, Authentication, first: turn the Email provider **off**. Keep phone, anonymous sign-ins, manual linking and "Skip nonce checks" off too.
2. Google Cloud: OAuth client of type "Web application" with the redirect address `https://<project>.supabase.co/auth/v1/callback`, only the default scopes (email, profile); publish the consent screen.
3. Supabase: enable Google with that client's id and secret (the secret goes nowhere else: not to Vercel, not into the repo). Leave new sign-ups allowed. Set the site URL to `https://internstack.vercel.app` and allow only `https://internstack.vercel.app/account/` as a redirect address.
4. Check `<project>/auth/v1/settings`: only `google` may be true.
5. Vercel, **Production only**: `NEXT_PUBLIC_AUTH_URL` = the Supabase address, then ship any change under `web/` (Vercel's `ignoreCommand` cancels a redeploy of the same commit). Sign in once, save a job, delete the account.
