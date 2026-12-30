# Security log

Results of `/hackerattack` runs (Kevin, `.claude/agents/kevin.md`). Newest first. Each entry: scope, findings with severity and status, and what held.

## 2026-12-30: attack #7, accounts (before launch)

**Scope:** Google sign-in, `user_items`, `delete_account()`, the sync and the setup steps. The database part was on production with no users; sign-in itself was still switched off.

**Verdict:** nothing critical or high. No access to another student's rows, no session theft, no script through a synced row.

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Medium | Email sign-up is open on production (known since attack #1), and signed-in users now have a table to write to | Fixed 2026-12-30: Email provider off, only Google on |
| 2 | Medium | One account could bloat the shared 500 MB database by rewriting its rows | Fixed: account writes stop at 200 MB in total |
| 3 | Medium | On a shared computer, a note edited after a session ran out moved into the next student's account | Fixed: everything about jobs the first account knew is dropped |
| 4 | Low | After deleting an account, the next student to sign in got the copy left on the device | Fixed: the deletion asks whether to clear the device |
| 5 | Low | Visiting through an old address brought deleted bookmarks back | Fixed: one import per old address |
| 6 | Low | One oversized job or half an emoji blocked all syncing | Fixed: title and company are cut, big items are skipped, broken characters dropped |
| 7 | Info | Broken optional fields in a synced job; incomplete setup steps; the row limit revealed whether an account was full | Fixed |

**Accepted:**
- Jobs a student saves without signing in belong to the browser, so they move into the next account that signs in there (the sign-in page says so).
- One account that keeps rewriting its rows can reach the 200 MB ceiling and pause syncing for everyone; the job board and what students have on their devices aren't affected. Recovery: delete that user in Supabase, then run `vacuum full public.user_items`. A per-account write limit comes if it ever happens.
- After a failed account deletion, a job removed next can come back once. Restoring the sync marker instead could empty the device if the deletion did go through and only its answer was lost.

**Not tested:** the real Google flow, `delete_account()` with a real user, autovacuum on production.

## 2026-12-03: attack #6, global companies + internstack rename

**Scope:** `git log origin/main..HEAD` on `feat/global-companies`: `web/lib/legacyHost.ts` (forward + `dsj:` import), Workday/Amazon/Infineon/SmartRecruiters global sources, `fetcher/regions.py`, `global`/`all` boards, company chips, `subscribe_push` boards, CSP after the rename. Local build + a Node harness of the exact `moveScript`; production only read with GET.

**Verdict:** no exploitable bug in the code. The risk is the domains the import trusts.

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | High (blocks merge until checked) | `https://internstack.vercel.app/` answered `404 x-vercel-error: DEPLOYMENT_NOT_FOUND` on 2026-12-03. If that name isn't already attached to our Vercel project, anyone can claim it, and after the merge both old origins send every returning visitor's whole `dsj:` localStorage (bookmarks, application statuses, saved searches) to it in the URL hash | Open: attach the domain to our project and check that it serves our build before merging |
| 2 | Medium | The import trusts any page whose `document.referrer` starts with an old origin, and accepts bookmarks with links to **any** https host. If `dresden-student-jobs.onrender.com` or `dresden-jobs.vercel.app` is released while the import is still live, whoever claims the name can plant phishing "Apply" links, saved searches and hidden jobs in a visitor's storage with one link | Accepted, documented (docs/architecture.md, `legacyHost.ts`): both old names stay attached to our accounts until the import is removed (planned after 2027-03-31); never release either name while the import is live |
| 3 | Low | Company chips on `/all/` list every company with no cap, including free text from aggregators (lookalike names, bidi control characters). `regions.place()` passes U+202E and has no length cap on the city part | Fixed: `clean_text` and `main.one_line` drop U+202A–202E and U+2066–2069 from titles, companies and locations; locations are capped at 200 characters (`MAX_LOCATION`); the chips show the 20 largest companies |

**Tried and held:**
- **Referrer gate:** an empty referrer and a lookalike (`https://dresden-jobs.vercel.app.evil.com/`) imported nothing.
- **Import filters:** the theme `<img>`, non-`dsj:` keys, `javascript:` bookmark links and `__proto__` were rejected. Existing keys and bookmarks were never overwritten.
- **Forward target:** the forward keeps the fixed new origin with the path appended, so it can't be used as an open redirect.
- **Links:** `safe_link` rejected `javascript:`/`data:` URLs and the `host.evil.com`, `@evil` and `\\@` tricks for the new Workday and Amazon hosts.
- **CSP:** every exported page has hash-only `script-src`, including the `moveScript` hash. No unhashed inline script and no `unsafe-inline`.
- **`subscribe_push`:** the board list is a fixed allow-list with a matching table check, and `on_board` handles `all`/`global`. Company chips send only the event name `company_chip`.

**Not tested:** who owns the Vercel/Render names (needs account access), real-browser referrer behaviour, the production DB (`subscribe_push` change not applied yet).

**Cleanup:** none, no writes sent.

## 2026-11-17: attack #5, production-only sprint

**Scope:** `git log origin/main..HEAD` (2 commits): first-visit setup (`Welcome.tsx`), install offer (`install.ts`, `InstallOffer.tsx`), `prefs.ts` localStorage flags, the fair-pay guide (`/guide/#pay`), `net.py` backoff + JSON retry, `store.last_status()` and the one-off-failure alarm change (`health_problems`). Plus the open items from attack #4 (anon writes, `net.py` size cap). Production attacked read-only; anon writes attempted and expected to be refused.

**Verdict:** nothing new is exploitable. The database held completely; `net.py` still has no body-size or total-time bound (attack #4 item, still open) and the new backoff adds a negative-`Retry-After` crash path.

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Low | `net._backoff` passes the server's `Retry-After` through `min(float(...), 30.0)` with no lower bound, so a hostile upstream answering a BUSY status (429/502/503/504) with `Retry-After: -1` (or `nan`) makes `time.sleep()` raise `ValueError`, which `_request` does not catch (only `requests.RequestException`): that one source's fetch dies. Other sources and the run continue | Open: clamp to `max(0.0, min(..., 30.0))` and ignore non-finite values |
| 2 | Low | `net.py` reads every response body fully into memory (`res.text`, `res.json()`) with no `Content-Length`/stream cap, and `requests`' `timeout` bounds only inter-byte gaps, not total time. A compromised or MITM'd feed (Arbeitnow/Arbeitsagentur/an ATS) can exhaust the runner's memory with a giant body or slow-drip the daily Action toward its 20-minute cap | Open (restated from attack #4 #0): stream with a size cap and a wall-clock deadline per source. Not anon-reachable |

**Tried and held:**
- **Database (production, publishable key `sb_publishable_oCzSo…`):** anon INSERT/UPDATE/DELETE on `jobs`, INSERT on `fetch_runs`, INSERT on `closed_jobs`, INSERT on `push_subscriptions` all refused (401 / `42501 permission denied`). `closed_jobs` and `push_subscriptions` are unreadable (401). `jobs`/`fetch_runs` read-only as intended; `select=*` exposes no hidden column.
- **Alarm influence:** `store.last_status()` reads the newest public `fetch_runs` row, but anon cannot write `fetch_runs`, so no one can forge a prior-run status to suppress or trigger the source-failure alarm. The row is service-role only.
- **`subscribe_push` validation:** an off-list endpoint (`https://evil.example.com/…`), short keys, a quoted/`drop` board, and an off-list field were each rejected (`P0001`) before any insert; `unsubscribe_push` with a bogus endpoint is a no-op (204). `save_closed` is not exposed to anon (PGRST202).
- **Web:** `Welcome`/`InstallOffer` send only the event names `welcome_done`/`welcome_skip`/`install_offer` to Umami — the student's type/field/city answers go to filters, never to analytics. localStorage flags (`dsj:welcome:v1`, `dsj:install:v1`) are self-only and `within()` validates the date format; tampering only re-shows or hides the student's own card. `/guide/#pay` is a static anchor; the "Is this fair?" link and the new guide copy are plain React text (no sink).
- **Headers (production):** CSP with `frame-ancestors 'none'`, `script-src` hash-only (no `unsafe-inline`, includes the new inline-script hashes), `connect-src` limited to self + Supabase + Umami; `X-Frame-Options: DENY`, HSTS preload, `nosniff`. No CSP regression after the new components.
- **Leaks:** no service-role/VAPID key in the production bundles; the publishable key is public by design. `fetch_runs.sources` errors are query-stripped (only a bare `429 … for url: https://globalf…` path).

**Not tested:** `subscribe_push`/`unsubscribe_push` with fully valid input (would write real rows to production), posting on third-party job boards, DoS/load, the `net.py` memory/slowloris findings against a live hostile server (static analysis only).

**Cleanup:** none. Every production write attempt was refused by RLS; no row was created, updated or deleted.

## 2026-11-10: attack #4, sprint changes since push alerts

**Scope:** `git log 262a9a4..HEAD` (18 commits): Deloitte, PwC and SAP sources, `jobs.cities`, `subscribe_push` with `business`, `?company=`, hidden jobs (`dsj:hidden:v1`), "Never a dead end" suggestions, "Read in English", the share digest.

**Verdict:** database and new link parsing held. One low injection into the share digest; staging has drifted from `schema.sql`.

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Low | A job board employer name with line breaks (Arbeitnow `company_name`, Arbeitsagentur `firma`) is stored as is (`fetcher/main.py` `"company": r.company.strip()`) and `digestText()` (`web/lib/share.ts`) copies it into the shared text, so it can add a fake job line with a phishing link to the WhatsApp/Discord digest | Open: squeeze whitespace in company (and location) in `build_jobs`, and in `digestText` |
| 2 | Medium (process) | Staging lacks `jobs.cities`, `closed_jobs`, `push_subscriptions` and `subscribe_push` (PostgREST 42703/PGRST205/PGRST202). Previews can't test multi-city boards or alerts, and the `business` field change can't be checked on staging | Open: apply `supabase/schema.sql` to staging |
| 3 | Info | `?company=` puts up to 200 characters of any text in the banner ("0 jobs at …") on our domain (React escapes it: text only) | Accepted, or show the banner only when the company has jobs |
| 4 | Info | A tampered `dsj:hidden:v1` with over 500 non-string values makes "Not for me" throw (`capHidden` `localeCompare`); self-only | Open: keep only string values in `read()` |

**Tried and held:** anon insert/update/delete on `jobs`, insert on `fetch_runs` (staging 401/42501); production anon read of `push_subscriptions`/`closed_jobs` (401), OpenAPI (401); every production link is https on its source's `LINK_HOSTS` host (Deloitte, PwC included); Deloitte and PwC URLs are built from a fixed host, so a crafted id only changes the path; HTML in titles reaches only React text (no new `dangerouslySetInnerHTML`); `translateUrl` encodes a `safe_link`-checked URL; `?city=__proto__`, `?type=constructor` fall back to defaults; `__proto__` keys in localStorage create no pollution (spread/`fromEntries`); future `datePosted` is clamped; errors in `fetch_runs` are redacted (only "Adzuna No API key set"); no secrets in the diff or production bundles; the fetch job has a 20-minute timeout; production CSP/XFO/HSTS present.

**Not tested:** `subscribe_push` with the new field list (missing on staging, production writes off-limits), posting on third-party job boards, DoS (no response size cap in `net.py`, bounded by the timeout).

**Cleanup:** none. Every staging write was refused.

## 2026-10-29: attack #2, sprint 3 changes

**Scope:** everything since attack #1 (21 commits): share, "new since your last visit", imprint and privacy pages, hours and pay extraction, GlobalFoundries twin merging, page caps, the e2e test server, CI supply chain.

**Verdict:** the database, secrets, the e2e server and the new regexes held. One release blocker (availability, not an attack) and one medium data-poisoning chain.

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | High | The production database lacks the new hours/pay columns; merging the release would break the board and the daily fetch | Fixed in the process: `/release` now applies schema changes to production before merging |
| 2 | Medium | A job-board copy of an employer job could add fake pay or hours to it, and take over "Apply now" once the employer closed the job | Fixed: hours and pay come only from the highest-priority posting; twin matching only for Arbeitsagentur copies; a job closes when its employer link closes |
| 3 | Low | An empty or short page before the reported total cut a feed short silently | Fixed: the source fails ("feed ended early") instead |
| 4 | Info | pytest and requests advisories (local temp files); `actions/cache` and `upload-artifact` tag-pinned; `?since=` with a future date shows an odd ticket | Fixed (lock refreshed, SHA-pinned); `?since=` handled in the sprint cleanup |

**Tried and held:** anonymous writes to the new columns (401), ReDoS on 50 KB adversarial inputs (worst 0.08 s), path traversal on the e2e server (404), no operator data in git history or bundles, `?job=`/share/localStorage tampering has no sink, CSP/XFO/HSTS on production, CI without secrets for PRs, `npm audit` 0.

**Not tested:** the staging site in a browser (Vercel login), posting on third-party job boards, production writes, DoS.

## 2026-10-29: attack #1, whole system

**Scope:**
- repo and git history
- staging and production Supabase (production read-only)
- production site, staging preview and the Render forward
- GitHub workflows and dependencies

**Verdict:** nothing critical or high. The database, secrets and CI held.

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Medium | A posting on an aggregator with the same title and company as a real employer job merged into it: its longer description replaced the employer's text, its earlier date won, and its link (any scheme or host) was added | Fixed: the highest-priority source keeps description and dates; links must be `https://` on the source's known host |
| 2 | Low | No Content-Security-Policy and no frame protection (clickjacking) | Fixed: `frame-ancestors 'none'`, `base-uri`, `object-src`, `form-action`, `X-Frame-Options: DENY`. A full `script-src` needs hashes for the inline scripts (backlog) |
| 3 | Low | A small source (1–2 jobs) that breaks but answers OK lost all its jobs without an alarm | Fixed: alarm when a source's jobs all close in one run |
| 4 | Low | Email sign-up is enabled on both Supabase projects, though the app has no login: anyone can trigger confirmation emails from our project | Open, shareholder step: Supabase → Authentication → Sign In / Providers → disable sign-ups (both projects) |
| 5 | Info | GitHub Actions pinned by tag, not commit SHA; Python dependencies unpinned | Python pinned; actions SHA pinning in backlog |

**Tried and held:**
- **Database:** anonymous insert, update and delete on `jobs` and `fetch_runs` were all refused (401). No RPC functions, no exposed `auth`/`storage` schemas, GraphQL off.
- **Secrets:** no service-role key in git history, the built site or `fetch_runs`. The site bundles contain only the publishable key. Source maps are blocked.
- **XSS through job data:** text is rendered by React, which neutralises `javascript:` hrefs. The `?job=` parameter has no sink. The Render bookmark import requires the old origin as referrer and https links.
- **CI:** fork PRs get no secrets (`pull_request`, read-only token). The `accept_removals` input goes through `env:`, so no shell injection.
- **Staging preview:** locked behind the Vercel login, including its static files.
- `npm audit`: 0 vulnerabilities.

**Not tested:** creating auth users (Kevin's rules), anything that writes to production, load or egress exhaustion (DoS), `pip-audit`.
