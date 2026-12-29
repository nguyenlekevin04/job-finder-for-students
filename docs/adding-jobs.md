# Adding jobs: guide for contributors and their agents

You don't need to write code. Tell your agent which jobs you want; the agent follows this page.
Accounts needed: GitHub write access to this repo. No Vercel, Supabase, MCP or secrets.

## What to say

Start a session in this repo with:

> Read CLAUDE.md and docs/adding-jobs.md, then: **<your wish>**. Check what's already there first, add what works, test it, open a pull request, merge it when CI is green, and start "Update jobs". Tell me which jobs were added, with links, and what didn't work.

A good wish names as many of these as you can: **role** (data, ML, software, embedded, business IT), **type** (internship, Werkstudent, thesis), **places**, and **companies**.

- "Add internships in software and data at banks in Singapore."
- "Add Siemens and Ericsson, student jobs in Europe."
- "Why is this job not on the site? <link>"
- "This job shouldn't be on the site: <link>. Fix the filter."

To only *find* a job that is already listed, no agent is needed: search https://internstack.vercel.app/all/ by company, skill or place.

## What the site covers

- Student roles only: internship, Werkstudent, thesis. HiWi, apprenticeship, PhD, senior and graduate roles are dropped on purpose.
- Tech fields only: AI/ML, data, software, electrical/embedded, media & UX (Medieninformatik), business IT.
- Places: Dresden, Leipzig, Chemnitz, Berlin, remote in Germany, and global companies in Europe and Asia (`fetcher/regions.py`). No US.

Widening this (other fields, other regions, graduate jobs) changes the site for everyone: ask the owner first.

## For the agent

### 1. Is it already covered?

Search `fetcher/sources/` for the company. If it's listed but a job is missing, the cause is usually the title filter (`fetcher/classify.py`), the place (`fetcher/regions.py`), or simply no student role open today.

### 2. Find the company's job system

Open its careers page and look at where a job or its Apply link leads. Then test the public feed with one request.

| Apply link contains | Test | Add it in |
|---|---|---|
| `greenhouse.io/<token>` | `https://boards-api.greenhouse.io/v1/boards/<token>/jobs` | `greenhouse_global.py` → `COMPANIES` (Berlin only: `greenhouse.py`) |
| `jobs.lever.co/<name>` | `https://api.lever.co/v0/postings/<name>?mode=json` | `lever.py` → `COMPANIES` |
| `jobs.ashbyhq.com/<name>` | `https://api.ashbyhq.com/posting-api/job-board/<name>` | `ashby.py` → `COMPANIES` |
| `jobs.smartrecruiters.com/<Id>` | `https://api.smartrecruiters.com/v1/companies/<Id>/postings?limit=1` | `smartrecruiters.py` → `GLOBAL` (up to 2,500 postings worldwide), else `BY_COUNTRY` |
| `<host>.myworkdayjobs.com/<site>` | POST `https://<host>.myworkdayjobs.com/wday/cxs/<tenant>/<site>/jobs` with `{"appliedFacets":{},"limit":20,"offset":0,"searchText":""}` | `workday.py` → `TENANTS` |

For most companies this is a one-line change to an existing list. Notes:

- SmartRecruiters answers 200 with `totalFound: 0` for names that don't exist, so check the count.
- Workday: if the reply has a `workerSubType` facet with an intern or student type, a plain `Tenant(...)` is enough. If not, `asia_only=True` reads every posting in Vietnam, Singapore and Taiwan. Set `MAY_BE_EMPTY=True` when having no student role is normal.
- Any other system needs its own source: see "Add a source" in the README.

**Don't bypass blocks.** Skip a site that answers with a bot check, a captcha, or 403/429 on the first request, and say so. Known: TSMC, Microsoft, Qualcomm, Vodafone and Telekom are blocked; KPMG has no readable list.

### 3. Check it live

Fetch only the source you changed and print what is kept. Leave `SUPABASE_*` unset, so nothing can reach the live database. Example for a Workday company:

```bash
PYTHONPATH=. python3 -c "
from fetcher.sources import workday
from fetcher.classify import classify
t = next(t for t in workday.TENANTS if t.NAME == 'Cisco')
for j in t.fetch(): print('KEEP' if classify(j) else 'drop', '|', j.title, '|', j.location, '|', j.url)"
```

For the other systems, call the module's `fetch()` and filter on `j.company`. Then check:

- Jobs that should be there are `KEEP`, and non-tech jobs are `drop`. If not, adjust the keywords in `classify.py` and add the title to `fetcher/tests/test_classify.py`.
- Places are real and in the allowed regions.
- If you expected jobs and see none, find out why before going on. Don't assume there are none.

### 4. Ship it

```bash
python -m pytest fetcher/tests -q
```

1. New branch, commit, pull request into `main`. `main` can't be pushed to directly.
2. When "Fetcher tests" and "Website checks" are green, merge with a merge commit.
3. New jobs appear after the next update: daily in the morning, or now with `gh workflow run update-jobs.yml` (about 15 minutes).
4. Check the run is green and the jobs are on https://internstack.vercel.app/global/ (or the city's board).

Website changes in `web/` go live through Vercel after the merge.

### 5. Report back

Say which jobs were added (title, company, place, link), which companies have no matching role today, and which couldn't be read. Keep it short.

## Leave to the owner

Database changes (`supabase/schema.sql`), secrets, Vercel settings, the domain, and the imprint. If a change needs one of these, say so in the pull request.
