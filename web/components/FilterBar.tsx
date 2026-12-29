"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { b2IsEnough, HOURS_LIMIT, withinHours, type Filters, type Sort } from "@/lib/filters";
import { ALL_FIELDS, ALL_TYPES, FIELD_LABELS, TYPE_LABELS, type Job } from "@/lib/types";
import { ChevronIcon } from "./Icons";

interface Props {
  filters: Filters;
  jobs: Job[]; // the board's jobs, to hide options that match nothing at all
  matches: (patch: Partial<Filters>) => Job[]; // results if this option were applied to the current filters
  shown: number; // jobs in the list now, for the phone sheet's button
  onChange: (patch: Partial<Filters>) => void;
  onCompany: (company: string) => void;
  onReset: () => void;
  activeCount: number;
  newLabel: string | null; // the "67 new this week" switch; null hides it
  newOn: boolean;
  onNew: () => void;
}

type Menu = "field" | "type" | "company" | "more";

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

const pill = (on: boolean) =>
  `focus-ring inline-flex min-h-10 max-w-[230px] items-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-[15px] font-semibold tracking-[-0.02em] ${
    on ? "border-ink bg-btn text-btn-ink" : "border-line hover:border-ink"
  }`;

/** "Type" when nothing is picked, else the choice itself ("Internship", "Type · 2"). */
const summary = (name: string, picked: string[]) => (picked.length > 1 ? `${name} · ${picked.length}` : (picked[0] ?? name));

/** One row of filter menus above the list. Below lg a menu opens as a sheet from the bottom. */
export function FilterBar({ filters, jobs, matches, shown, onChange, onCompany, onReset, activeCount, newLabel, newOn, onNew }: Props) {
  const [open, setOpen] = useState<Menu | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const close = () => {
    bar.current?.querySelector<HTMLElement>("[aria-expanded=true]")?.focus();
    setOpen(null);
  };
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!bar.current?.contains(e.target as Node)) setOpen(null);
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

  const menu = (id: Menu, name: string, picked: string[], content: () => React.ReactNode) => (
    <div className="lg:relative">
      <button type="button" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)} className={pill(picked.length > 0)}>
        <span className="truncate">{summary(name, picked)}</span>
        <ChevronIcon width={14} height={14} className={`shrink-0 ${open === id ? "rotate-180" : ""}`} />
      </button>
      {open === id && (
        <>
          <div aria-hidden onClick={close} className="fixed inset-0 z-20 bg-black/50 lg:hidden" />
          <div
            role="group"
            aria-label={name}
            className={`z-30 flex flex-col border-line bg-canvas p-3 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:max-h-[75dvh] max-lg:rounded-t-2xl max-lg:border-t max-lg:pb-[max(1rem,env(safe-area-inset-bottom))] lg:absolute lg:top-full lg:mt-2 lg:max-h-[min(420px,60vh)] lg:w-[300px] lg:rounded-xl lg:border lg:shadow-lg ${id === "more" ? "lg:right-0" : "lg:left-0"}`}
          >
            <p className="px-2 pb-1 text-sm font-semibold lg:hidden">{name}</p>
            <div className="min-h-0 overflow-y-auto">{content()}</div>
            <button type="button" onClick={close} className="focus-ring mt-3 min-h-11 shrink-0 rounded-[10px] bg-btn font-semibold text-btn-ink lg:hidden">
              Show {shown} {shown === 1 ? "job" : "jobs"}
            </button>
          </div>
        </>
      )}
    </div>
  );

  const more = [
    filters.hours && `Up to ${HOURS_LIMIT} h/week`,
    filters.english && "English-friendly",
    filters.german && "German B2 is enough",
  ].filter((x): x is string => !!x);

  return (
    <div
      ref={bar}
      role="group"
      aria-label="Filters"
      // Tabbing out closes the menu. Safari gives no relatedTarget on clicks, so null is ignored.
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(null);
      }}
      className="mt-3 flex flex-wrap items-center gap-2"
    >
      {menu("field", "Interest", filters.fields.map((f) => FIELD_LABELS[f]), () => (
        <>
          {ALL_FIELDS.map((f) => (
            <Check key={f} on={filters.fields.includes(f)} count={matches({ fields: [f] }).length} onChange={() => onChange({ fields: toggle(filters.fields, f) })}>
              {FIELD_LABELS[f]}
            </Check>
          ))}
          <p className="px-2 pt-2 text-xs text-muted">Your interests are remembered on this device.</p>
        </>
      ))}
      {menu("type", "Type", filters.types.map((t) => TYPE_LABELS[t]), () =>
        ALL_TYPES.map((t) => (
          <Check key={t} on={filters.types.includes(t)} count={matches({ types: [t] }).length} onChange={() => onChange({ types: toggle(filters.types, t) })}>
            {TYPE_LABELS[t]}
          </Check>
        )),
      )}
      {menu("company", "Company", filters.company ? [filters.company] : [], () => (
        <Companies
          jobs={matches({ company: null })}
          current={filters.company}
          onPick={(company) => {
            close();
            if (company) onCompany(company);
            else onChange({ company: null });
          }}
        />
      ))}
      {menu("more", "More", more, () => (
        <>
          {/* Options no job on this board could match hide, unless they're on. */}
          {(filters.hours || jobs.some(withinHours)) && (
            <Check on={filters.hours} count={matches({ hours: true }).length} onChange={() => onChange({ hours: !filters.hours })}>
              Up to {HOURS_LIMIT} h/week
            </Check>
          )}
          <Check on={filters.english} count={matches({ english: true }).length} onChange={() => onChange({ english: !filters.english })}>
            English-friendly
          </Check>
          {(filters.german || jobs.some(b2IsEnough)) && (
            <Check on={filters.german} count={matches({ german: true }).length} onChange={() => onChange({ german: !filters.german })}>
              German B2 is enough
            </Check>
          )}
          <p className="px-2 pt-2 text-xs text-muted">
            Hours and German level only find jobs that state them. International student?{" "}
            <Link href="/guide/" className="focus-ring link-u rounded hover:text-ink">
              How much you may work
            </Link>
          </p>
        </>
      ))}
      {newLabel && (
        <button type="button" aria-pressed={newOn} onClick={onNew} className={pill(newOn)}>
          <span className="truncate">{newLabel}</span>
        </button>
      )}
      {activeCount > 0 && (
        <button type="button" onClick={onReset} className="focus-ring hit link-u ml-1 rounded text-sm">
          Clear {activeCount} {activeCount === 1 ? "filter" : "filters"}
        </button>
      )}
    </div>
  );
}

