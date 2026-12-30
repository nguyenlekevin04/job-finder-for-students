# Backlog

Owner: Otto (product owner). Ranked by value to students against effort. Free tiers only; anything that costs money goes to the shareholder. Stories that shipped are one line under "Done"; their full text is in the git history of this file (before 2026-12-30).

## Now

- **Watch what students use** (S): after 4 weeks, read the Umami counts for the country and company menus, "Similar jobs", "Find my matches", sign-ins (rows in Supabase, no names) and Apply clicks. Stop adding to what nobody taps; under 10% of board views on `/global/` we stop adding companies.
- **Talk to the first users** (S, shareholder): the first tester asked for fewer filters and smarter picks (built 2026-12-29). Ask five more students the same open question.

## Next

- **Weekly email with new jobs** (M–L, **shareholder: ~€10/year for a domain plus a Resend account**): the web push alerts and saved searches cover part of it. Double opt-in, at most one mail a week, one-click unsubscribe, unconfirmed sign-ups deleted after 48 h; `/hackerattack alerts` first.
- **Custom domain** (S, same ~€10/year): a short, trustworthy address; also lets Google's sign-in show our own name.
- **AI summary of a posting** (M, open): hours, language and what you'd do, in plain English. It must cost nothing, so once a day in the fetcher, never per visit.

## Later

- **Pages search engines can read** (M): per-job and per-company pages at deploy time. Waits for serving the job list from the CDN (docs/capacity.md).
- **More Dresden employers** (M, parked 2026-11-03): SAP, Telekom MMS and Vodafone block automated access; the open feeds found held about one student tech job.
- **Closing soon** (S, parked): badge and sort for deadlines within 7 days. No posting on the board states one today (0 of 427, 2026-12-30).
- **Thesis contact** (M): HZDR and Fraunhofer name them inconsistently, and publishing personal emails needs care.
- **RSS or calendar feed of deadlines** (S–M): after the CDN switch.
- **Restrict allowed GitHub Actions** (security, S, shareholder): one click in the repository settings.
- **Per-account write limit** (security, S): only if someone ever fills the accounts table (docs/security.md, attack #7).

## Decided against

- **What to send** (documents a posting asks for): only 20% of postings name any (2026-11-10).
- **Pay and hours at a glance, typical pay per city:** 4 of 427 jobs state their pay (2026-12-30).
- **German version, employer mini-profiles, employer logos, comparing saved jobs, keyboard shortcuts, print view:** nobody asked, and each adds upkeep.
- **TSMC, Google, Meta, Apple, Microsoft, KPMG, OpenAI, Anthropic as sources:** bot protection, no readable list, or no student roles.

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

## Done

- **2026-12-30:** country menu on the global board, similar jobs in the open job, skills worth learning next.
- **2026-12-30:** optional Google sign-in: saved jobs, applications, notes, skills and interests on every device; recommendations on the Saved page.
- **2026-12-29:** "Find my matches" ranks jobs by the student's skills; one filter panel; application tracker with next steps, notes and jobs from other sites.
- **2026-12:** internstack rename, `/global/` and `/all/` boards, unicorns, Asian employers and banks, list beside the open job.
- **2026-11:** push alerts, work-rules and pay guide, Read in English, share this week's jobs, Business IT, Big 4 and SAP, multi-city jobs, company filter, "Not for me", first-visit setup, home-screen offer, suggestions under short lists.
- **2026-10:** open jobs only, Vercel, hours and pay, new since your last visit, imprint and privacy, usage counts, strict Content-Security-Policy, synonym search, German level, saved searches, deadline to calendar, Leipzig, Chemnitz, Berlin.
