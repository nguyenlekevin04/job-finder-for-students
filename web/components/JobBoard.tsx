"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  activeFilterCount,
  applyFilters,
  DEFAULT_FILTERS,
  filtersFromParams,
  boardPath,
  boardTitle,
  filtersToParams,
  inCity,
  isExpired,
  makeIndex,
  type Filters,
} from "@/lib/filters";
import { filterEvents, track } from "@/lib/analytics";
import { BOARD_LABELS, BOARDS, type Board, type Job } from "@/lib/types";
import { isNew, localDay, relativeTime, visitDayLabel } from "@/lib/format";
import { useApplications } from "@/lib/useApplications";
import { useBookmarks } from "@/lib/useBookmarks";
import { useHidden } from "@/lib/useHidden";
import { FEW_RESULTS } from "@/lib/suggest";
import { rememberInterests, withInterests } from "@/lib/interests";
import { getPref } from "@/lib/prefs";
import { isSearch, searchKey, useSavedSearches } from "@/lib/useSavedSearches";
import { useJobsFile } from "@/lib/useJobs";
import { useLastVisit } from "@/lib/useLastVisit";
import { FilterGroups, Option, SortSelect } from "./FilterGroups";
import { SearchIcon, XIcon } from "./Icons";
import { AlertButton } from "./AlertButton";
import { DigestButton } from "./DigestButton";
import { JobRow } from "./JobRow";
import { MoreJobs } from "./MoreJobs";
import { InstallOffer } from "./InstallOffer";
import { Welcome, WELCOME_KEY, WELCOME_RESUME } from "./Welcome";
import { NewTicket } from "./NewTicket";
import { EmptyState, ErrorState, LoadingList } from "./States";