function Check({ on, count, onChange, children }: { on: boolean; count: number; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 text-[15px] hover:bg-ink/5 ${count === 0 && !on ? "text-muted" : ""}`}>
      <input type="checkbox" checked={on} onChange={onChange} className="focus-ring size-[18px] accent-orange" />
      <span className="flex-1">{children}</span>
      <span className="text-[13px] text-muted tabular-nums">{count}</span>
    </label>
  );
}

function Companies({ jobs, current, onPick }: { jobs: Job[]; current: string | null; onPick: (company: string | null) => void }) {
  const [find, setFind] = useState("");
  const counts = new Map<string, number>();
  for (const j of jobs) counts.set(j.company, (counts.get(j.company) ?? 0) + 1);
  const q = find.trim().toLowerCase();
  const list = [...counts].filter(([c]) => c.toLowerCase().includes(q)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const row = "focus-ring flex min-h-10 w-full items-center gap-3 rounded-lg px-2 text-left text-[15px] hover:bg-ink/5";
  return (
    <>
      <input
        type="search"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        placeholder="Find a company…"
        aria-label="Find a company"
        className="sticky top-0 mb-1 h-10 w-full rounded-lg border border-line bg-canvas px-3 text-base outline-none placeholder:text-muted focus-visible:border-ink"
      />
      {!q && (
        <button type="button" aria-pressed={!current} onClick={() => onPick(null)} className={`${row} ${current ? "" : "font-semibold"}`}>
          All companies
        </button>
      )}
      {list.map(([company, n]) => (
        <button key={company} type="button" aria-pressed={current === company} onClick={() => onPick(company)} className={`${row} ${current === company ? "font-semibold" : ""}`}>
          <span className="min-w-0 flex-1 truncate">{company}</span>
          <span className="text-[13px] text-muted tabular-nums">{n}</span>
        </button>
      ))}
      {list.length === 0 && <p className="px-2 py-3 text-sm text-muted">No company with that name here.</p>}
    </>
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
