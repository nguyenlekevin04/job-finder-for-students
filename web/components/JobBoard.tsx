"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
import { ALL_FIELDS, BOARD_LABELS, BOARDS, type Board, type Job } from "@/lib/types";
import { isNew, localDay, relativeTime, visitDayLabel } from "@/lib/format";
import { useApplications } from "@/lib/useApplications";
import { useBookmarks } from "@/lib/useBookmarks";
import { useHidden } from "@/lib/useHidden";
import { FEW_RESULTS } from "@/lib/suggest";
import { BEST, matched, rememberSkills, similar, storedSkills } from "@/lib/match";
import { rememberInterests, storedInterests, withInterests } from "@/lib/interests";
import { getPref, setPref } from "@/lib/prefs";
import { isSearch, searchKey, useSavedSearches } from "@/lib/useSavedSearches";
import { useJobsFile } from "@/lib/useJobs";
import { useLastVisit } from "@/lib/useLastVisit";
import { FilterBar, SortSelect } from "./FilterBar";
import { PinIcon, SearchIcon, XIcon } from "./Icons";
import { AlertButton } from "./AlertButton";
import { DigestButton } from "./DigestButton";
import { JobDetail, jobPlace, JobRow } from "./JobRow";
import { MoreJobs } from "./MoreJobs";
import { InstallOffer } from "./InstallOffer";
import { Welcome, WELCOME_KEY, WELCOME_RESUME } from "./Welcome";
import { EmptyState, ErrorState, LoadingList } from "./States";

/** Jobs shown at first and added by each "Show more". */
const PAGE = 25;

