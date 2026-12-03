# Backlog

Owner: Otto (product owner). Ranked by value to students against effort. Free tiers only; anything that costs money goes to the shareholder.

## Now

### Global companies board (Otto, 2026-12-03, shareholder direction: company first, Europe/Asia, no US)

1. **Student roles at global tech companies in Europe and Asia** (M): As a CS/AI student who wants to start my career at a global tech company, I want one board of internships, working-student jobs and theses at companies like NVIDIA, Intel and SAP in Europe and Asia, grouped by company, so that I can find the brand I want without searching ten career sites.
   - Acceptance: a new board "Global companies" (`/global/`, own title and link preview) next to the city boards. First cut, in this order: NVIDIA, Intel, Infineon, SAP, Micron, Samsung, Amazon. Same student types, fields and classifier as today (no HiWi, no PhD, no senior); hand check ≤ 1 wrong job in 20.
   - Region is a country allowlist: EU/EEA, UK, Switzerland, Western Balkans; Asia = East, Southeast and South Asia plus Israel. Russia/Belarus, the Americas, Africa, Oceania and anything not on the list are left out. A random sample of 30 jobs on the board has 0 jobs outside the allowlist.
   - Each row shows the real place ("Zurich, Switzerland"; German cities as today). A posting with several locations is kept if at least one is on the allowlist and shows only those; "Remote", "Multiple locations" or no country → dropped, never guessed.
   - The board opens with one-tap company chips with job counts (`?company=`), largest first; a company with 0 jobs gets no chip. Jobs of these companies in our German cities also appear on their city boards as today.
   - A company feed that fails or returns 0 raises the existing source alarm; the daily run stays on free tiers and within the CDN switch point (docs/capacity.md), with the cap the tech lead sets.
   - Measure (Umami, counts only, privacy page updated): `/global/` page views vs. city boards, company chip taps, Apply clicks by company. After 4 weeks: if `/global/` gets under 10% of board views, we stop adding companies.
   - Out of scope now: Europe/Asia filter (add when the board passes ~60 jobs; until then the place on each row is enough), Spotify and Adyen (next, few student roles), TSMC and Google (HTML only), Meta/Apple/Microsoft (not readable), visa/work-permit info abroad (the `/guide/` covers Germany only; link to it only on German jobs).

### MVP (from Lena's interview, 2026-10-31)

Goal: a board a busy international student trusts and comes back to, as fast as possible. Each story ships to production on its own, in this order. Students never pay. **No account in the MVP**: everything stays in the browser, and alerts work by email with double opt-in.

1. ✅ **AI/ML list without noise** (S, shipped 2026-10-31): As a CS/AI student, I want the AI/ML filter to show only AI/ML roles and no HiWi posts, so that I trust the list and don't waste time.
   - Acceptance: the five postings Lena named (climate consulting, "Digital Functional Verification", Backoffice, Kalibrierlabor, Elektrotechnik) are not tagged AI/ML, each as a test case in `test_classify.py`. "Studentische Hilfskraft" / HiWi is dropped even when combined with a thesis ("… mit anschließender Abschlussarbeit"). A hand check of the AI/ML filter on production finds ≤ 1 wrong job in 20. Every row shows its age ("3 days ago"); the tech lead checks which jobs looked "old" to Lena and fixes the cause if it is a bug.
2. ✅ **Search that understands AI words** (S, shipped 2026-10-31): As a student, I want "machine learning", "ML", "KI", "AI", "LLM" and "deep learning" to find each other, so that one search finds everything relevant.
   - Acceptance: searching any word of a synonym group gives the same results as its strongest term; "machine learning" returns at least as many jobs as the AI/ML filter. Groups also cover German/English pairs (Informatik/computer science, Datenanalyse/data analysis) and umlauts (ä/ae). Search text is still never sent to analytics.
3. ✅ **Scan on the phone** (S, shipped 2026-10-31): As a student on my phone between lectures, I want to see jobs on the first screen and snippets that start with the role, so that I can judge a job in seconds.
   - Acceptance: on a 390×844 viewport the first job row is visible without scrolling (filters fold away, Playwright check). Snippets of the top 5 employers by job count start with the role, not company boilerplate. After a reload the active filters are still there (URL), checked in a smoke test.
