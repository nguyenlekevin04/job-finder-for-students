"use client";

import { useCallback, useSyncExternalStore } from "react";

// Application status, next step and notes per saved job, kept in this browser only.
// Same pattern as useBookmarks: an external store over localStorage, every access in try/catch.
export const APPLICATIONS_KEY = "dsj:applications:v1";
const KEY = APPLICATIONS_KEY;
const EVENT = "dsj:applications";

export const STATUSES = ["applied", "interview", "offer", "rejected"] as const;
export type AppStatus = (typeof STATUSES)[number];
export const STATUS_LABELS: Record<AppStatus, string> = {
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
};

export interface Application {
  status: AppStatus | null; // null = not applied, but there is a note or a next step
  date: string; // "YYYY-MM-DD", the day the status was set
  next?: { date: string; text: string };
  note?: string;
}
type Store = Record<string, Application>;

const EMPTY: Store = {};
let snapshot: Store | null = null;
let persistent = true; // false once a write failed (private mode, blocked storage)

export const DAY = /^\d{4}-\d{2}-\d{2}$/;

function valid(v: unknown): v is Application {
  const a = v as Application;
  return (
    !!a &&
    (a.status === null || STATUSES.includes(a.status)) &&
    DAY.test(a.date)
  );
}

/** A broken next step or note is dropped alone, never the rest of the entry. */
function clean({ status, date, next, note }: Application): Application {
  const okNext = !!next && DAY.test(next.date) && typeof next.text === "string";
  return { status, date, ...(okNext && { next }), ...(typeof note === "string" && { note }) };
}

export const cleanApplications = (raw: Record<string, unknown>): Store =>
  Object.fromEntries(Object.entries(raw).flatMap(([id, v]) => (valid(v) ? [[id, clean(v)]] : [])));

function read(): Store {
  if (snapshot) return snapshot;
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    snapshot = cleanApplications(raw);
  } catch {
    snapshot = EMPTY;
  }
  return snapshot;
}

function write(next: Store) {
  snapshot = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
    persistent = true;
  } catch {
    persistent = false; // keep the in-memory copy for this visit
  }
  window.dispatchEvent(new Event(EVENT));
}

/** For lib/account.ts: what the student tracked on another device. */
export const replaceApplications = (next: Store) => write(next);

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      snapshot = null; // changed in another tab
      onChange();
    }
  };
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function today(): string {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

export function useApplications() {
  const store = useSyncExternalStore(subscribe, read, () => EMPTY);

  /** Change a job's entry; one without status, next step and note goes away. */
  const setTrack = useCallback((id: string, patch: Partial<Application>) => {
    if (persistent) snapshot = null; // another tab may have written while nothing here listened
    const { [id]: old, ...rest } = read();
    const entry: Application = { ...(old ?? { status: null, date: today() }), ...patch };
    write(entry.status || entry.next || entry.note ? { ...rest, [id]: entry } : rest);
  }, []);
  /** Set a status (dated today) or clear it with null. */
  const setStatus = useCallback((id: string, status: AppStatus | null) => setTrack(id, { status, date: today() }), [setTrack]);

  /** Forget entries for good (own jobs that were removed). */
  const forget = useCallback((ids: string[]) => {
    if (persistent) snapshot = null;
    const old = read();
    if (ids.some((id) => id in old)) write(Object.fromEntries(Object.entries(old).filter(([id]) => !ids.includes(id))));
  }, []);

  return { applications: store, forget, setStatus, setTrack, persistent };
}
