"use client";

import Link from "next/link";
import { track } from "@/lib/analytics";
import { jobDate } from "@/lib/filters";
import { feedbackHref } from "@/lib/legal";
import { deadlineIcs } from "@/lib/ics";
import { isGermanPosting, translateUrl, useNativeShare } from "@/lib/share";
import { matched } from "@/lib/match";
import { ageLabel, applyLabel, daysUntil, formatDate, isNew, jobTerms, relativeDay } from "@/lib/format";
import { BOARD_LABELS, FIELD_LABELS, GERMAN_LABELS, TYPE_LABELS, type Job } from "@/lib/types";
import { isOwn } from "@/lib/tracker";
import { STATUS_LABELS, useApplications, type Application } from "@/lib/useApplications";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRightIcon, StarIcon } from "./Icons";
import { Tracker } from "./Tracker";

interface DetailProps {
  job: Job;
  saved: boolean;
  onToggleSave: (job: Job) => void;
  closed?: boolean; // on the Saved page: no longer on the board, so no longer open
  application?: Application | null; // application status, for saved jobs
  onCompany?: (company: string) => void; // "All jobs at …", on the board only
  onHide?: (id: string) => void; // "Not for me", on the board only
  skills?: string[]; // the student's own, to point out the ones this job asks for
  similar?: Job[]; // on the board: other employers' jobs like this one
  onOpen?: (id: string) => void; // opens one of them
  hidden?: boolean; // shown while "show hidden" is on: offers "Show again" instead
}

interface Props extends DetailProps {
  open: boolean;
  onToggle: (id: string, keyboard: boolean) => void;
  showNew?: boolean; // false when every job is new, so the label would mean nothing
  newSince?: string | null; // "YYYY-MM-DD": "New" means first seen after this day instead of this week
  pane?: boolean; // the open job shows beside the list, so the row only marks it
  quickSave?: boolean; // a save star right in the row (the board)
}

