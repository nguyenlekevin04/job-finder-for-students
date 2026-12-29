# internstack

Werkstudent, internship and thesis positions in **AI, ML, Computer Science and related fields** around Dresden (plus remote roles in Germany), collected every morning from several sources and shown on one searchable page.

**Live:** https://internstack.vercel.app

How it's built: [docs/architecture.md](docs/architecture.md).

- **Fetcher** (`fetcher/`, Python): pulls postings, keeps only student tech jobs, removes duplicates, and saves them to **Supabase** (or to `web/public/jobs.json` when no Supabase keys are set).
- **Database** (Supabase Postgres, `supabase/schema.sql`): `jobs` and `fetch_runs` tables. Visitors can only read.
- **Website** (`web/`, Next.js + Tailwind + Fuse.js): a static site hosted on **Vercel** that loads jobs from Supabase and does search, filters and bookmarks in the browser.
- **GitHub Action** (`.github/workflows/update-jobs.yml`): runs the fetcher every morning and writes to Supabase. The site picks up new jobs without a rebuild.

## Sources

| Source | How | Notes |
|---|---|---|
| Bundesagentur für Arbeit | Official Jobsuche API | Biggest source; ~18 searches within 30 km of Dresden |
| Arbeitnow | Public JSON API | Dresden + fully remote postings |
| TU Dresden | HTML job board | Mostly staff/HiWi jobs, so few results get through |
| Fraunhofer | HTML job portal | All Dresden institutes |
| HZDR | HTML list | Internships and theses |
| Infineon | Careers search API (Eightfold) | Dresden site, plus student jobs in Europe and Asia (Global companies board); details fetched only for student-looking titles |
| GlobalFoundries | Careers search API (Workday) | Dresden fab; details fetched only for student-looking titles |
| Bosch | SmartRecruiters public API | Dresden semiconductor fab |
| Amazon | amazon.jobs search feed | Dresden office (AWS), plus intern jobs in Europe and Asia; may be empty some days |
| NVIDIA, Intel, Micron, Samsung | Careers search API (Workday) | Intern/student job type, Europe and Asia only (Global companies board) |
| SAP, Delivery Hero, Vattenfall | SmartRecruiters public API | SAP in Europe and Asia (also on the Dresden and Berlin boards); the others in Berlin |
| Databricks, Stripe, Datadog, Figma, Celonis, MongoDB, Agoda, Scale AI, Helsing, GitLab, Wiz | Greenhouse public API (`greenhouse_global.py`) | Europe and Asia (Global companies board); Berlin jobs also on the Berlin board |
| Palantir | Lever public postings API | Europe and Asia |
| Snowflake, Doctolib, DeepL, ElevenLabs, Notion, Cohere, Mollie, Alan, Qonto, n8n, Supabase | Ashby public job board API | Europe and Asia |

If a source fails or suddenly finds nothing, the daily run still saves the other sources' jobs, then fails so GitHub emails the repo owner.

## Run it locally

You need Python 3.10+ and Node 20+.

```bash
pip install -r fetcher/requirements.txt
```

```bash
python fetcher/main.py
```

Without Supabase keys this writes `web/public/jobs.json`. With `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env` (see `.env.example`) it writes to Supabase instead.

```bash
cd web && npm install && npm run dev
```

Then open http://localhost:3000. To read from Supabase instead of `jobs.json`, copy `web/.env.example` to `web/.env.local` and fill in a Supabase project's URL and anon (publishable) key. `npm run build` creates the static site in `web/out/`.

Local fetches can't write to production: the fetcher refuses to write to the production database unless it runs as the GitHub Action (`ALLOW_PRODUCTION_WRITE=1`). Without `SUPABASE_*` they write `web/public/jobs.json`.

Run the tests:

```bash
python -m pytest fetcher/tests -q
```

```bash
cd web && npm test
```

## Environments and workflow

| | Website | Database | Deploys from |
|---|---|---|---|
| **dev** | `npm run dev` on your machine | `web/public/jobs.json`, or the project in `web/.env.local` | – |
| **production** | Vercel production deployment | production Supabase project | `main` |

