"use client";

import { useId, useState } from "react";
import { DAY, STATUS_LABELS, STATUSES, useApplications, type AppStatus } from "@/lib/useApplications";

const field = "focus-ring min-h-10 rounded-lg border border-line bg-canvas px-2.5 text-base sm:text-[15px]";

/** The student's own notes on a saved job: status, next step and free text. Saved as they type, in this browser only. */
export function Tracker({ id }: { id: string }) {
  const { applications, setStatus, setTrack } = useApplications();
  const app = applications[id];
  const uid = useId();
  // The text of a next step waits here until it has a date.
  const [draft, setText] = useState("");
  const text = app?.next?.text ?? draft;
  return (
    <div role="group" aria-label="My application" className="mt-5 grid grid-cols-1 gap-3 rounded-xl bg-ink/5 p-4 sm:grid-cols-2">
      <label className="grid gap-1 text-[13px] text-muted">
        Status
        <select value={app?.status ?? ""} onChange={(e) => {
            const select = e.currentTarget;
            setStatus(id, (select.value || null) as AppStatus | null);
            requestAnimationFrame(() => select.focus()); // the row moves to its new group, which drops focus
          }} className={`${field} font-semibold text-ink`}>
          <option value="">Not applied</option>
          {STATUSES.map((st) => (
            <option key={st} value={st}>
              {STATUS_LABELS[st]}
            </option>
          ))}
        </select>
      </label>
      <div role="group" aria-labelledby={`${uid}-next`} className="grid grid-cols-1 gap-1 text-[13px] text-muted">
        <span id={`${uid}-next`}>Next step</span>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={text}
            maxLength={80}
            placeholder="Interview, call…"
            aria-label="What"
            onChange={(e) => {
              setText(e.target.value);
              if (app?.next) setTrack(id, { next: { ...app.next, text: e.target.value } });
            }}
            className={`${field} min-w-0 text-ink sm:flex-1`}
          />
          <input
            type="date"
            max="9999-12-31"
            value={app?.next?.date ?? ""}
            aria-label="When"
            onChange={(e) => {
              const date = e.target.value;
              if (date && !DAY.test(date)) return;
              setText(text); // keeps the words when the date is cleared
              setTrack(id, { next: date ? { date, text } : undefined });
            }}
            className={`${field} text-ink sm:w-[140px]`}
          />
        </div>
        {text.trim() && !app?.next && <span role="status">Pick a date to save this step.</span>}
      </div>
      <label className="grid gap-1 text-[13px] text-muted sm:col-span-2">
        Notes
        <textarea
          rows={2}
          value={app?.note ?? ""}
          maxLength={2000}
          placeholder="Contact, questions, salary…"
          onChange={(e) => setTrack(id, { note: e.target.value })}
          className={`${field} py-2 text-ink`}
        />
      </label>
    </div>
  );
}