function downloadDeadline(job: Job) {
  const ics = deadlineIcs(job);
  if (!ics) return;
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `deadline-${job.id}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  track("add_to_calendar");
}


export function jobPlace(job: Job): string {
  // A job open in several board cities lists them all, so a Leipzig student sees "Leipzig".
  // Global companies' jobs already name their real places ("Zurich, Switzerland · Dresden, Germany").
  const cities = job.cities ?? [];
  if (!job.remote && cities.length > 1 && !cities.includes("global")) return cities.map((c) => BOARD_LABELS[c]).join(", ");
  if (!job.remote) return job.location;
  return job.location && !/remote/i.test(job.location) ? `Remote · ${job.location}` : "Remote";
}

export function JobRow({ open, onToggle, showNew = true, newSince, pane, quickSave, ...detail }: Props) {
  const { job, saved, onToggleSave, closed, application, skills = [] } = detail;
  const hits = matched(job, skills);
  const fresh = showNew && !closed && !isOwn(job) && (newSince ? job.firstSeen > newSince : isNew(job.firstSeen));
  const panelId = `job-${job.id}`;
  const typeLabel = closed ? "Closed" : isOwn(job) ? "Added by you" : job.types.map((t) => TYPE_LABELS[t]).join(" / ");
  const terms = jobTerms(job);

  return (
    <li id={`row-${job.id}`} className="scroll-mt-4 border-t border-line">
      <div className={`flex items-start border-l-[3px] ${pane && open ? "border-orange bg-ink/5" : "border-transparent"}`}>
        <button
          type="button"
          onClick={(e) => onToggle(job.id, e.detail === 0)} // detail 0 = pressed with the keyboard
          aria-expanded={pane ? undefined : open}
          aria-current={pane && open ? "true" : undefined}
          aria-controls={open && !pane ? panelId : undefined}
          className="focus-ring group min-w-0 flex-1 rounded-sm py-3.5 pl-2.5 text-left"
        >
          <span
            className={`block text-[17px] leading-snug font-semibold tracking-[-0.02em] decoration-orange decoration-2 underline-offset-4 group-hover:underline ${
              open ? "" : "line-clamp-2"
            } ${closed ? "text-muted" : ""}`}
          >
            {job.title}
          </span>
          <span className="mt-1 block text-sm text-muted">
            <b className="font-semibold text-ink">{job.company}</b>
            {jobPlace(job) && ` · ${jobPlace(job)}`}
          </span>
          <span className="mt-1 block text-[13px] text-muted tabular-nums">
            {fresh && <b className="font-semibold text-orange-text">New · </b>}
            {typeLabel}
            {terms.line && ` · ${terms.line}`} · {isOwn(job) ? relativeDay(job.firstSeen) : ageLabel(job)}
          </span>
          {hits.length > 0 && <span className="mt-1 block text-[13px] font-semibold text-sage-ink">✓ {hits.join(", ")}</span>}
          {application?.status && (
            <span className="mt-1 block text-[13px] font-semibold text-ink" data-testid="app-status">
              {STATUS_LABELS[application.status]} · {formatDate(application.date)}
            </span>
          )}
        </button>
        {quickSave ? (
          <button
            type="button"
            onClick={() => onToggleSave(job)}
            aria-pressed={saved}
            aria-label={`Save ${job.title} at ${job.company}`}
            className={`focus-ring mt-1.5 grid size-11 shrink-0 place-items-center rounded ${saved ? "text-orange" : "text-muted hover:text-ink"}`}
          >
            <StarIcon width={19} height={19} filled={saved} />
          </button>
        ) : (
          saved && (
            <span className="mt-4 px-3 text-orange">
              <StarIcon width={16} height={16} filled />
              <span className="sr-only">Saved</span>
            </span>
          )
        )}
      </div>

      {open && !pane && (
        <div id={panelId} className="px-[13px] pb-7">
          <JobDetail {...detail} />
        </div>
      )}
    </li>
  );
}

/** Everything about one job: under its row on phones and the Saved page, beside the list on wide screens. */
export function JobDetail({ job, closed, saved, onToggleSave, application, onCompany, onHide, hidden, similar = [], onOpen, skills = [] }: DetailProps) {
  const primary = job.links[0];
  const deadlineDays = job.deadline ? daysUntil(job.deadline) : null;
  const terms = jobTerms(job);
  const own = isOwn(job);
  const { setStatus } = useApplications();
  const box = useRef<HTMLDivElement>(null);
  const focus = (selector: string) => requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(selector)?.focus());
  const [ask, setAsk] = useState(false); // after "Apply": did you?
  return (
    <div ref={box}>
      {closed && (
        <p className="mb-4 border-l-2 border-rule pl-3 text-sm text-muted">This job is no longer available.</p>
      )}
      {!own && (
        <dl className="grid grid-cols-2 gap-x-7 gap-y-3 text-sm sm:flex sm:flex-wrap">
          {terms.hours && <Fact label="Hours">{terms.hours}</Fact>}
          {terms.pay && (
            <Fact label="Pay">
              {terms.pay}{" "}
              <Link href="/guide/#pay" className="focus-ring link-u rounded whitespace-nowrap text-muted hover:text-ink">
                Is this fair?
              </Link>
            </Fact>
          )}
          <Fact label="Field">{job.fields.map((f) => FIELD_LABELS[f]).join(", ")}</Fact>
          {!!job.skills?.length && (
            <Fact label="Skills">
              {job.skills.map((s, n) => (
                <span key={s} className={skills.includes(s) ? "font-semibold" : ""}>
                  {n > 0 && ", "}
                  {skills.includes(s) && "✓ "}
                  {s}
                </span>
              ))}
            </Fact>
          )}
          <Fact label="Language">
            {job.germanLevel ? GERMAN_LABELS[job.germanLevel] : job.englishFriendly ? "English OK" : "Posting in German"}
            {!closed && isGermanPosting(job) && (
              <>
                {" "}
                <a
                  href={translateUrl(primary.url)}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => track("translate")}
                  title="Opens the original posting in Google Translate (machine translation)"
                  className="focus-ring link-u rounded whitespace-nowrap text-muted hover:text-ink"
                >
                  Read in English
                </a>
              </>
            )}
          </Fact>
          <Fact label={job.postedAt ? "Posted" : "Found"}>{formatDate(jobDate(job))}</Fact>
          {/* A closed job's deadline means nothing any more. */}
          {!closed && deadlineDays !== null && deadlineDays >= 0 && (
            <Fact label="Apply by">
              <span className={deadlineDays <= 7 ? "font-semibold text-orange-text" : ""}>{formatDate(job.deadline!)}</span>{" "}
              <button type="button" onClick={() => downloadDeadline(job)} className="focus-ring link-u rounded text-muted hover:text-ink">
                Add to calendar
              </button>
            </Fact>
          )}
          <Fact label="Found on">
            {job.links.map((l, i) => (
              <span key={l.url}>
                <a href={l.url} target="_blank" rel="noreferrer" className="hover:underline">
                  {l.source}
                </a>
                {i < job.links.length - 1 && ", "}
              </span>
            ))}
          </Fact>
        </dl>
      )}
      {job.snippet && <p className="mt-4 max-w-[62ch] text-[15px] leading-relaxed">{job.snippet}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        {closed ? (
          <>
            <button
              type="button"
              onClick={() => onToggleSave(job)}
              aria-pressed={saved}
              className="focus-ring rounded-[10px] bg-btn px-4 py-2.5 text-[15px] font-semibold tracking-[-0.02em] text-btn-ink transition hover:opacity-90"
            >
              {saved ? "Remove from saved" : "Save for later"}
            </button>
            <a href={primary.url} target="_blank" rel="noreferrer" className="focus-ring hit link-u inline-flex items-center gap-1 rounded">
              View original posting <ArrowUpRightIcon width={14} height={14} />
            </a>
          </>
        ) : (
          <>
            <a
              data-apply
              href={primary.url}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                // An own job's site is the student's business, so only "own" is counted.
                track("apply", { source: own ? "own" : primary.source });
                if (!application?.status) setAsk(true);
              }}
              className="focus-ring inline-flex items-center gap-2 rounded-[10px] bg-btn px-4 py-2.5 text-[15px] font-semibold tracking-[-0.02em] text-btn-ink transition hover:opacity-90"
            >
              {applyLabel(primary, job.company)} <ArrowUpRightIcon width={15} height={15} />
            </a>
            <button type="button" onClick={() => onToggleSave(job)} aria-pressed={saved} className="focus-ring hit link-u rounded">
              {saved ? "Remove from saved" : "Save for later"}
            </button>
            {!own && <ShareButton job={job} />}
            {onCompany && (
              <button type="button" onClick={() => onCompany(job.company)} className="focus-ring hit link-u rounded">
                All jobs at {job.company}
              </button>
            )}
            {onHide && (
              <button type="button" onClick={() => onHide(job.id)} className="focus-ring hit link-u rounded text-muted hover:text-ink">
                {hidden ? "Show again" : "Not for me"}
              </button>
            )}
            {!own && (
              <a
                href={feedbackHref(
                  `Problem with a job: ${job.title} (${job.id})`,
                  "What's wrong (not a student job, closed, wrong details)?\n\n",
                )}
                onClick={() => track("report_job")}
                className="focus-ring hit link-u rounded text-muted hover:text-ink"
              >
                Report a problem
              </a>
            )}
          </>
        )}
      </div>
      {ask && !application?.status && (
        <p role="status" className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px]">
          Did you apply?
          <button
            type="button"
            onClick={() => {
              if (!saved) onToggleSave(job);
              setStatus(job.id, "applied");
              focus("select");
            }}
            className="focus-ring min-h-10 rounded-[10px] border-[1.5px] border-ink px-4 font-semibold hover:bg-ink/5"
          >
            Yes, track it
          </button>
          <button type="button" onClick={() => {
              setAsk(false);
              focus("[data-apply]");
            }} className="focus-ring hit link-u rounded text-muted hover:text-ink">
            Not yet
          </button>
        </p>
      )}
      {saved && <Tracker id={job.id} />}
      {similar.length > 0 && (
        <section aria-label="Similar jobs" className="mt-7 border-t border-line pt-4">
          <h3 className="text-[15px] font-semibold">Similar jobs</h3>
          <ul className="mt-2 space-y-2.5">
            {similar.map((j) => (
              <li key={j.id}>
                <button
                  type="button"
                  onClick={() => {
                    track("similar_job");
                    onOpen?.(j.id);
                  }}
                  className="focus-ring group block w-full rounded text-left text-sm text-muted"
                >
                  <span className="block text-[15px] font-semibold text-ink decoration-orange decoration-2 underline-offset-4 group-hover:underline">{j.title}</span>
                  {j.company}
                  {jobPlace(j) && ` · ${jobPlace(j)}`}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12.5px] text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function JobRowSkeleton() {
  return (
    <div className="animate-pulse border-t border-line py-4">
      <div className="h-5 w-2/3 rounded bg-line" />
      <div className="mt-2.5 h-4 w-1/3 rounded bg-line/70" />
    </div>
  );
}

/** Link to one job on the board: only ?job=, no filters, no tracking. */
function jobUrl(id: string): string {
  return `${location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/?job=${encodeURIComponent(id)}`;
}

function ShareButton({ job }: { job: Job }) {
  const native = useNativeShare();
  // label: the short text on the button; status: the full message for screen readers.
  const [message, setMessage] = useState<{ label: string; status: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = (label: string, status: string, ms: number) => {
    clearTimeout(timer.current);
    setMessage({ label, status });
    timer.current = setTimeout(() => setMessage(null), ms);
  };

  const share = async () => {
    const url = jobUrl(job.id);
    if (native) {
      const text = `${job.title} at ${job.company}`;
      try {
        await navigator.share({ title: text, text, url });
        return;
      } catch (e) {
        // AbortError: the user closed the sheet. Anything else (e.g. NotAllowedError):
        // sharing failed, so fall back to copying the link.
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      show("Link copied", "Link copied", 2000);
    } catch {
      show("Copy failed", "Couldn't copy, use the address bar", 4000);
    }
  };

  return (
    <>
      <button type="button" onClick={share} className="focus-ring hit link-u rounded">
        {message?.label ?? (native ? "Share" : "Copy link")}
      </button>
      <span role="status" className="sr-only">
        {message?.status}
      </span>
    </>
  );
}
