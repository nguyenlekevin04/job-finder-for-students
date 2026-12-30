"use client";

import { useId, useState } from "react";
import { STATUS_LABELS, STATUSES, useApplications, type AppStatus } from "@/lib/useApplications";

const field = "focus-ring min-h-10 rounded-lg border border-line bg-canvas px-2.5 text-base sm:text-[15px]";

/** The student's own notes on a saved job: status, next step and free text. Saved as they type, in this browser only. */
export function Tracker({ id }: { id: string }) {
  const { applications, setStatus, setTrack } = useApplications();
  const app = applications[id];
  const uid = useId();
  // The text of a next step waits here until it has a date.
  const [text, setText] = useState(app?.next?.text ?? "");
  return (
    <div role="group" aria-label="My application" className="mt-5 grid gap-3 rounded-xl bg-ink/5 p-4 sm:grid-cols-2">
      <label className="grid gap-1 text-[13px] text-muted">
        Status
        <select value={app?.status ?? ""} onChange={(e) => setStatus(id, (e.target.value || null) as AppStatus | null)} className={`${field} font-semibold text-ink`}>
          <option value="">Not applied</option>
          {STATUSES.map((st) => (
            <option key={st} value={st}>
              {STATUS_LABELS[st]}
            </option>
          ))}
        </select>
      </label>
      <div role="group" aria-labelledby={`${uid}-next`} className="grid gap-1 text-[13px] text-muted">
        <span id={`${uid}-next`}>Next step</span>
        <div className="flex gap-2">
          <input
            value={text}
            maxLength={80}
            placeholder="Interview, call…"
            aria-label="What"
            onChange={(e) => {
              setText(e.target.value);
              if (app?.next) setTrack(id, { next: { ...app.next, text: e.target.value } });
            }}
            className={`${field} min-w-0 flex-1 text-ink`}
          />
          <input
            type="date"
            value={app?.next?.date ?? ""}
            aria-label="When"
            onChange={(e) => setTrack(id, { next: e.target.value ? { date: e.target.value, text } : undefined })}
            className={`${field} w-[140px] text-ink`}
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