4. ✅ **The facts I decide on** (M, shipped 2026-10-31): As an international student, I want the required German level, the deadline, the pay and where "Apply" leads, so that I only open jobs I can actually get.
   - Acceptance: each job shows German level as "English OK", "German B1–B2" or "German C1+" when the posting says so (else nothing, never a guess), and a "German level" filter. Deadline and pay show when stated; a hand check of 50 postings finds 0 wrong values. Jobs past their deadline leave the board. The Apply button names its target ("Apply at Fraunhofer", "View on arbeitnow.com") and uses the employer link when we have one.
   - Notes: new column → schema, `COLUMNS`, types and `JOB_SELECT` in sync.
5. ✅ **Track my applications** (S, shipped 2026-10-31): As a student applying to several jobs, I want to mark saved jobs as applied / interview / offer / rejected with a date, so that I keep track without a spreadsheet.
   - Acceptance: status and date are set from the Saved page and the open job, stored in localStorage only, survive a reload, and the Saved page can filter by status. Works with storage blocked (no crash, a short notice). No account.
6. ⏸ **Weekly email alert for a search** (paused 2026-10-31: needs a ~€10/year domain; free features first. Saved searches with "N new" on the Saved page cover part of it) (M–L, **shareholder action: create a Resend account and buy the custom domain, ~€10/year**, needed to send mail to students): As a student, I want one email a week with new jobs for my saved search, so that I don't have to check the board.
   - Acceptance: "Email me new jobs for this search" takes an email address only (no account, no password). Double opt-in: nothing is sent until the student clicks the confirm link. At most one email a week, only when there are new matches, each with a one-click unsubscribe (and `List-Unsubscribe` header). At most 3 alerts per address; unconfirmed sign-ups are deleted after 48 h. The privacy page names the email provider and the stored data; "delete my data" works from any email. Rate limit on sign-ups.
   - Gate: `/hackerattack alerts` (Kevin) before production: email bombing, enumeration, unsubscribe/confirm token guessing, injection into email content.
   - Notes: needs a small server part (e.g. a Supabase Edge Function for sign-up/confirm) and a weekly GitHub Action to send; the tech lead decides. No login needed for this.

### Free features (2026-10-31)

- ✅ **Saved searches** (S): "Save this search" on the board; the Saved page lists them with "N new" since last opened. Browser only, no account.
- ✅ **Add a deadline to the calendar** (S): one-day .ics event with a reminder 2 days before, made in the browser.
- ✅ **Install as an app** (S): web app manifest and home-screen icons, opens full-screen from the phone's home screen.
- ✅ **Feedback channel** (S): "Send feedback" box above the footer and "Report a problem" on every job (mailto to the operator, prefilled subject with the job id).
- ✅ **Berlin employers directly** (S): Greenhouse (HelloFresh, GetYourGuide, N26, Raisin, Trade Republic, commercetools, Wolt, Contentful) and SmartRecruiters (Delivery Hero, Vattenfall) career pages, linked straight to the employer. Few student roles today; more companies can be added to `COMPANIES`.
- ✅ **Trust fixes from the Berlin test** (S): tab title per city, "still open" for long-running postings, title matches first in search, counts that follow the filters, Remote as its own board.
- ✅ **Ready to share** (S): short city links (`/berlin/` etc.), link preview cards, and a launch kit with posts and A4 QR posters (`docs/launch/`).
- Later: thesis contact person (only HZDR lists names, no emails; needs a new column).

### Sprint picks (Otto, 2026-11-17, in this order; each about half a day, straight to production)

Goal: a student who lands from a shared link sets up the board for herself in seconds, gets an alert, and has it on her home screen, so she comes back next week without remembering us. Students find us through friends and course groups, not Google (Jonas, 2026-11-01).

