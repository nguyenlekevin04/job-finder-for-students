"use client";

import Link from "next/link";
import { useState } from "react";
import { b2IsEnough, HOURS_LIMIT, withinHours, type Filters, type Sort } from "@/lib/filters";
import { ALL_FIELDS, ALL_TYPES, FIELD_LABELS, TYPE_LABELS, type Job } from "@/lib/types";

interface Props {
  filters: Filters;
  jobs: Job[]; // the board's jobs, to hide options that match nothing at all
  countWith: (patch: Partial<Filters>) => number; // results if this option were applied to the current filters
  onChange: (patch: Partial<Filters>) => void;
  onReset: () => void;
  activeCount: number;
  sinceMode: boolean; // the board shows "new since your last visit", so "Fresh this week" would compete
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={title} className="mt-5">
      <h3 className="mb-1.5 text-xs font-medium text-muted">{title}</h3>
      <div className="flex flex-wrap gap-x-[18px] gap-y-3 text-[15px] lg:gap-y-1.5 font-semibold tracking-[-0.02em]">{children}</div>
    </div>
  );
}

export function Option({ on, onClick, count, children }: { on: boolean; onClick: () => void; count?: number; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`focus-ring hit rounded-sm border-b-2 pb-0.5 transition ${
        on ? "border-orange text-ink" : "border-transparent text-muted hover:text-ink"
      } ${count === 0 && !on ? "opacity-50" : ""}`}
    >
      {children}
      {count !== undefined && <sup className="ml-0.5 text-[10px] font-medium tabular-nums">{count}</sup>}
    </button>
  );
}

export function FilterGroups({ filters, jobs, countWith, onChange, onReset, activeCount, sinceMode }: Props) {
  // Only the interest and type rows show until "More filters" is opened. It opens by itself when one
  // of its filters is active (e.g. from a shared link) and then stays open, so an active
  // filter is never hidden and the panel doesn't jump. "Fresh this week" doesn't open it:
  // the ticket in the list already shows that state.
  const [more, setMore] = useState(false);
  const moreActive = filters.english || filters.german || filters.hours;
  if (moreActive && !more) setMore(true);
  // Counts follow the other active filters and the search ("Werkstudent 12" = 12 if you pick it now).
  const hoursCount = countWith({ hours: true });
  // Options no job on this board could match (or that compete with the "since" ticket) hide, unless they're on.
  const showHours = jobs.some(withinHours) || filters.hours;
  const germanCount = countWith({ german: true });
  const showGerman = jobs.some(b2IsEnough) || filters.german;
  const showFresh = !sinceMode || filters.fresh;

  return (
    <div className="mt-2">
      {/* First and always visible: students of different subjects share this site, and each sees only their own jobs. */}
      <Group title="Interest">
        <Option on={filters.fields.length === 0} onClick={() => onChange({ fields: [] })} count={countWith({ fields: [] })}>
          All
        </Option>
        {ALL_FIELDS.map((f) => (
          <Option
            key={f}
            on={filters.fields.includes(f)}
            onClick={() => onChange({ fields: toggle(filters.fields, f) })}
            count={countWith({ fields: [f] })}
          >
            {FIELD_LABELS[f]}
          </Option>
        ))}
      </Group>
      <p aria-live="polite" className={filters.fields.length ? "mt-2 text-xs text-muted" : "sr-only"}>
        {filters.fields.length ? "Your interests are remembered on this device." : ""}
      </p>

      <Group title="Type">
        <Option on={filters.types.length === 0} onClick={() => onChange({ types: [] })} count={countWith({ types: [] })}>
          All
        </Option>
        {ALL_TYPES.map((t) => (
          <Option
            key={t}
            on={filters.types.includes(t)}
            onClick={() => onChange({ types: toggle(filters.types, t) })}
            count={countWith({ types: [t] })}
          >
            {TYPE_LABELS[t]}
          </Option>
        ))}
      </Group>

      <div className={more ? "block" : "hidden"}>
        <Group title="Options">
          {showHours && (
            <Option on={filters.hours} onClick={() => onChange({ hours: !filters.hours })} count={hoursCount}>
              Up to {HOURS_LIMIT} h/week
            </Option>
          )}
          <Option on={filters.english} onClick={() => onChange({ english: !filters.english })}>
            English-friendly
          </Option>
          {showGerman && (
            <Option on={filters.german} onClick={() => onChange({ german: !filters.german })} count={germanCount}>
              German B2 is enough
            </Option>
          )}
          {showFresh && (
            <Option on={filters.fresh} onClick={() => onChange({ fresh: !filters.fresh })}>
              Fresh this week
            </Option>
          )}
        </Group>
        {/* Present with the option, so screen readers announce the note when the filter turns on. */}
        {(showHours || showGerman) && (
          <p aria-live="polite" className={filters.hours || filters.german ? "mt-2 text-xs text-muted" : "sr-only"}>
            {filters.hours && filters.german
              ? "Only jobs that state their hours and German level."
              : filters.hours
                ? "Only jobs that state their hours."
                : filters.german
                  ? "Only jobs that state their German level."
                  : ""}
          </p>
        )}
        {showHours && (
          <p className="mt-2 text-xs text-muted">
            International student?{" "}
            <Link href="/guide/" className="focus-ring link-u rounded hover:text-ink">
              How much you may work
            </Link>
          </p>
        )}
      </div>

      <div className="mt-5 flex gap-5 text-sm">
        {!(more && moreActive) && (
          <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="focus-ring hit link-u rounded">
            {more ? "Fewer filters" : "More filters"}
          </button>
        )}
        {activeCount > 0 && (
          <button type="button" onClick={onReset} className="focus-ring hit link-u rounded">
            Clear {activeCount} filter{activeCount === 1 ? "" : "s"}
          </button>
        )}
      </div>
    </div>
  );
}

export function SortSelect({ value, onChange }: { value: Sort; onChange: (s: Sort) => void }) {
  return (
    <label className="flex items-center gap-1.5">
      <span className="sr-only">Sort jobs</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Sort)}
        className="focus-ring min-h-10 cursor-pointer rounded bg-transparent pr-1 text-right text-muted hover:text-ink"
      >
        <option value="newest">Sorted by newest</option>
        <option value="company">Sorted by company</option>
      </select>
    </label>
  );
}
