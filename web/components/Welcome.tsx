"use client";

import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { applyFilters, type Filters } from "@/lib/filters";
import { LOGIN_ON } from "@/lib/loginOn";
import { topSkills } from "@/lib/match";
import { setPref } from "@/lib/prefs";
import { ALL_FIELDS, ALL_TYPES, BOARD_LABELS, BOARDS, FIELD_LABELS, TYPE_LABELS, type Board, type Job } from "@/lib/types";
import { AlertButton } from "./AlertButton";

/** Set once the setup was finished or skipped; it never comes back. */
export const WELCOME_KEY = "dsj:welcome:v1";
/** Value of WELCOME_KEY while the city answer moves to another board's page: resume at the alert step there. */
export const WELCOME_RESUME = "alert-step";

interface Props {
  filters: Filters;
  home: Board; // the board this page shows; picking another one loads its page
  startAtAlert?: boolean; // resumed after the city answer changed page
  allJobs: Job[]; // every board, for the skills to offer and the jobs per place
  skills: string[];
  onSkills: (skills: string[]) => void;
  onChange: (patch: Partial<Filters>) => void;
  onClose: () => void;
}

const chip =
  "focus-ring hit rounded-full border-[1.5px] border-rule px-3.5 py-1.5 text-[14px] font-semibold hover:border-ink";

/** "Find my matches": looking for, field, skills, place, then the alert offer. Not a modal: skip any time. */
export function Welcome({ filters, home, startAtAlert, allJobs, skills, onSkills, onChange, onClose }: Props) {
  // The answers so far narrow what the next questions offer.
  const inPlace = (b: Board) => applyFilters(allJobs, { ...filters, city: b, q: "", company: null, country: null, since: null, fresh: false }, null);
  // Stored skills that aren't among the usual ones keep their chip; fixed on opening, so chips don't move while tapping.
  const [known] = useState(skills);
  const offered = [...new Set([...topSkills(inPlace("all")), ...known])];
  const [step, setStep] = useState(startAtAlert ? -1 : 0); // -1 = the last one
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) headingRef.current?.focus(); // keep keyboard users with the card as it changes
  }, [step]);

  const close = (how: "done" | "skip") => {
    setPref(WELCOME_KEY, how);
    track(how === "done" ? "welcome_done" : "welcome_skip");
    onClose();
  };
  const answer = (patch: Partial<Filters>) => {
    onChange(patch);
    moved.current = true;
    setStep((s) => s + 1);
  };

  const steps: { title: string; body: React.ReactNode }[] = [
    {
      title: "What are you looking for?",
      body: (
        <>
          {ALL_TYPES.map((t) => (
            <button key={t} type="button" className={chip} onClick={() => answer({ types: [t] })}>
              {TYPE_LABELS[t]}
            </button>
          ))}
          <button type="button" className={`${chip} text-muted`} onClick={() => answer({ types: [] })}>
            Anything
          </button>
        </>
      ),
    },
    {
      title: "Your field?",
      body: (
        <>
          {ALL_FIELDS.filter((f) => f !== "other").map((f) => (
            <button key={f} type="button" className={chip} onClick={() => answer({ fields: [f] })}>
              {FIELD_LABELS[f]}
            </button>
          ))}
          <button type="button" className={`${chip} text-muted`} onClick={() => answer({ fields: [] })}>
            Any field
          </button>
        </>
      ),
    },
    ...(offered.length
      ? [
          {
            title: "What can you already do?",
            body: (
              <>
                {offered.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={skills.includes(s)}
                    className={skills.includes(s) ? `${chip} border-ink bg-btn text-btn-ink` : chip}
                    onClick={() => onSkills(skills.includes(s) ? skills.filter((x) => x !== s) : [...skills, s])}
                  >
                    {s}
                  </button>
                ))}
                <div className="mt-2 flex w-full flex-wrap items-center gap-x-4 gap-y-2">
                  <button type="button" className="focus-ring min-h-10 rounded-[10px] bg-btn px-5 text-[15px] font-semibold text-btn-ink" onClick={() => answer({})}>
                    {skills.length ? "Next" : "None of these"}
                  </button>
                  <span className="text-[13px] text-muted">Jobs that ask for these come first. Your skills stay {LOGIN_ON ? "on this device unless you sign in" : "on this device"}.</span>
                </div>
              </>
            ),
          },
        ]
      : []),
    {
      title: "Where?",
      body: (
        <>
          {BOARDS.map((b: Board) => (
            <button
              key={b}
              type="button"
              aria-pressed={filters.city === b}
              className={`${chip} ${filters.city === b ? "border-ink" : ""}`}
              onClick={() => {
                if (b !== home) setPref(WELCOME_KEY, WELCOME_RESUME); // the other board's page picks up from here
                answer({ city: b });
              }}
            >
              {BOARD_LABELS[b]} <span className="font-normal text-muted tabular-nums">{inPlace(b).length}</span>
            </button>
          ))}
        </>
      ),
    },
    {
      title: "Hear about new jobs like these?",
      body: (
        <div className="w-full">
          <p className="text-[14px] text-muted">One notification a day, only when new jobs match. No account, no email.</p>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-2">
            <AlertButton filters={filters} />
            <button type="button" onClick={() => close("done")} className="focus-ring hit link-u rounded text-[14px] font-semibold">
              Done, show my jobs
            </button>
          </div>
        </div>
      ),
    },
  ];
  const last = steps.length - 1;
  const at = step < 0 ? last : Math.min(step, last);
  const current = steps[at];

  return (
    <section aria-label="Find my matches" className="mb-6 rounded-[14px] border-[1.5px] border-ink px-5 py-4" data-testid="welcome">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-[13px] text-muted tabular-nums">
          Find my matches · {Math.min(at + 1, last)} of {last}
        </p>
        <button type="button" onClick={() => close("skip")} className="focus-ring hit link-u rounded text-[13px] text-muted hover:text-ink">
          {at === last ? "Close" : "Skip"}
        </button>
      </div>
      <h2 ref={headingRef} tabIndex={-1} className="focus-ring mt-1 rounded-sm text-xl font-semibold tracking-[-0.03em]">
        {current.title}
      </h2>
      <div className="mt-3 flex flex-wrap gap-2">{current.body}</div>
    </section>
  );
}