1. **Set up my board in 3 taps** (S–M, build first): As a first-time visitor from a shared link, I want three quick questions (what I'm looking for, my field, my city) that set the filters and offer an alert, so that I see my jobs at once and hear about new ones without coming back to check.
   - Acceptance: shown once, on the first visit only, as a small card above the list (not a blocking modal); never on a `?job=` link or when the URL already has filters. Every step has "Skip"; answers become normal filters in the URL. The last step offers the existing alert button for the chosen board + types + fields (iPhone outside home screen: the existing "Add to Home Screen" hint). "Done" or "Skip" is remembered in localStorage; with storage blocked the card shows at most once per session, no crash. 390×844: the first job row is still visible below the card's collapsed state (Playwright). Counts only: shown / finished / skipped / alert turned on (privacy page updated).
2. **Add to home screen, at the right moment** (S): As a student who just saved a job or came back a second time, I want a one-tap offer to install the board, so that it sits next to my other apps and (on iPhone) can send me alerts.
   - Acceptance: appears only after the first save or on the second visit, never on first load, and never when already running standalone. Android/Chrome: the browser's install prompt via "Install app". iPhone Safari: a short two-step instruction (Share → Add to Home Screen) with the reason "needed for job alerts on iPhone". Dismiss hides it for 30 days. Counts only: shown / installed / dismissed (privacy page updated).
3. **Is this pay fair? (in the guide)** (S): As a student offered a Werkstudent job or internship, I want the official pay rules in one short section, so that I know when I'm entitled to minimum wage and what a Minijob vs Werkstudent job means for my net pay.
   - Acceptance: a "Pay" section in `/guide/` (anchor `#pay`): current statutory minimum wage and its next change, who it covers (Werkstudent and voluntary internship over 3 months yes; mandatory internship no), Minijob earnings limit, Werkstudent social insurance in one line. Every number linked to an official source (Bundesregierung/BMAS, Minijob-Zentrale, Deutsche Rentenversicherung) with the date checked. Linked from jobs that state pay ("Is this fair?") and from the footer. No "typical pay per city": no trustworthy free source exists, so we don't invent one.

### Earlier pick, dropped (2026-11-10)

- **What to send** (M, about half a day if the coverage check passes): As an international student, I want to see which documents a posting asks for (CV, cover letter, transcript of records, enrolment certificate, references, portfolio/GitHub), in English, so that I can prepare my application before I tap "Apply".
   - Acceptance: the fetcher extracts the documents a posting names (German and English terms, e.g. Lebenslauf, Anschreiben, Notenspiegel, Immatrikulationsbescheinigung, Zeugnisse) from the full description; shown in the open job as a short "Send:" list with English names, only when stated, never guessed. Hand check of 30 postings: 0 wrong documents. Tested with fixtures like `extract_german`.
   - Gate: tech lead first counts how many current postings name any document. Under 25% → drop this story and tell me; don't build it for a handful of jobs.
   - Notes: a new column → schema, `COLUMNS`, types and `JOB_SELECT` in sync.
   - **Gate result (tech lead, 2026-11-10): dropped.** A live run found 22 of 112 jobs (20%) naming any document, below the 25% bar. Arbeitsagentur jobs (56, half the board) carry no description at all; employer feeds do better (Infineon 5/5, GlobalFoundries 4/5, Deloitte 5/9, Fraunhofer 5/15). Revisit if the Arbeitsagentur detail text becomes available.

Not now (2026-11-17): German UI toggle (the audience reads English, German students too; a full second language is days of copy upkeep, and "Read in English" covers postings); typical pay per city (no trustworthy free source, pay stated on ~0 jobs); employer mini-profiles (the company filter covers it; a few jobs per employer don't make a profile); "Recently closed" and smarter "New" on Saved (Saved already shows "Closed" and "N new"; revisit when usage shows people use Saved); SEO pages per board/field (students come via friends, not Google; also waits for the CDN switch).

Not now (2026-11-10): pay/hours at a glance (data isn't there: hours stated on ~15% of jobs, pay on ~0; a better layout doesn't fix missing facts); compare saved jobs (students save a few jobs and compare on a phone, the Saved page already lists the facts); weekly digest page (`?since=`, "Copy for WhatsApp" and push cover it); keyboard shortcuts and print/PDF (our users are on phones; nobody asked). Still not now: employer logos, "similar jobs", company pages for Google (CDN switch first).

### Next features (Otto, 2026-11-03, in this order; 2, 3, 5 ✅ shipped, 1 and 4 ⏸ parked)

Goal: first real users. More jobs to find, faster decisions for international students, and things students pass on in course groups.

1. **More Dresden employers** (M, build first): As a Dresden student, I want the startups and research institutes near me on the board, so that my filter isn't empty and I come back.
   - Acceptance: at least 2 new complete-feed sources (e.g. Personio/JOIN-style ATS feeds of Dresden tech firms, Max Planck / Leibniz / DLR institutes in Dresden), each with fixtures, tests and `LINK_HOSTS`. Dresden open jobs rise by ≥ 25% after the first run. Classifier hand check: ≤ 1 wrong job in 20 from the new sources. No HiWi.
2. **Read in English** (S): As an international student, I want a "Read in English" link on German postings, so that I can judge them without copy-pasting into a translator.
   - Acceptance: shown only on jobs whose posting language is German, next to "Apply". Opens a machine translation of the original posting in a new tab (no API key, no cost, no job data sent from our site). Labelled "machine translation". Nothing new in analytics except a count of clicks, listed on the privacy page.
3. **"Can I take this job?" guide** (S): As a non-EU student, I want one page on the rules for student jobs (20 h/week in term, 140 full / 280 half days for non-EU, Werkstudent vs Minijob vs mandatory internship), so that I don't apply for a job my visa doesn't allow.
   - Acceptance: static page `/guide/`, linked from the hours filter and the footer, every rule linked to an official source (Bundesagentur, DAAD, Studentenwerk). Reads in under 2 minutes on a phone. Disclaimer "not legal advice", date of last check. Has its own link preview so it can be shared.
4. **Closing soon** (S): As a student with little time, I want jobs that close within 7 days marked and sortable, so that I apply before it's too late.
   - Acceptance: a "Closes in N days" badge on rows with a deadline ≤ 7 days away; a "Deadline soon" sort; the Saved page shows saved jobs closing within 7 days at the top. Jobs without a deadline never get the badge.
5. **Share this week's jobs with my course group** (S): As a student, I want a "Copy for WhatsApp" button that copies the jobs new this week for my current filters as a short text list, so that I can post it in my course group.
   - Acceptance: text has the board name, up to 10 jobs (title, company, short link) and the filtered board link; native share sheet on phones, clipboard elsewhere. No tracking parameters. Count of uses only (privacy page updated).

Not now: "similar jobs" (too few jobs), shortlist sharing, deadline push reminders (wait for alert usage numbers).

**Status (tech lead, 2026-11-03):** 2, 3 and 5 shipped (PR "Student tools"). 1 is parked: SAP, Telekom MMS and Vodafone block automated access (bot checks, 403), the Max Planck feed is capped at 30 posts with 1 in our cities, and the open ATS feeds found (Applied Materials, ZEISS, NXP on Workday; Wandelbots, SpiNNcloud on Personio; Staffbase on Greenhouse) hold about 1 student tech job today. The Arbeitsagentur already returns the ~67 Dresden student postings it has. Revisit when a student or company names a feed. 4 is parked: no job in the data has a deadline right now.

**Open step (shareholder):** the `closed_jobs` table still has to be created in the **staging** project (URL contains `dszz`). Production has it. Until then staging runs without the closure memory and logs a warning.

## Next

1. ✅ **More cities** (L, shipped 2026-10-31: Leipzig, Chemnitz and Berlin via Arbeitsagentur, Fraunhofer and Arbeitnow; the CDN switch is postponed until Supabase egress nears 2.5 GB/month, see docs/capacity.md): As a student in Leipzig or Chemnitz, I want the same board for my city, so that I find local student jobs as easily.
   - Acceptance: choose a city with the location filter in the URL. Dresden stays the default. Classifier accuracy stays at or above 90% for every city.
   - Blocked by: serving the job list from the CDN first (docs/capacity.md: do it before a second city).
2. **AI feature** (M, open): As a student, I want help judging fit quickly (for example a plain-English summary of hours, language and deadline), so that I can skip reading long German postings.
   - Open question: which outcome exactly? It must run at no cost, e.g. once a day in the fetcher. No per-visit calls to a paid API.
3. **Custom domain** (S, **shareholder decision: ~€10/year**): As a student, I want a short, trustworthy address, so that I remember it and can share it with classmates.
   - Acceptance: the domain serves production, the vercel.app address redirects to it, and saved jobs and the theme carry over.

## Fixes (from the release reviews)

Non-blocking findings; the tech lead decides the order. Most are small.

1. **Duplicate jobs from GlobalFoundries** (should-fix, M): the same posting appears under two company names and with cut-off titles. Changes job IDs, which resets "New" badges, so it ships in its own release.
2. ~~HiWi + thesis posting gets through~~: moved into MVP story 1 (Otto: drop it).
3. **Restrict allowed GitHub Actions** (security, S, shareholder): one click in the repository settings.
5. **Check the Umami volume after a week** (S): the free plan is capped by monthly events; filter events fire on every change.

## Later

- **Pages search engines can read** (M): per-job and per-company pages built at deploy time, so students find jobs on Google. Waits for serving the job list from the CDN (docs/capacity.md); today all jobs render in the browser only.
- **RSS / calendar feed of deadlines** (S–M): few students use RSS; a static feed needs a rebuild or public storage after each fetch. After the CDN switch.
- **Thesis group, supervisor and contact email** (M): HZDR/Fraunhofer pages state them inconsistently, and publishing personal emails needs care; revisit after MVP 4 shows how reliable extraction is.
- **Sync of saved jobs and status across devices** (L): needs login (see below); MVP keeps everything in the browser and alerts work without an account.
- **Make the imprint easier to find** (S): it is in the footer and legally fine; not a student need.
- **Company pages** (M): static per-company pages for Google; wait for the CDN switch. The in-board company filter (Now, 2026-11-06) covers students' need.

- **Login / accounts** (L): As a student, I want my saved jobs on my phone and my laptop, so that I don't lose them. Waits: bookmarks in the browser cover the need today. Accounts bring privacy, security and support costs. Look at it again only if students ask for sync. Lena (2026-10-31) wants it only for alerts and sync, via magic link or Google, never a password/CV/profile, and saving must never need an account; MVP 6 covers alerts without it.
  - **Technical preconditions (tech lead, fixed before any build):**
    - **Sign-in without passwords:** magic link or OAuth with PKCE (Supabase Auth, free tier). We never store passwords.
    - **Sessions in cookies, not localStorage:** HttpOnly, Secure, SameSite=Lax, `__Host-` prefix, set by the server (Next.js on Vercel with `@supabase/ssr`). This means leaving `output: "export"` for the auth routes, which is an architecture change. A token in localStorage can be stolen by any XSS.
    - **Short-lived tokens:** access token about 1 h, refresh tokens rotated with reuse detection. Logout revokes all sessions (`signOut({ scope: "global" })`). Account deletion removes everything.
    - **CSRF:** SameSite=Lax plus an Origin check on every write.
    - **XSS:** a strict Content-Security-Policy first, because job data comes from third-party feeds.
    - **Data access:** new tables (e.g. `bookmarks`) only with RLS `user_id = auth.uid()`. The existing tables stay read-only for the public.
    - **Law:** privacy policy and imprint, data export and deletion (GDPR). Session cookies are strictly necessary, so no consent banner (TTDSG §25(2)). No tracking cookies.
    - **Before release:** `/hackerattack login` (Kevin) covers session theft, fixation, CSRF, IDOR on bookmarks, open redirects in the login flow, and rate limits on magic links.

## Monetization (to validate)

Nothing here gets built until step 0 shows demand. Guiding rule: students never pay, are never tracked, and every paid placement is labelled. **Taking any money is a shareholder decision**: register a Gewerbe, register with the Finanzamt (Kleinunternehmer §19 UStG up to €25k/year), write B2B terms (AGB), and leave Vercel Hobby, which is non-commercial only (Vercel Pro is $20/month; the tech lead may look at a host that allows commercial use for free). A non-EU student needs the Ausländerbehörde to allow self-employment first.

0. **Validate demand by hand** (S, no code): As the shareholder, I want 5 to 8 Dresden employers (small and mid-size tech firms, startups, institute groups that post student roles) to tell me whether they would pay for a featured student job, so that we build only what someone buys.
   - Acceptance: a one-page offer (what "featured" means, a price of €39 to €49 for 30 days, our audience numbers) goes out by email or in person. The result is written down: who said yes at which price, and why the others said no. **Go** = at least 2 written "yes, we'd buy" at ≥ €39. **No-go** = fewer, and we stop here.
   - Needs: about 4 weeks of visitor numbers from the privacy-friendly analytics (built in sprint 4; counting starts with the sprint 4 release), or the offer has nothing to sell.
   - Benchmarks: TU Dresden's Stellenticket charges about €50 per student ad; stellenwerk €79 / €149 per 30 days.
1. **Featured job, sold by hand** (S, after Go): As an employer, I want my student job pinned at the top for 30 days, so that more of the right students see it. As a student, I want sponsored jobs clearly marked, so that I still trust the order of the board.
   - Acceptance: at most 2 featured jobs at a time, each with a visible "Sponsored" label (the "Anzeige" rule, §6 DDG / §5a UWG). It must be a real student role that passes our classifier (no HiWi, no full-time roles). It ends by itself after 30 days. The "Show only new" and filter results stay honest: a featured job appears only if it matches the active filters. Payment by a Stripe Payment Link with an invoice; no payment code on our site. The privacy page and a short "How ranking works" note say that paid placement exists.
2. **Paid post for employers we don't collect** (M): As a small Dresden employer that isn't in our sources, I want to get my student job onto the board, so that local students find it.
   - Acceptance: the employer sends the posting by email; the operator checks it (real company, student role, closing date, non-discriminatory wording per AGG) and adds it by hand. It shows as "Sponsored", has a link that passes `safe_link`, and leaves the board at its deadline or after 30 days. No employer accounts, no self-serve form.
3. **One board sponsor** (S): As a local employer, I want a "Supported by …" line, so that students see us as student-friendly. The board stays free.
   - Acceptance: one sponsor at a time, a text logo or line in the footer, no tracking pixel, labelled as sponsorship. Price to test: €100 to €250 for a semester.
4. **Free support and grants** (S, no revenue risk): ask dresden|exists (TU Dresden founder support) and the student councils (Fachschaftsräte) to share the board, and check whether a public-interest open-source grant would cover hosting. This adds students, which is what makes items 1 to 3 sellable.

**Not doing:** display ads (AdSense etc.: they need a cookie banner under §25 TDDDG and break "no tracking", and earn a few euros a month at our size); a paid tier or paid alerts for students; selling or sharing usage data; employer branding pages (they need far more traffic first; TU Dresden sells profiles for €975+ with the university's name behind it). **Later, only on request:** affiliate links for international students (blocked account, health insurance), each labelled.

## Done (2026-11-10, PR #62)

- **Never a dead end:** short or empty lists (0–3 jobs) suggest other boards with live counts and the one filter to drop; boards with no alternatives offer an alert.

## Done (2026-11-06, PR #61)

- **Multi-city jobs on every board they name:** one job, shown and counted on each board city it names, included in each city's push alerts.
- **All jobs at a company** (`?company=`): "N jobs at X" plus links to the other boards that have its jobs.
- **"Not for me"** hides a job with Undo; "N hidden jobs · Show" brings them back; saving un-hides.

## Done (2026-11-06)

- **Student tools** (PR #58): "Read in English" on German postings, `/guide/` work rules for non-EU students, "Copy for WhatsApp" of this week's jobs.
- **Business IT field** (PR #59): Wirtschaftsinformatik roles (IT consulting, SAP/ERP, IT governance, business processes).
- **Big 4 and SAP** (PR #60): Deloitte and PwC across Germany, SAP in Dresden and Berlin.

## Done (2026-11-03)

- **Daily job alerts by web push:** board + types + fields, at most one push a day, no email or account; verified on iPhone.

## Done (sprint 5)

- **No third-party code on the site:** the Umami tracker is a pinned copy served from our own origin.
- **Strict Content-Security-Policy per page:** only our scripts (hashed inline ones included) run, and the browser only talks to us, Supabase and Umami. An injected script is blocked.
- Tombstones are read in pages, so the list can't be cut off.

## Done (sprint 4, released 2026-10-30)

- **Moved links aren't closures:** a link that now belongs to another of today's jobs (renamed title, copy merged into its employer posting) is `moved`. It still removes its old job, but no longer trips the guard or counts as closed in `fetch_runs` (new `moved` count).
- **Usage counts** (Umami Cloud, cookieless): page views without query strings, filters turned on (never search text) and "Apply now" clicks by source; Do Not Track respected. Live in production; the privacy page has a "Usage statistics" section.
- **Employer closures are remembered** (security, attack #2 re-check): a job its employer closed can't come back for 30 days through a job-board copy with the same title (`closed_jobs` table).
- `pip-audit` checks the hashed Python lock in CI. Already done earlier and now off the list: SHA-pinned actions, the hashed lock, the four small items (Saved title on staging, `.env.example`, clear-search focus, "Update jobs" defaults to staging).

## Done (sprint 3: launch to students)

- **Imprint and privacy pages** (`/imprint/`, `/privacy/`), linked from the footer. Privacy covers Vercel logs, Supabase requests, the three localStorage keys, no cookies and no tracking. Accepted on staging; **production only once the postal address is filled** (see the release gate under Now).
- **Hours and pay**: shown only when the posting states them, in the row and the open job; "Up to 20 h/week" filter (`?hours=20`) keeps only jobs with stated hours ≤ 20. Hand check: 0 wrong values in 110 postings.
- **New since your last visit**: "Welcome back, N new jobs, Since Tuesday" with "Show only new" (`?since=`, shareable) and "New" badges. The mark is local only, moves after a 30-minute break, and with storage blocked the board falls back to "Fresh this week".
- **Share a job**: native share sheet on phones (title, company, `?job=` link), "Copy link" plus "Link copied" elsewhere. No tracking parameters.
- Reliability: browser smoke tests in CI (24 Playwright tests block the PR); employer feeds fail loudly at their page cap instead of dropping postings; security fixes.

## Done (sprint 2: only open jobs)

- **Closed jobs leave the board by the next daily update.** Employer and institute feeds are complete, so a posting they stop listing is removed in that run. Arbeitsagentur and Arbeitnow postings are checked one by one (404/410 = closed). A failed source removes nothing. A job nobody can confirm stays at most 2 days. A guard (≥3 and >50% of a source) blocks mass removals and raises the alarm; the owner can approve once with `accept_removals`. Per-source open/closed/unconfirmed counts are in `fetch_runs`. On the site, a closed saved job shows "Closed", the notice "This job is no longer available." and "View original posting"; a shared link to a removed job shows the notice.
- Adzuna source removed; security fixes from the attack review (docs/security.md).

## Done (sprint 1: safe shipping)

- Production moved from Render to Vercel (dresden-jobs.vercel.app). The old address forwards before first paint and carries the path, saved jobs and the theme over.
- Separate staging: its own Supabase project, a STAGING banner and title, noindex, and a Vercel login.
- Only the GitHub Action writes production (`ALLOW_PRODUCTION_WRITE`). Local runs and previews use staging.
- More accurate job list: frontend academies, maintenance/repair and consulting roles are dropped (~94% of kept jobs are real tech roles).
- Capacity note with a switch point: serve the job list from the CDN at 100 jobs or above 2.5 GB/month of Supabase egress.
- Team workflow (docs/workflow.md) with branch protection and CI on every PR.