// Wide screens show the open job beside the list; smaller ones open it under its row. Same width as Tailwind's lg.
const WIDE = "(min-width: 64rem)";
const onWide = (cb: () => void) => {
  const m = matchMedia(WIDE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

export function JobBoard({ home = "dresden" }: { home?: Board }) {
  const { state, retry } = useJobsFile();
  const { isSaved, toggle, count: savedCount } = useBookmarks();
  const { isHidden, hide, unhide } = useHidden();
  const [showHidden, setShowHidden] = useState(false);
  const [justHidden, setJustHidden] = useState<string | null>(null); // for "Undo"
  // Hiding a job or opening "All jobs at …" removes the button that had focus: move it to what replaced it.
  const undoRef = useRef<HTMLButtonElement>(null);
  const companyRef = useRef<HTMLParagraphElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<"undo" | "company" | "count" | "pane" | null>(null);
  const focusRow = useRef<string | null>(null); // after "Show more": the first added job
  useEffect(() => {
    // Runs after every render; acts once, right after the click's re-render.
    if (focusRow.current) document.getElementById(`row-${focusRow.current}`)?.querySelector("button")?.focus({ preventScroll: true });
    focusRow.current = null;
    if (!focusNext.current) return;
    ({ undo: undoRef, company: companyRef, count: countRef, pane: paneRef })[focusNext.current].current?.focus();
    focusNext.current = null;
  });
  const { applications } = useApplications();
  const savedSearches = useSavedSearches();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // Filters live in state (instant UI) and are mirrored into the URL shortly
  // after, so a view can be shared. URL changes we didn't make (back/forward)
  // flow back into state.
  const paramStr = params.toString();
  const [filters, setFilters] = useState<Filters>(() => withInterests(filtersFromParams(new URLSearchParams(paramStr), home), paramStr));
  const [skills, setSkills] = useState<string[]>(storedSkills);
  const [seenParams, setSeenParams] = useState(paramStr);
  // The query string we last pushed, until its URL arrives. Cleared then, so a
  // later back/forward to the same URL still restores filters.
  const [pushed, setPushed] = useState<string | null>(null);
  if (paramStr !== seenParams) {
    setSeenParams(paramStr);
    if (paramStr === pushed) setPushed(null);
    else setFilters(filtersFromParams(new URLSearchParams(paramStr), home));
  }

  // A sync brought skills and interests from another device: show them, or the next tap would write the old ones back.
  // The interests only where the board still shows the stored choice, never on a shared link.
  useEffect(() => {
    const onSynced = (e: Event) => {
      setSkills(storedSkills());
      const before = (e as CustomEvent<Filters["fields"]>).detail.join();
      if (before || !window.location.search) setFilters((f) => (ALL_FIELDS.filter((x) => f.fields.includes(x)).join() === before ? { ...f, fields: storedInterests() } : f));
    };
    window.addEventListener("dsj:synced", onSynced);
    return () => window.removeEventListener("dsj:synced", onSynced);
  }, []);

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

  // The tab title names the board ("Student tech jobs in Berlin"), so a shared link doesn't read as Dresden-only.
  useEffect(() => {
    const prefix = process.env.NEXT_PUBLIC_DEPLOY_ENV === "staging" ? "[STAGING] " : "";
    const where = boardTitle(filters.city);
    document.title = `${prefix}${filters.city === "dresden" ? "internstack · Student tech jobs" : where + " · internstack"}`;
  }, [filters.city]);

  const update = (patch: Partial<Filters>) => {
    if (patch.fields) rememberInterests(patch.fields); // only the student's own choice, never a shared link's
    // Another board closes the open job, or a job that isn't there would pull the board back.
    setFilters((f) => ({ ...f, ...(patch.city && patch.city !== f.city && { job: null, country: null }), ...patch }));
  };
  const reset = () => {
    rememberInterests([]);
    setFilters((f) => ({ ...DEFAULT_FILTERS, city: f.city, job: f.job }));
    searchRef.current?.focus(); // the Clear button disappears; keep keyboard users in place
  };
  const wide = useSyncExternalStore(onWide, () => matchMedia(WIDE).matches, () => false);
  const openJob = (id: string, keyboard: boolean) => {
    if (wide && keyboard) focusNext.current = "pane";
    setFilters((f) => ({ ...f, job: f.job === id && !wide ? null : id }));
  };
  const hideJob = (id: string) => {
    if (isHidden(id)) {
      unhide(id);
      return;
    }
    hide(id);
    setJustHidden(id);
    focusNext.current = "undo";
    // Beside the list, the next job takes its place; the pane always shows one.
    const at = results.findIndex((j) => j.id === id);
    const next = wide ? (results[at + 1] ?? results[at - 1])?.id ?? null : null;
    setFilters((f) => (wide || f.job === id ? { ...f, job: next } : f));
    track("hide_job");
  };
  // Saving a job you hid means you changed your mind: it comes back.
  const toggleSave = (job: Job) => {
    if (!isSaved(job.id)) unhide(job.id);
    toggle(job);
  };
  // From "Similar jobs": opens the job where the student can see it, beside or in the list.
  const openSimilar = (id: string) => {
    focusRow.current = id;
    setFilters((f) => ({ ...f, job: id }));
    requestAnimationFrame(() => document.getElementById(`row-${id}`)?.scrollIntoView({ block: wide ? "nearest" : "start" }));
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
  const matching = useMemo(() => applyFilters(jobs, filters, index, skills), [jobs, filters, index, skills]);
  // "Not for me" jobs leave the list (a shared link to one still opens it) until "show" is on.
  const hiddenCount = matching.filter((j) => isHidden(j.id) && j.id !== filters.job).length;
  const results = showHidden ? matching : matching.filter((j) => !isHidden(j.id) || j.id === filters.job);
  // The jobs that name the student's skills, set apart on top. A search ranks title hits first, so not then.
  const best = filters.sort === "match" && !filters.q.trim() ? Math.min(BEST, results.filter((j) => matched(j, skills).length).length) : 0;
  const canMatch = skills.length > 0 || filters.fields.length > 0;
  // A long board starts with one page; a changed filter starts over. The open job is always within reach.
  const listKey = filtersToParams({ ...filters, job: null }).toString();
  const [paged, setPaged] = useState({ key: "", count: PAGE });
  const limit = Math.max(paged.key === listKey ? paged.count : PAGE, results.findIndex((j) => j.id === filters.job) + 1);
  // Remembered, so the list doesn't shrink when another job opens.
  if (limit > PAGE && (paged.key !== listKey || paged.count !== limit)) setPaged({ key: listKey, count: limit });
  const selected = wide ? (results.find((j) => j.id === filters.job) ?? results[0]) : undefined;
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
  const [reopened, setReopened] = useState(false); // from the "Find my matches" button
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
    if (filters.job) document.getElementById(`row-${filters.job}`)?.scrollIntoView({ block: wide ? "nearest" : "start" });
  }, [data, filters.job, wide]);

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

  // Shows whenever only some jobs are new; "since" links keep the switch so the filter stays clearable.
  const showSince = !(filters.fresh && !filters.since) && newMode === "since" && !!sinceDay && (sinceCount < jobs.length || !!filters.since);
  const showWeek = !showSince && ((newMode === "week" && newCount > 0 && newCount < jobs.length) || filters.fresh);
  const newOn = showSince ? !!filters.since : filters.fresh;
  const actions = { skills, onToggleSave: toggleSave, onHide: hideJob };
  // Always mounted, so screen readers announce the text when it appears.
  const undo = (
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
  );

  return (
    <div className="pt-6 sm:pt-8">
      <h1 className="text-[28px] leading-none font-semibold tracking-[-0.045em] text-balance sm:text-[36px]">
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

      {/* What and where, side by side like on the big job sites. */}
      <div className="mt-5 rounded-xl border-[1.5px] border-rule sm:flex">
        <div className="flex min-w-0 flex-1 items-center gap-3 px-4">
          <SearchIcon width={19} height={19} className="shrink-0 text-muted" />
          <input
            ref={searchRef}
            type="search"
            value={filters.q}
            onChange={(e) => update({ q: e.target.value })}
            placeholder="Search jobs, companies, skills…"
            aria-label="Search jobs"
            className="h-12 min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          {filters.q ? (
            <button
              type="button"
              onClick={() => {
                update({ q: "" });
                searchRef.current?.focus(); // the button unmounts; keep keyboard users in the field
              }}
              aria-label="Clear search"
              className="focus-ring hit grid size-6 place-items-center rounded text-muted hover:text-ink"
            >
              <XIcon width={15} height={15} />
            </button>
          ) : (
            <kbd className="hidden rounded-md border border-line px-1.5 font-sans text-xs text-muted sm:block">/</kbd>
          )}
        </div>
        <label className="flex items-center gap-3 border-line px-4 max-sm:border-t sm:w-[270px] sm:border-l">
          <PinIcon width={19} height={19} className="shrink-0 text-muted" />
          <span className="sr-only">Location</span>
          <select
            value={filters.city}
            onChange={(e) => update({ city: e.target.value as Board })}
            className="focus-ring h-12 min-w-0 flex-1 cursor-pointer rounded bg-canvas text-[17px]"
          >
            {BOARDS.map((c) => (
              <option key={c} value={c}>
                {BOARD_LABELS[c]}
                {data && ` (${cityCounts[c]})`}
              </option>
            ))}
          </select>
        </label>
      </div>

      {data ? (
        <FilterBar
          filters={filters}
          jobs={jobs}
          matches={(patch) => applyFilters(jobs, { ...filters, ...patch }, index)}
          shown={results.length}
          onChange={update}
          onCompany={(company) => {
            update({ company, job: null });
            if (company) track("company_chip");
          }}
          onReset={reset}
          activeCount={active}
          skills={skills}
          onSetup={() => {
            setReopened(true);
            if (welcome) setPref(WELCOME_KEY, "skip");
            else setFilters((f) => ({ ...f, q: "", company: null, country: null, since: null, fresh: false })); // the setup's counts don't know them
            setWelcome(!welcome);
          }}
        >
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
        </FilterBar>
      ) : (
        <div className="mt-3 h-10" />
      )}

      <section className="mt-6">
        {state.status === "loading" && <LoadingList />}
        {state.status === "error" && <ErrorState message={state.message} onRetry={retry} />}
        {data && (
          <>
            {welcome && (
              <Welcome
                filters={filters}
                home={home}
                startAtAlert={welcomeResume && !reopened}
                allJobs={allJobs}
                skills={skills}
                onSkills={(s) => {
                  rememberSkills(s);
                  setSkills(s);
                }}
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
            <div className="flex flex-wrap items-center justify-between gap-x-4 pb-1.5 text-[13px] text-muted">
              <span ref={countRef} tabIndex={-1} data-testid="results-count" aria-live="polite" className="focus-ring rounded">
                {results.length === jobs.length ? `${jobs.length} jobs` : `${results.length} of ${jobs.length} jobs`}
                {newMode === "nothing" && visitDay && visitDay !== localDay(new Date()) && ` · nothing new since ${visitDayLabel(visitDay)}`}
                {(showSince || showWeek) && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      aria-pressed={newOn}
                      onClick={() => update(showSince ? { since: filters.since ? null : sinceDay } : { fresh: !filters.fresh })}
                      className={`focus-ring hit link-u rounded ${newOn ? "bg-sage px-1.5 text-sage-ink" : "text-ink"}`}
                    >
                      {showSince ? `${sinceCount} new since ${visitDayLabel(labelDay!)}` : `${newCount} new this week`}
                    </button>
                  </>
                )}
              </span>
              <span className="flex flex-wrap items-center gap-x-4">
                <AlertButton filters={filters} />
                <SortSelect value={filters.sort === "match" && !canMatch ? "newest" : filters.sort} canMatch={canMatch} onChange={(sort) => update({ sort })} />
              </span>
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
            {results.length === 0 && undo}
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
              <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-6">
                <div className="min-w-0">
                  {!wide && undo}
                  <ol className="border-b border-line">
                    {results.slice(0, limit).map((job, i) => (
                      <Fragment key={job.id}>
                        {best > 0 && (i === 0 || i === best) && (
                          <li className="border-t border-line pt-5 pb-2 text-[15px] font-semibold">{i === 0 ? "Best matches for you" : "More jobs"}</li>
                        )}
                        <JobRow
                          job={job}
                          open={wide ? selected?.id === job.id : filters.job === job.id}
                          pane={wide}
                          quickSave
                          onToggle={openJob}
                          saved={isSaved(job.id)}
                          application={applications[job.id]}
                          {...actions}
                          similar={!wide && filters.job === job.id ? similar(job, results) : undefined}
                          onOpen={openSimilar}
                          onCompany={filters.company === job.company ? undefined : showCompany}
                          hidden={isHidden(job.id)}
                          showNew={(newMode === "since" && sinceCount < jobs.length) || (newMode === "week" && newCount < jobs.length)}
                          newSince={newMode === "since" ? sinceDay : null}
                        />
                      </Fragment>
                    ))}
                  </ol>
                  {results.length > limit && (
                    <div className="mt-5 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          focusRow.current = results[limit].id;
                          setPaged({ key: listKey, count: limit + PAGE });
                        }}
                        className="focus-ring min-h-11 w-full rounded-[10px] border-[1.5px] border-rule px-5 text-[15px] font-semibold hover:bg-ink/5"
                      >
                        Show {Math.min(PAGE, results.length - limit)} more
                      </button>
                      <p className="mt-2 text-[13px] text-muted">
                        {limit} of {results.length} jobs
                      </p>
                    </div>
                  )}
                </div>
                {wide && selected && (
                  <div className="min-w-0">
                    <div className="sticky top-4">
                      {undo}
                      <div
                        key={selected.id} // a new job starts at the top of the pane
                        ref={paneRef}
                        role="region"
                        aria-label="Job details"
                        tabIndex={-1}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") document.getElementById(`row-${selected.id}`)?.querySelector("button")?.focus();
                        }}
                        className="focus-ring max-h-[calc(100vh-2rem)] overflow-y-auto rounded-xl border border-line p-6"
                      >
                        <h2 className="text-2xl leading-tight font-semibold tracking-[-0.035em]">{selected.title}</h2>
                        <p className="mt-2 mb-5 text-[15px] text-muted">
                          <b className="font-semibold text-ink">{selected.company}</b> · {jobPlace(selected)}
                        </p>
                        <JobDetail
                          key={selected.id} // its own notes and "Did you apply?"
                          job={selected}
                          saved={isSaved(selected.id)}
                          application={applications[selected.id]}
                          {...actions}
                          similar={similar(selected, results)}
                          onOpen={openSimilar}
                          onCompany={filters.company === selected.company ? undefined : showCompany}
                          hidden={isHidden(selected.id)}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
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
            {data.generatedAt && <p className="mt-6 text-[13px] text-muted">Updated {relativeTime(data.generatedAt)}. New jobs arrive every morning.</p>}
            <DigestButton jobs={digest} filters={filters} />
          </>
        )}
      </section>
    </div>
  );
}