There is no staging environment (production only since 2026-11-17).

1. Create a feature branch from `main`, then open a pull request into `main`.
2. CI runs the fetcher tests, plus the website's lint, type check, unit tests and build. The review team reviews the change (the author never approves their own change).
3. Merge with a merge commit (never squash) once CI is green. Production schema changes go in via the Supabase MCP before the merge.
4. After merging, check the production site and the next fetch.

`main` is protected: changes only land through pull requests with passing checks. Vercel still builds a preview per pull request (STAGING banner via `NEXT_PUBLIC_DEPLOY_ENV`, reading whatever Supabase project the Preview environment points at), but previews aren't part of the flow.

See `docs/capacity.md` for what 5,000 users cost on the free tiers, and when the setup has to change.

## Deploy

### 1. Supabase (production project)

1. Create the project at https://supabase.com (region: Central EU / Frankfurt).
2. **SQL Editor** → paste `supabase/schema.sql` → **Run**.
3. **Project Settings → API Keys**: note the Project URL, the anon/publishable key (public, read-only) and the service_role/secret key (private, can write).

### 2. GitHub Actions (daily fetch)

**Settings → Secrets and variables → Actions → New repository secret**:

- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`: production

The schedule fills the production database every morning; **Actions → Update jobs → Run workflow** runs it by hand. The `STAGING_*` secrets and the staging Supabase project are no longer used by the daily job.

### 3. Vercel (website)

**Add New → Project** → import this repo. Set **Root Directory** to `web`. Vercel detects Next.js; `web/vercel.json` adds headers and skips builds when `web/` didn't change. Environment variables:

| Variable | Production | Preview (pull requests, not part of the flow) |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | production project URL | any project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | production anon key | that project's anon key |
| `NEXT_PUBLIC_DEPLOY_ENV` | (leave unset) | `staging` |

These values are baked in at build time, so redeploy after changing them. The old Render site (`render.yaml`) stays only to forward its address to Vercel.

Free Supabase projects pause after a week without activity; the daily fetch keeps the project active.

## How filtering works

`fetcher/classify.py` decides what's kept, with keyword lists you can edit:

- **Type**: Werkstudent, Internship (Praktikum) or Thesis, from the title or the source's category. Student-assistant (HiWi), apprenticeship, PhD, senior and school-pupil posts are dropped.
- **Field**: AI/ML, Data, Software, Embedded/Hardware, Other CS. A title match is enough; the description alone needs at least 3 different tech terms, and can't rescue a clearly non-tech title (marketing, design, sales…).
- **English-friendly**: the text is mostly English, or it names English as the working language.
- **Duplicates**: same title and company (ignoring "(m/w/d)", "GmbH" and so on) are merged into one job with several "via" links.
- **History**: each job keeps the date it was first seen ("New" badge for 7 days).
- **Only open jobs** (`fetcher/availability.py`): employer and institute feeds list every open posting, so a posting they stop listing is removed that run. The aggregators (Arbeitsagentur, Arbeitnow) only return top results, so their postings are checked one by one (detail API / page status). A source that fails removes nothing; a job nobody can confirm stays at most 2 days; a run that would remove more than half of a source's jobs removes none of them and raises the alarm.

## Add a source

Just want more jobs or another company on the site? Start with [docs/adding-jobs.md](docs/adding-jobs.md): usually it's one line in an existing list, and your agent can do it.

Create `fetcher/sources/<name>.py` with `NAME = "..."` and a `fetch() -> list[Job]` function (see `hzdr.py` or `amazon.py` for small examples), then add it to `SOURCES` in `fetcher/main.py`. Add the host of its job links to `LINK_HOSTS` in `fetcher/main.py`; otherwise every posting is skipped and the source health alarm fires. Set `FEED = "partial"` if the feed is capped or search-ranked (it doesn't list every open posting), so a posting missing from one run isn't treated as closed. Set `MAY_BE_EMPTY = True` if zero postings on some days is normal. Save a sample response in `fetcher/tests/fixtures/` and add a parser test.
