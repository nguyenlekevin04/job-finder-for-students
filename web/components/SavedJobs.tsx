"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { applyFilters, filtersFromParams, isExpired, jobDate, makeIndex } from "@/lib/filters";
import { STATUS_LABELS, useApplications, type AppStatus } from "@/lib/useApplications";
import { useBookmarks } from "@/lib/useBookmarks";
import { searchLabel, useSavedSearches } from "@/lib/useSavedSearches";
import { useJobsFile } from "@/lib/useJobs";
import { isOwn, OWN, todo } from "@/lib/tracker";
import type { Job } from "@/lib/types";
import { useAccount } from "@/lib/account";
import { storedInterests } from "@/lib/interests";
import { LOGIN_ON } from "@/lib/loginOn";
import { nextSkills, recommend, storedSkills } from "@/lib/match";
import { useHidden } from "@/lib/useHidden";
import { AddJob } from "./AddJob";
import { JobRow } from "./JobRow";
import { EmptyState, LoadingList } from "./States";

/** The page's sections: what needs the student's attention first. "none" = saved, not applied yet. */
const STAGES = ["interview", "offer", "applied", "none", "rejected"] as const;
const stageLabel = (st: (typeof STAGES)[number]) => (st === "none" ? "Not applied" : STATUS_LABELS[st]);

