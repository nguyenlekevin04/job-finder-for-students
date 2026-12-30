"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { b2IsEnough, HOURS_LIMIT, jobCountries, withinHours, type Filters, type Sort } from "@/lib/filters";
import { ALL_FIELDS, ALL_TYPES, FIELD_LABELS, TYPE_LABELS, type Job } from "@/lib/types";

interface Props {
  filters: Filters;
  jobs: Job[]; // the board's jobs, to hide options that match nothing at all
  matches: (patch: Partial<Filters>) => Job[]; // results if this option were applied to the current filters
  shown: number; // jobs in the list now
  onChange: (patch: Partial<Filters>) => void;
  onCompany: (company: string | null) => void;
  onReset: () => void;
  activeCount: number;
  skills: string[]; // what the student said they can do
  onSetup: () => void;
  children?: React.ReactNode; // "Save search"
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

const pill = (on: boolean) =>
  `focus-ring inline-flex min-h-10 max-w-full items-center rounded-full border-[1.5px] px-3.5 text-[15px] font-semibold tracking-[-0.02em] ${
    on ? "border-ink bg-btn text-btn-ink" : "border-line hover:border-ink"
  }`;

/** Two buttons above the list: "my matches" and one panel with every filter (a bottom sheet below lg). */
export function FilterBar({ filters, jobs, matches, shown, onChange, onCompany, onReset, activeCount, skills, onSetup, children }: Props) {
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    button.current?.focus();
    setOpen(false);
  };
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!bar.current?.contains(e.target as Node)) setOpen(false);
    };
    // On the document: Safari doesn't focus a clicked button, so the key may not come from inside the bar.
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div
      ref={bar}
      // Tabbing out closes the panel. Safari gives no relatedTarget on clicks, so null is ignored.
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      className="mt-3 flex flex-wrap items-center gap-2 lg:relative"
    >
      <button type="button" onClick={onSetup} className={pill(skills.length > 0)} data-testid="my-matches">
        <span className="truncate">
          {skills.length ? `For you: ${skills.slice(0, 2).join(", ")}${skills.length > 2 ? ` +${skills.length - 2}` : ""}` : "Find my matches"}
        </span>
      </button>
      <button ref={button} type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={pill(false)}>
        Filters{activeCount > 0 && ` · ${activeCount}`}
      </button>
      {activeCount > 0 && (
        <button type="button" onClick={onReset} className="focus-ring hit link-u ml-1 rounded text-sm">
          Clear
        </button>
      )}
      {open && (
        <>
          <div aria-hidden onClick={close} className="fixed inset-0 z-20 bg-black/50 lg:hidden" />
          <div
            role="group"
            aria-label="Filters"
            className="z-30 flex flex-col border-line bg-canvas p-5 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:max-h-[85dvh] max-lg:rounded-t-2xl max-lg:border-t max-lg:pb-[max(1rem,env(safe-area-inset-bottom))] lg:absolute lg:top-full lg:left-0 lg:mt-2 lg:max-h-[70vh] lg:w-[560px] lg:rounded-xl lg:border lg:shadow-lg"
          >
            <div className="-m-1.5 min-h-0 space-y-5 overflow-y-auto p-1.5">
              <Group title="Interest">
                {ALL_FIELDS.map((f) => (
                  <Chip key={f} on={filters.fields.includes(f)} none={!matches({ fields: [f] }).length} onClick={() => onChange({ fields: toggle(filters.fields, f) })}>
                    {FIELD_LABELS[f]}
                  </Chip>
                ))}
              </Group>
              <Group title="Type">
                {ALL_TYPES.map((t) => (
                  <Chip key={t} on={filters.types.includes(t)} none={!matches({ types: [t] }).length} onClick={() => onChange({ types: toggle(filters.types, t) })}>
                    {TYPE_LABELS[t]}
                  </Chip>
                ))}
              </Group>
              <Group title="Only jobs that say">
                {/* Options no job on this board could match hide, unless they're on. */}
                {(filters.hours || jobs.some(withinHours)) && (
                  <Chip on={filters.hours} none={!matches({ hours: true }).length} onClick={() => onChange({ hours: !filters.hours })}>
                    Up to {HOURS_LIMIT} h/week
                  </Chip>
                )}
                <Chip on={filters.english} none={!matches({ english: true }).length} onClick={() => onChange({ english: !filters.english })}>
                  English-friendly
                </Chip>
                {(filters.german || jobs.some(b2IsEnough)) && (
                  <Chip on={filters.german} none={!matches({ german: true }).length} onClick={() => onChange({ german: !filters.german })}>
                    German B2 is enough
                  </Chip>
                )}
              </Group>
              {(filters.country || filters.city === "global" || filters.city === "all") && (
                <Pick
                  label="Country"
                  all="All countries"
                  values={matches({ country: null }).flatMap(jobCountries)}
                  current={filters.country}
                  onPick={(country) => onChange({ country })}
                />
              )}
              <Pick
                label="Company"
                all="All companies"
                values={matches({ company: null }).map((j) => j.company)}
                current={filters.company}
                onPick={onCompany}
              />
              <p className="text-xs text-muted">
                Your interests are remembered on this device. International student?{" "}
                <Link href="/guide/" className="focus-ring link-u rounded hover:text-ink">
                  How much you may work
                </Link>
              </p>
            </div>
            <div className="mt-4 flex shrink-0 items-center justify-between gap-4 text-sm">
              {children}
              <button type="button" onClick={close} className="focus-ring ml-auto min-h-11 rounded-[10px] bg-btn px-5 text-[15px] font-semibold text-btn-ink">
                Show {shown} {shown === 1 ? "job" : "jobs"}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={title}>
      <h3 className="mb-2 text-[13px] font-medium text-muted">{title}</h3>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ on, none, onClick, children }: { on: boolean; none: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`${pill(on)} ${none && !on ? "opacity-50" : ""}`}>
      {children}
    </button>
  );
}

/** A menu of the values these jobs have, largest first. The panel stays open: on Windows every arrow key in a select is already a choice. */
function Pick({ label, all, values, current, onPick }: { label: string; all: string; values: string[]; current: string | null; onPick: (value: string | null) => void }) {
  const counts = new Map<string, number>(current ? [[current, 0]] : []);
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return (
    <label className="block">
      <span className="mb-2 block text-[13px] font-medium text-muted">{label}</span>
      <select
        value={current ?? ""}
        onChange={(e) => onPick(e.target.value || null)}
        className="focus-ring h-11 w-full cursor-pointer rounded-[10px] border-[1.5px] border-line bg-canvas px-3 text-base"
      >
        <option value="">{all}</option>
        {[...counts]
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([value, n]) => (
            <option key={value} value={value}>
              {value} ({n})
            </option>
          ))}
      </select>
    </label>
  );
}

export function SortSelect({ value, canMatch, onChange }: { value: Sort; canMatch: boolean; onChange: (s: Sort) => void }) {
  return (
    <label className="flex items-center gap-1.5">
      <span className="sr-only">Sort jobs</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Sort)}
        className="focus-ring min-h-10 cursor-pointer rounded bg-transparent pr-1 text-right text-muted hover:text-ink"
      >
        {canMatch && <option value="match">Best match</option>}
        <option value="newest">Newest</option>
        <option value="company">Company</option>
      </select>
    </label>
  );
}