export function JobBoard({ home = "dresden" }: { home?: Board }) {
  const { state, retry } = useJobsFile();
  const { isSaved, toggle, count: savedCount } = useBookmarks();
  const { isHidden, hide, unhide } = useHidden();
  const [showHidden, setShowHidden] = useState(false);
  const [justHidden, setJustHidden] = useState<string | null>(null); // for "Undo"
  // Hiding a job or opening "All jobs at …" removes the button that had focus: move it to what replaced it.
  const undoRef = useRef<HTMLButtonElement>(null);
  const companyRef = useRef<HTMLParagraphElement>(null);
  const focusNext = useRef<"undo" | "company" | "count" | null>(null);
  useEffect(() => {
    // Runs after every render; acts once, right after the click's re-render.
    if (!focusNext.current) return;
    ({ undo: undoRef, company: companyRef, count: countRef })[focusNext.current].current?.focus();
    focusNext.current = null;
  });
  const { applications, setStatus } = useApplications();
  const savedSearches = useSavedSearches();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // Filters live in state (instant UI) and are mirrored into the URL shortly
  // after, so a view can be shared. URL changes we didn't make (back/forward)
  // flow back into state.
  const paramStr = params.toString();
  const [filters, setFilters] = useState<Filters>(() => withInterests(filtersFromParams(new URLSearchParams(paramStr), home), paramStr));
  const [seenParams, setSeenParams] = useState(paramStr);
  // The query string we last pushed, until its URL arrives. Cleared then, so a
  // later back/forward to the same URL still restores filters.
  const [pushed, setPushed] = useState<string | null>(null);
  if (paramStr !== seenParams) {
    setSeenParams(paramStr);
    if (paramStr === pushed) setPushed(null);
    else setFilters(filtersFromParams(new URLSearchParams(paramStr), home));
  }

  // The board lives in the path (/berlin/), the other filters in the query string.
  useEffect(() => {
    const path = boardPath(filters.city);
    const qs = filtersToParams(filters, filters.city).toString();
    const samePath = pathname.replace(/\/?$/, "/") === path;
    if (samePath && qs === paramStr) return;
    const t = setTimeout(() => {
      setPushed(qs);
      router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  // Count which filters people turn on, once the choice settles (not every keystroke).
  const counted = useRef(filters);
  useEffect(() => {
    const t = setTimeout(() => {
      for (const data of filterEvents(counted.current, filters)) track("filter", data);
      counted.current = filters;
    }, 1000);
    return () => clearTimeout(t);
  }, [filters]);

  const [filtersOpen, setFiltersOpen] = useState(false);

  // The tab title names the board ("Student tech jobs in Berlin"), so a shared link doesn't read as Dresden-only.
  useEffect(() => {
    const prefix = process.env.NEXT_PUBLIC_DEPLOY_ENV === "staging" ? "[STAGING] " : "";
    const where = boardTitle(filters.city);
    document.title = `${prefix}${filters.city === "dresden" ? "internstack · Student tech jobs" : where + " · internstack"}`;
  }, [filters.city]);

  const update = (patch: Partial<Filters>) => {
    if (patch.fields) rememberInterests(patch.fields); // only the student's own choice, never a shared link's
    setFilters((f) => ({ ...f, ...patch }));
  };
  const reset = () => {
    rememberInterests([]);
    setFilters((f) => ({ ...DEFAULT_FILTERS, city: f.city, job: f.job }));
    searchRef.current?.focus(); // the Clear button disappears; keep keyboard users in place
  };
  const openJob = (id: string) => setFilters((f) => ({ ...f, job: f.job === id ? null : id }));
  const hideJob = (id: string) => {
    if (isHidden(id)) {
      unhide(id);
      return;
    }
    hide(id);
    setJustHidden(id);
    focusNext.current = "undo";
    setFilters((f) => (f.job === id ? { ...f, job: null } : f));
    track("hide_job");
  };
  // Saving a job you hid means you changed your mind: it comes back.
  const toggleSave = (job: Job) => {
    if (!isSaved(job.id)) unhide(job.id);
    toggle(job);
  };
  const showCompany = (company: string) => {
    setFilters((f) => ({ ...f, company, job: null }));
    focusNext.current = "company";
  };

  const data = state.status === "ready" ? state.data : null;
  // Jobs past their deadline leave the board everywhere: list, counts and search.
  const allJobs = useMemo(() => (data?.jobs ?? []).filter((j) => !isExpired(j)), [data]);
  // Everything below (counts, tickets, filters) is about the chosen city's board.
  const jobs = useMemo(() => allJobs.filter((j) => inCity(j, filters.city)), [allJobs, filters.city]);
  // A ?job= link to another city's job (a shared link, an old bookmark) opens that city's board.
  const elsewhere = filters.job ? allJobs.find((j) => j.id === filters.job && !inCity(j, filters.city)) : undefined;
  if (elsewhere) setFilters((f) => ({ ...f, city: (elsewhere.remote ? "remote" : elsewhere.city || "dresden") as Board }));
  const cityCounts = useMemo(
    () => Object.fromEntries(BOARDS.map((b) => [b, allJobs.filter((j) => inCity(j, b)).length])),
    [allJobs],
  );
  const index = useMemo(() => (jobs.length ? makeIndex(jobs) : null), [jobs]);
  // Company chips on the global and "all" boards: every company with jobs that fit the other filters, largest first.
  const companies = useMemo(() => {
    if (filters.city !== "global" && filters.city !== "all") return [];
    const counts = new Map<string, number>();
    for (const j of applyFilters(jobs, { ...filters, company: null }, index)) counts.set(j.company, (counts.get(j.company) ?? 0) + 1);
    // The 20 largest: "All locations" has hundreds of employers; "All jobs at …" in a job still reaches the rest.
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20);
  }, [jobs, filters, index]);
  const matching = useMemo(() => applyFilters(jobs, filters, index), [jobs, filters, index]);
  // "Not for me" jobs leave the list (a shared link to one still opens it) until "show" is on.
  const hiddenCount = matching.filter((j) => isHidden(j.id) && j.id !== filters.job).length;
  const results = showHidden ? matching : matching.filter((j) => !isHidden(j.id) || j.id === filters.job);
  // What the student can see, for the suggestions under a short list.
  const visible = useCallback((j: Job) => showHidden || !isHidden(j.id), [showHidden, isHidden]);
  const visibleJobs = useMemo(() => jobs.filter(visible), [jobs, visible]);
  // "All jobs at …": the same employer's jobs on the other boards.
  const companyElsewhere = useMemo(
    () =>
      filters.company
        ? BOARDS.filter((b) => b !== filters.city && b !== "all")
            .map((b) => [b, allJobs.filter((j) => j.company === filters.company && inCity(j, b)).length] as const)
            .filter(([, n]) => n > 0)
        : [],
    [allJobs, filters.company, filters.city],
  );
  // "Share this week's jobs" covers the board and its filters, not the search text or "since" view.
  const digest = useMemo(
    () => applyFilters(jobs, { ...filters, q: "", since: null, fresh: true }, index),
    [jobs, filters, index],
  );
  const newCount = useMemo(() => jobs.filter((j) => isNew(j.firstSeen)).length, [jobs]);
  const active = activeFilterCount(filters);

  // "New" is either "since your last visit" or, on a first visit, "this week".
  // A ?since= link wins over the stored mark, so a shared link shows the same set.
  const lastVisit = useLastVisit(data ? allJobs : null); // undefined until the data is in, null on a first visit
  const markDay = lastVisit?.seen ?? null;
  // First visit on a plain board link: offer the 3-tap setup once (decided when the data is in).
  const [welcome, setWelcome] = useState<boolean | null>(null);
  const [welcomeResume] = useState(() => typeof window !== "undefined" && getPref(WELCOME_KEY) === WELCOME_RESUME);
  if (welcome === null && data && lastVisit !== undefined) {
    setWelcome(
      welcomeResume ||
        (lastVisit === null &&
        !getPref(WELCOME_KEY) &&
        !filters.job &&
        !filters.q.trim() &&
        activeFilterCount(filters) === 0 &&
        !new URLSearchParams(paramStr).has("city")),
    );
  }
  const sinceDay = filters.since ?? markDay;
  // "Since Tuesday" names the day of that visit, not the newest job it had.
  const visitDay = lastVisit ? localDay(lastVisit.seenAt) : null;
  const labelDay = visitDay && (!filters.since || filters.since === markDay) ? visitDay : sinceDay;
  const sinceCount = useMemo(() => (sinceDay ? jobs.filter((j) => j.firstSeen > sinceDay).length : 0), [jobs, sinceDay]);
  // Back after a long gap, every job is new since the mark: "since" would highlight
  // everything, so fall back to the 7-day view instead of showing nothing.
  const everythingNew = jobs.length > 0 && sinceCount >= jobs.length;
  const newMode: "since" | "nothing" | "week" | null = filters.since
    ? "since"
    : markDay && sinceCount > 0
      ? everythingNew ? "week" : "since"
      : markDay
        ? "nothing"
        : lastVisit === null
          ? "week"
          : null;

  // A shared link with ?job= scrolls to that job once the data is in.
  const scrolled = useRef(false);
  useEffect(() => {
    if (!data || scrolled.current) return;
    scrolled.current = true;
    if (filters.job) document.getElementById(`row-${filters.job}`)?.scrollIntoView({ block: "start" });
  }, [data, filters.job]);

  // "/" jumps to the search field, like the hint says.
  const searchRef = useRef<HTMLInputElement>(null);
  // Focus target after dismissing the "no longer available" notice, which unmounts.
  const countRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || el.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 pt-6 sm:gap-10 sm:pt-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-14 lg:pt-12">
      {/* Intro, search and filters */}
      {/* max-h + scroll so short screens can reach every filter; px/pb keep focus rings inside the scroll box */}
      <section className="lg:sticky lg:top-6 lg:-mx-1.5 lg:max-h-[calc(100vh-3rem)] lg:self-start lg:overflow-y-auto lg:px-1.5 lg:pb-1.5 lg:[scrollbar-color:var(--c-line)_transparent] lg:[scrollbar-width:thin]">
        <h1 className="text-[34px] leading-[0.98] font-semibold tracking-[-0.05em] text-balance sm:text-[42px] xl:text-[48px]">
          Student tech jobs
          {filters.city === "remote" ? ", fully" : filters.city === "global" ? " at" : filters.city === "all" ? ", in" : ", made in"}{" "}
          <span className="font-serif text-[1.12em] font-normal tracking-[-0.02em] text-orange-text">
            {filters.city === "remote"
              ? "remote."
              : filters.city === "global"
                ? "global companies."
                : `${filters.city === "all" ? "all locations" : BOARD_LABELS[filters.city]}.`}
          </span>
        </h1>
        <p className="mt-3 text-[17px] leading-snug text-muted">Student jobs in AI, data, software and media. Pick your interest, see only your jobs.</p>
        {/* Phones: one scrollable line, so seven boards don't push the first job below the fold. */}
        <div
          role="group"
          aria-label="City"
          className="mt-4 flex gap-x-5 gap-y-2 text-[15px] whitespace-nowrap max-sm:-mx-1.5 max-sm:overflow-x-auto max-sm:px-1.5 max-sm:pb-1.5 max-sm:[scrollbar-width:none] sm:flex-wrap"
        >
          {BOARDS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={filters.city === c}
              onClick={() => update({ city: c })}
              className={`focus-ring hit rounded-sm border-b-2 pb-0.5 ${
                filters.city === c ? "border-ink font-semibold" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {BOARD_LABELS[c]}
              {data && <span className="ml-1 text-xs tabular-nums">{cityCounts[c]}</span>}
            </button>
          ))}
        </div>

        <div className="mt-6 flex items-center gap-3 border-b-2 border-rule py-1 text-lg">
          <SearchIcon width={19} height={19} className="shrink-0 text-muted" />
          <input
            ref={searchRef}
            type="search"
            value={filters.q}
            onChange={(e) => update({ q: e.target.value })}
            placeholder="Search jobs, companies, skills…"
            aria-label="Search jobs"
            className="h-11 min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          {filters.q ? (
            <button
              type="button"
              onClick={() => {
                update({ q: "" });
                searchRef.current?.focus(); // the button unmounts; keep keyboard users in the field
              }}
              aria-label="Clear search"
              className="focus-ring grid size-6 place-items-center rounded text-muted hover:text-ink"
            >
              <XIcon width={15} height={15} />
            </button>
          ) : (
            <kbd className="hidden rounded-md border border-line px-1.5 font-sans text-xs text-muted sm:block">/</kbd>
          )}
        </div>

        {/* Phones: filters fold away behind one button, so the first job shows on the first screen. */}
        {data && (
          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={filtersOpen}
            aria-controls="filters"
            className="focus-ring mt-4 inline-flex min-h-10 items-center gap-2 rounded text-[15px] font-semibold lg:hidden"
          >
            {filtersOpen ? "Hide filters" : "Filters"}
            {active > 0 && <span className="rounded-full bg-btn px-2 py-0.5 text-xs text-btn-ink tabular-nums">{active}</span>}
          </button>
        )}
        {data ? (
          <div id="filters" className={filtersOpen ? "" : "max-lg:hidden"}>
            <FilterGroups
              filters={filters}
              jobs={jobs}
              countWith={(patch) => applyFilters(jobs, { ...filters, ...patch, job: null }, index).length}
              onChange={update}
              onReset={reset}
              activeCount={active}
              sinceMode={newMode === "since"}
            />
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="h-5 w-4/5 animate-pulse rounded bg-line" />
            ))}
          </div>
        )}
      </section>

      {/* Job list */}
      <section className="min-w-0">
        {state.status === "loading" && <LoadingList />}
        {state.status === "error" && <ErrorState message={state.message} onRetry={retry} />}
        {data && (
          <>
            {welcome && (
              <Welcome
                filters={filters}
                home={home}
                startAtAlert={welcomeResume}
                counts={cityCounts}
                onChange={(patch) => {
                  // Setup answers aren't counted as filter use (privacy page: "not your answers").
                  counted.current = { ...counted.current, ...patch };
                  update(patch);
                }}
                onClose={() => setWelcome(false)}
              />
            )}
            {/* Never on a first load: only for students who came back or saved a job. */}
            <InstallOffer eligible={!welcome && (lastVisit != null || savedCount > 0)} />
            {/* Highlighting "new" only means something when some jobs aren't. */}
            {/* A shared ?since= link keeps its ticket even when everything is new, so the filter stays visible and clearable. */}
            {newMode === "since" && sinceDay && (sinceCount < jobs.length || !!filters.since) && (
              <NewTicket
                since={labelDay}
                count={sinceCount}
                active={!!filters.since}
                onToggle={() => update({ since: filters.since ? null : sinceDay })}
              />
            )}
            {newMode === "nothing" && visitDay && visitDay !== localDay(new Date()) && (
              <p className="mb-6 border-l-2 border-rule pl-3 text-sm text-muted">
                Nothing new since {visitDayLabel(visitDay)}. The list updates every morning.
              </p>
            )}
            {newMode === "week" && newCount > 0 && newCount < jobs.length && (
              <NewTicket count={newCount} active={filters.fresh} onToggle={() => update({ fresh: !filters.fresh })} />
            )}
            {/* A shared ?job= link to a job that closed since: say so instead of opening nothing. */}
            {filters.job && !jobs.some((j) => j.id === filters.job) && (
              <p role="status" className="mb-4 flex flex-wrap items-baseline gap-x-3 border-l-2 border-rule pl-3 text-sm text-muted">
                This job is no longer available.
                <button
                  type="button"
                  onClick={() => {
                    update({ job: null });
                    countRef.current?.focus();
                  }}
                  className="focus-ring hit link-u rounded text-ink"
                >
                  Dismiss
                </button>
              </p>
            )}
            {companies.length > 0 && (
              <div
                role="group"
                aria-label="Companies"
                className="mb-4 flex flex-wrap gap-x-[18px] gap-y-2 text-[15px] font-semibold tracking-[-0.02em]"
              >
                <Option on={!filters.company} onClick={() => update({ company: null })}>
                  All companies
                </Option>
                {companies.map(([company, n]) => (
                  <Option
                    key={company}
                    on={filters.company === company}
                    count={n}
                    onClick={() => {
                      update({ company: filters.company === company ? null : company, job: null });
                      track("company_chip");
                    }}
                  >
                    {company}
                  </Option>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between gap-4 pb-2.5 text-[13px] text-muted">
              <span ref={countRef} tabIndex={-1} data-testid="results-count" aria-live="polite" className="focus-ring rounded">
                {results.length === jobs.length ? `${jobs.length} jobs` : `${results.length} of ${jobs.length} jobs`}
                {data.generatedAt ? ` · updated ${relativeTime(data.generatedAt)}` : " · first update pending"}
              </span>
              <span className="flex items-center gap-4">
                {isSearch(filters) && (
                  <button
                    type="button"
                    disabled={savedSearches.isSaved(searchKey(filters))}
                    onClick={() => {
                      // Everything on the board now counts as seen, whatever "since" view is active.
                      const newest = jobs.reduce<string | null>((m, j) => (!m || j.firstSeen > m ? j.firstSeen : m), null);
                      savedSearches.add(searchKey(filters), newest);
                      track("save_search");
                    }}
                    className="focus-ring hit link-u rounded font-semibold text-ink disabled:no-underline disabled:opacity-70"
                  >
                    {savedSearches.isSaved(searchKey(filters)) ? "Saved ✓" : "Save search"}
                  </button>
                )}
                <SortSelect value={filters.sort} onChange={(sort) => update({ sort })} />
              </span>
            </div>
            <div className="pb-3">
              <AlertButton filters={filters} />
            </div>
            {filters.company && (
              <p
                ref={companyRef}
                tabIndex={-1}
                className="focus-ring mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-sm border-l-2 border-orange pl-3 text-sm"
                data-testid="company-filter"
              >
                <span>
                  <b className="font-semibold">{results.length}</b> {results.length === 1 ? "job" : "jobs"} at{" "}
                  <b className="font-semibold">{filters.company}</b>
                </span>
                {companyElsewhere.map(([b, n]) => (
                  <button key={b} type="button" onClick={() => update({ city: b })} className="focus-ring hit link-u rounded text-muted hover:text-ink">
                    +{n} in {BOARD_LABELS[b]}
                  </button>
                ))}
                <button type="button" onClick={() => update({ company: null })} className="focus-ring hit link-u rounded text-muted hover:text-ink">
                  All companies
                </button>
              </p>
            )}
            {/* Always mounted, so screen readers announce the text when it appears. */}
            <div role="status">
              {justHidden && isHidden(justHidden) && (
                <p className="mb-4 flex flex-wrap items-baseline gap-x-3 border-l-2 border-rule pl-3 text-sm text-muted">
                  Hidden. You won’t see this job here again.
                  <button
                    ref={undoRef}
                    type="button"
                    onClick={() => {
                      unhide(justHidden);
                      setJustHidden(null);
                    }}
                    className="focus-ring hit link-u rounded text-ink"
                  >
                    Undo
                  </button>
                </p>
              )}
            </div>
            {jobs.length === 0 ? (
              <EmptyState title="No jobs yet">The list is filled every morning. Check back soon.</EmptyState>
            ) : results.length === 0 ? (
              <EmptyState title="Nothing matches">
                Try a broader search or fewer filters.{" "}
                <button type="button" onClick={reset} className="focus-ring link-u rounded text-ink">
                  Clear filters
                </button>
              </EmptyState>
            ) : (
              <ol className="border-b-[1.5px] border-rule">
                {results.map((job) => (
                  <JobRow
                    key={job.id}
                    job={job}
                    open={filters.job === job.id}
                    onToggle={openJob}
                    saved={isSaved(job.id)}
                    application={applications[job.id]}
                    onStatus={setStatus}
                    onToggleSave={toggleSave}
                    onCompany={filters.company === job.company ? undefined : showCompany}
                    onHide={hideJob}
                    hidden={isHidden(job.id)}
                    showNew={(newMode === "since" && sinceCount < jobs.length) || (newMode === "week" && newCount < jobs.length)}
                    newSince={newMode === "since" ? sinceDay : null}
                  />
                ))}
              </ol>
            )}
            {results.length <= FEW_RESULTS && (
              <MoreJobs
                allJobs={allJobs}
                boardJobs={visibleJobs}
                visible={visible}
                index={index}
                filters={filters}
                shown={results.length}
                onChange={(patch) => {
                  update(patch);
                  focusNext.current = "count"; // the clicked suggestion may disappear
                }}
              />
            )}
            {(hiddenCount > 0 || showHidden) && (
              <p className="mt-4 text-[13px] text-muted">
                {showHidden ? "Showing jobs you hid." : `${hiddenCount} hidden ${hiddenCount === 1 ? "job" : "jobs"}.`}{" "}
                <button type="button" onClick={() => setShowHidden((v) => !v)} className="focus-ring hit link-u rounded text-ink">
                  {showHidden ? "Hide them again" : "Show"}
                </button>
              </p>
            )}
            <DigestButton jobs={digest} filters={filters} />
          </>
        )}
      </section>
    </div>
  );
}
