"use client";

import Link from "next/link";
import { track } from "@/lib/analytics";
import { jobDate } from "@/lib/filters";
import { feedbackHref } from "@/lib/legal";
import { deadlineIcs } from "@/lib/ics";
import { isGermanPosting, translateUrl } from "@/lib/share";
import { ageLabel, daysUntil, formatDate, isNew, jobTerms } from "@/lib/format";
import { AGGREGATORS, BOARD_LABELS, FIELD_LABELS, GERMAN_LABELS, TYPE_LABELS, type Job, type JobLink } from "@/lib/types";
import { STATUS_LABELS, STATUSES, type AppStatus, type Application } from "@/lib/useApplications";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRightIcon, StarIcon } from "./Icons";

interface Props {
  job: Job;
  open: boolean;
  onToggle: (id: string) => void;
  saved: boolean;
  onToggleSave: (job: Job) => void;
  closed?: boolean; // on the Saved page: no longer on the board, so no longer open
  showNew?: boolean; // false when every job is new, so the label would mean nothing
  newSince?: string | null; // "YYYY-MM-DD": "New" means first seen after this day instead of this week
  application?: Application | null; // application status, for saved jobs
  onStatus?: (id: string, status: AppStatus | null) => void; // set where the status can be changed
  onCompany?: (company: string) => void; // "All jobs at …", on the board only
  onHide?: (id: string) => void; // "Not for me", on the board only
  hidden?: boolean; // shown while "show hidden" is on: offers "Show again" instead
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

/** Say where the button leads: the employer's own site, or a job board's copy of the posting. */
function applyLabel(link: JobLink): string {
  if (!AGGREGATORS.includes(link.source)) return `Apply at ${link.source}`;
  try {
    return `View on ${new URL(link.url).hostname.replace(/^www\./, "")}`;
  } catch {
    return `View on ${link.source}`;
  }
}

function jobPlace(job: Job): string {
  // A job open in several board cities lists them all, so a Leipzig student sees "Leipzig".
  // Global companies' jobs already name their real places ("Zurich, Switzerland · Dresden, Germany").
  const cities = job.cities ?? [];
  if (!job.remote && cities.length > 1 && !cities.includes("global")) return cities.map((c) => BOARD_LABELS[c]).join(", ");
  if (!job.remote) return job.location;
  return job.location && !/remote/i.test(job.location) ? `Remote · ${job.location}` : "Remote";
}

export function JobRow({
  job, open, onToggle, saved, onToggleSave, closed, showNew = true, newSince, application, onStatus, onCompany, onHide, hidden,
}: Props) {
  const fresh = showNew && !closed && (newSince ? job.firstSeen > newSince : isNew(job.firstSeen));
  const primary = job.links[0];
  const deadlineDays = job.deadline ? daysUntil(job.deadline) : null;
  const panelId = `job-${job.id}`;
  const typeLabel = closed ? "Closed" : job.types.map((t) => TYPE_LABELS[t]).join(" / ");
  const terms = jobTerms(job);

  return (
    <li id={`row-${job.id}`} className="scroll-mt-4 border-t-[1.5px] border-rule">
      <button
        type="button"
        onClick={() => onToggle(job.id)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className="focus-ring group grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-[18px] text-left"
      >
        <span className="min-w-0">
          <span
            className={`block text-lg leading-tight font-semibold tracking-[-0.035em] decoration-orange decoration-2 underline-offset-4 group-hover:underline sm:text-[22px] ${
              closed ? "text-muted" : ""
            }`}
          >
            {job.title}
          </span>
          <span className="mt-1.5 block text-[14.5px] text-muted">
            <b className="font-semibold text-ink">{job.company}</b> · {jobPlace(job)} · {ageLabel(job)}
          </span>
          {application && (
            <span className="mt-1 block text-[13px] font-semibold text-ink" data-testid="app-status">
              {STATUS_LABELS[application.status]} · {formatDate(application.date)}
            </span>
          )}
          {terms.line && (
            <span className="mt-1 hidden text-[13px] font-semibold text-muted tabular-nums sm:block">{terms.line}</span>
          )}
          <span className={`mt-1.5 block text-[13px] font-semibold sm:hidden ${fresh ? "text-orange-text" : "text-muted"}`}>
            {fresh && "New · "}
            {typeLabel}
            {terms.line && <span className="text-muted tabular-nums"> · {terms.line}</span>}
          </span>
        </span>
        <span className="flex items-start gap-3.5 pt-1">
          <span className={`hidden text-[13px] font-semibold sm:inline ${fresh ? "text-orange-text" : "text-muted"}`}>
            {fresh && "New · "}
            {typeLabel}
          </span>
          {saved && (
            <span className="mt-[7px] text-orange">
              <StarIcon width={16} height={16} filled />
              <span className="sr-only">Saved</span>
            </span>
          )}
          <span
            aria-hidden
            className={`grid size-[30px] place-items-center rounded-[9px] border-[1.5px] border-ink text-lg leading-none transition ${
              open ? "bg-ink text-canvas" : "group-hover:bg-ink/5"
            }`}
          >
            {open ? "−" : "+"}
          </span>
        </span>
      </button>

      {open && (
        <div id={panelId} className="pb-7">
          {closed && (
            <p className="mb-4 border-l-2 border-rule pl-3 text-sm text-muted">This job is no longer available.</p>
          )}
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
                  href={primary.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => track("apply", { source: primary.source })}
                  className="focus-ring inline-flex items-center gap-2 rounded-[10px] bg-btn px-4 py-2.5 text-[15px] font-semibold tracking-[-0.02em] text-btn-ink transition hover:opacity-90"
                >
                  {applyLabel(primary)} <ArrowUpRightIcon width={15} height={15} />
                </a>
                <button type="button" onClick={() => onToggleSave(job)} aria-pressed={saved} className="focus-ring hit link-u rounded">
                  {saved ? "Remove from saved" : "Save for later"}
                </button>
                <ShareButton job={job} />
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
              </>
            )}
            {saved && onStatus && (
              <label className="inline-flex items-center gap-2 text-[15px]">
                <span className="text-muted">Status</span>
                <select
                  value={application?.status ?? ""}
                  onChange={(e) => onStatus(job.id, (e.target.value || null) as AppStatus | null)}
                  className="focus-ring min-h-10 cursor-pointer rounded border border-line bg-transparent px-2 font-semibold"
                >
                  <option value="">Not applied</option>
                  {STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>
      )}
    </li>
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
    <div className="animate-pulse border-t-[1.5px] border-line py-5">
      <div className="h-6 w-2/3 rounded bg-line" />
      <div className="mt-2.5 h-4 w-1/3 rounded bg-line/70" />
    </div>
  );
}

const noSubscribe = () => () => {};
// Native share sheet only on touch devices; desktop share dialogs are clumsy, a copied link is better there.
const canNativeShare = () => typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches;

/** Link to one job on the board: only ?job=, no filters, no tracking. */
function jobUrl(id: string): string {
  return `${location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/?job=${encodeURIComponent(id)}`;
}

function ShareButton({ job }: { job: Job }) {
  const native = useSyncExternalStore(noSubscribe, canNativeShare, () => false);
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
