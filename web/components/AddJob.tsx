"use client";

import { useRef, useState } from "react";
import { localDay } from "@/lib/format";
import { httpsUrl, ownJob } from "@/lib/tracker";
import type { Job } from "@/lib/types";

const field = "focus-ring min-h-11 w-full rounded-lg border border-line bg-canvas px-3 text-base text-ink";

/** Tracks a job found on another site, next to the saved ones. */
export function AddJob({ onAdd }: { onAdd: (job: Job) => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (!open) {
    return (
      <button ref={button} type="button" onClick={() => setOpen(true)} className="focus-ring hit link-u mt-6 rounded text-[15px] font-semibold">
        Add a job from another site
      </button>
    );
  }
  return (
    <form
      aria-label="Add a job"
      className="mt-6 grid max-w-xl gap-3 rounded-xl border border-line p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const text = (name: string) => String(form.get(name) ?? "");
        const url = httpsUrl(text("url"));
        if (!url) {
          setError(true);
          return;
        }
        onAdd(ownJob(text("title"), text("company"), url, crypto.randomUUID(), localDay(new Date())));
        setError(false);
        setOpen(false);
      }}
    >
      <label className="grid gap-1 text-[13px] text-muted">
        Job title
        <input name="title" required pattern=".*\S.*" maxLength={150} autoFocus className={field} />
      </label>
      <label className="grid gap-1 text-[13px] text-muted">
        Company
        <input name="company" required pattern=".*\S.*" maxLength={100} className={field} />
      </label>
      <label className="grid gap-1 text-[13px] text-muted">
        Link to the posting
        <input name="url" type="url" required placeholder="https://…" maxLength={1000} className={field} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-orange-text">
          The link must start with https://
        </p>
      )}
      <div className="flex items-center gap-5">
        <button type="submit" className="focus-ring min-h-11 rounded-[10px] bg-btn px-5 text-[15px] font-semibold text-btn-ink">
          Add job
        </button>
        <button type="button" onClick={() => {
            setError(false);
            setOpen(false);
            requestAnimationFrame(() => button.current?.focus());
          }}
          className="focus-ring hit link-u rounded text-muted hover:text-ink">
          Cancel
        </button>
      </div>
    </form>
  );
}