export function SavedJobs() {
  const { saved, toggle, count } = useBookmarks();
  const { state } = useJobsFile();
  const signedIn = useAccount().status === "in";
  const { isHidden } = useHidden();
  const [open, setOpen] = useState<string | null>(null);
  // Jobs removed during this visit stay in the list as "Save for later", so the
  // same button undoes a mis-tap and keeps focus. Gone on the next visit.
  const [removed, setRemoved] = useState<Record<string, Job>>({});
  const [announce, setAnnounce] = useState("");
  const focusRow = (id: string) => requestAnimationFrame(() => document.getElementById(`row-${id}`)?.querySelector("button")?.focus());
  const { applications, forget, persistent } = useApplications();
  const { searches, remove: removeSearch, markSeen } = useSavedSearches();
  // Per saved search: its matches today and how many are newer than when it was last opened.
  const searchRows = useMemo(() => {
    if (state.status !== "ready") return searches.map((s) => ({ ...s, total: null, fresh: 0, newest: s.seen }));
    const jobs = state.data.jobs.filter((j) => !isExpired(j));
    const index = makeIndex(jobs);
    return searches.map((s) => {
      const hits = applyFilters(jobs, filtersFromParams(new URLSearchParams(s.qs)), index);
      const newest = hits.reduce<string | null>((m, j) => (!m || j.firstSeen > m ? j.firstSeen : m), null);
      return { ...s, total: hits.length, fresh: hits.filter((j) => !s.seen || j.firstSeen > s.seen).length, newest };
    });
  }, [searches, state]);
  // "none" = saved but not applied yet; null = all.
  const [show, setShow] = useState<AppStatus | "none" | null>(null);
  const matches = (id: string, st: AppStatus | "none" | null) =>
    st === null ? true : st === "none" ? !applications[id]?.status : applications[id]?.status === st;
  const current = useMemo(
    () => (state.status === "ready" ? new Map(state.data.jobs.map((j) => [j.id, j])) : null),
    [state],
  );

  // Prefer today's version of a job (fresh dates/links). A saved job missing from today's
  // data has closed (the daily fetch removes closed jobs), so it keeps the saved copy.
  const list = useMemo(() => {
    const jobs: { job: Job; closed: boolean; isSaved: boolean }[] = Object.values({ ...removed, ...saved }).map((s) => {
      const live = current?.get(s.id);
      return { job: live ?? s, closed: current && !isOwn(s) ? !live : false, isSaved: s.id in saved };
    });
    return jobs.sort((a, b) => Number(a.closed) - Number(b.closed) || jobDate(b.job).localeCompare(jobDate(a.job)));
  }, [saved, removed, current]);

  // A status filter whose last job changed status falls back to "All" instead of an empty list.
  const shown = show !== null && list.some(({ job }) => matches(job.id, show)) ? show : null;

  // An own job removed on an earlier visit can't come back, so its notes go too.
  useEffect(() => {
    forget(Object.keys(applications).filter((id) => id.startsWith(OWN) && !(id in saved) && !(id in removed)));
  }, [applications, saved, removed, forget]);

  const todos = list
    .filter(({ isSaved }) => isSaved)
    .flatMap(({ job, closed }) => {
      const t = todo(job, applications[job.id], closed);
      return t ? [{ job, ...t }] : [];
    })
    .sort((a, b) => a.days - b.days);

  // The student's own skills and fields; read again when a sync brings them from another device.
  const skills = storedSkills();
  const tips =
    state.status === "ready" ? recommend(state.data.jobs, Object.values(saved), skills, storedInterests(), (id) => id in saved || id in removed || id in applications || isHidden(id)) : [];

  const learn = state.status === "ready" ? nextSkills(state.data.jobs, skills, storedInterests()) : null;

  const toggleSave = (job: Job) => {
    const wasSaved = job.id in saved;
    setRemoved((r) => {
      const next = { ...r };
      if (wasSaved) next[job.id] = saved[job.id];
      else delete next[job.id];
      return next;
    });
    toggle(job);
    // Include the title, so two removals in a row are both announced.
    setAnnounce(wasSaved ? `Removed ${job.title} from saved` : `Saved ${job.title} again`);
  };

  return (
    <div className="max-w-4xl pt-10 lg:pt-12">
      <h1 className="text-[44px] leading-[0.96] font-semibold tracking-[-0.05em] sm:text-[56px]">
        Your <span className="font-serif text-[1.12em] font-normal tracking-[-0.02em] text-orange-text">saved</span> jobs.
      </h1>
      <p className="mt-4 max-w-md text-[17px] leading-snug text-muted">
        {/* Removed rows stay listed this visit, so keep counting instead of showing the empty text. */}
        {count > 0 || list.length > 0
          ? `${count} job${count === 1 ? "" : "s"} kept for later${signedIn ? "" : ", stored in this browser only"}.`
          : `Jobs you save show up here.${signedIn ? "" : " They're stored in this browser only."}`}
        {LOGIN_ON && !signedIn && (
          <>
            {" "}
            <Link href="/account/" className="focus-ring link-u rounded text-ink">
              Sign in to have them on all your devices
            </Link>
          </>
        )}
      </p>
      <p role="status" className="sr-only">
        {announce}
      </p>

      {todos.length > 0 && (
        <section aria-labelledby="todo-title" className="mt-8 rounded-xl bg-sage px-5 py-4 text-sage-ink" data-testid="todo">
          <h2 id="todo-title" className="text-[15px] font-semibold">
            To do
          </h2>
          <ul className="mt-1.5 space-y-2 text-[15px]">
            {todos.map(({ job, text }) => (
              <li key={job.id}>
                <span className="font-semibold">{text}</span>{" "}
                <button
                  type="button"
                  onClick={() => {
                    setShow(null);
                    setOpen(job.id);
                    focusRow(job.id);
                  }}
                  className="focus-ring hit rounded text-left underline underline-offset-4"
                >
                  {job.title}, {job.company}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {searchRows.length > 0 && (
        <section aria-labelledby="searches-title" className="mt-10">
          <h2 id="searches-title" className="text-xl font-semibold tracking-[-0.03em]">
            Saved searches
          </h2>
          <ul className="mt-3 border-b-[1.5px] border-rule">
            {searchRows.map((s) => (
              <li key={s.qs} className="flex items-center justify-between gap-4 border-t-[1.5px] border-rule py-3.5">
                <Link
                  href={`/?${s.qs}`}
                  onClick={() => markSeen(s.qs, s.newest)}
                  className="focus-ring link-u min-w-0 rounded text-[17px] font-semibold tracking-[-0.02em]"
                >
                  {searchLabel(s.qs)}
                </Link>
                <span className="flex shrink-0 items-center gap-4 text-sm">
                  {s.total !== null && (
                    <span className={s.fresh > 0 ? "font-semibold text-orange-text" : "text-muted"} data-testid="search-new">
                      {s.fresh > 0 ? `${s.fresh} new` : `${s.total} job${s.total === 1 ? "" : "s"}`}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeSearch(s.qs)}
                    aria-label={`Remove saved search ${searchLabel(s.qs)}`}
                    className="focus-ring hit link-u rounded text-muted hover:text-ink"
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AddJob
        onAdd={(job) => {
          toggle(job);
          setShow(null);
          setOpen(job.id);
          setAnnounce(`Added ${job.title}`);
          focusRow(job.id);
        }}
      />

      <div className="mt-10">
        {state.status === "loading" && count > 0 ? (
          <LoadingList count={Math.min(count, 4)} />
        ) : list.length === 0 ? (
          <EmptyState title="Nothing saved yet">
            <p>Open any job and choose “Save for later” to keep it here.</p>
            <Link
              href="/"
              className="focus-ring mt-5 inline-flex rounded-[10px] bg-btn px-4 py-2.5 text-[15px] font-semibold text-btn-ink hover:opacity-90"
            >
              Browse jobs
            </Link>
          </EmptyState>
        ) : (
          <>
          <div role="group" aria-label="Application status" className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-[15px]">
            {([null, ...STAGES] as const).map((st) => {
              const n = list.filter(({ job }) => matches(job.id, st)).length;
              if (st !== null && n === 0) return null;
              return (
                <button
                  key={st ?? "all"}
                  type="button"
                  aria-pressed={shown === st}
                  onClick={() => setShow(st)}
                  className={`focus-ring hit rounded-sm border-b-2 pb-0.5 ${shown === st ? "border-ink font-semibold" : "border-transparent text-muted hover:text-ink"}`}
                >
                  {st === null ? "All" : stageLabel(st)} <span className="tabular-nums">{n}</span>
                </button>
              );
            })}
          </div>
          {!persistent && (
            <p role="note" className="mb-4 border-l-2 border-rule pl-3 text-sm text-muted">
              Your browser blocks storage, so statuses are kept only until you close this tab.
            </p>
          )}
          {/* One list, so a job that changes its status moves without losing what's being typed. */}
          <ol className="border-b border-line">
            {STAGES.flatMap((stage) => {
              const rows = list.filter(({ job }) => matches(job.id, stage) && matches(job.id, shown));
              if (!rows.length) return [];
              return [
                shown === null && (
                  <li key={stage} className="pt-7 pb-2 first:pt-0">
                    <h2 className="text-[15px] font-semibold">{stageLabel(stage)}</h2>
                  </li>
                ),
                ...rows.map(({ job, closed, isSaved }) => (
                  <JobRow
                    key={job.id}
                    job={job}
                    open={open === job.id}
                    onToggle={(id) => setOpen((o) => (o === id ? null : id))}
                    saved={isSaved}
                    onToggleSave={toggleSave}
                    closed={closed}
                    application={applications[job.id]}
                  />
                )),
              ];
            })}
          </ol>
          </>
        )}
      </div>

      {tips.length > 0 && (
        <section aria-labelledby="tips-title" className="mt-14" data-testid="recommended">
          <h2 id="tips-title" className="text-xl font-semibold tracking-[-0.03em]">
            Recommended for you
          </h2>
          <p className="mt-1 text-[15px] text-muted">Open jobs that fit {[skills.length && "your skills", count && "the jobs you saved"].filter(Boolean).join(" and ") || "your interests"}.</p>
          <ol className="mt-3 border-b border-line">
            {tips.map((job) => (
              <JobRow
                key={job.id}
                job={job}
                open={open === job.id}
                onToggle={(id) => setOpen((o) => (o === id ? null : id))}
                saved={false}
                onToggleSave={toggleSave}
                skills={skills}
                quickSave
              />
            ))}
          </ol>
        </section>
      )}

      {!!learn?.skills.length && (
        <section aria-labelledby="learn-title" className="mt-14" data-testid="learn">
          <h2 id="learn-title" className="text-xl font-semibold tracking-[-0.03em]">
            Worth learning next
          </h2>
          <p className="mt-1 text-[15px] text-muted">What the {learn.of} open jobs that want your skills also ask for.</p>
          <ul className="mt-3 flex flex-wrap gap-x-7 gap-y-2 text-[15px]">
            {learn.skills.map((s) => (
              <li key={s.name}>
                <Link href={`/all/?q=${encodeURIComponent(s.name)}`} className="focus-ring hit link-u rounded font-semibold">
                  {s.name}
                </Link>{" "}
                <span className="text-muted tabular-nums">in {s.count}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
