"use client";

import { useCallback, useSyncExternalStore } from "react";

// Application status, next step and notes per saved job, kept in this browser only.
// Same pattern as useBookmarks: an external store over localStorage, every access in try/catch.
const KEY = "dsj:applications:v1";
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

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function valid(v: unknown): v is Application {
  const a = v as Application;
  return (
    !!a &&
    (a.status === null || STATUSES.includes(a.status)) &&
    DAY.test(a.date) &&
    (a.next === undefined || (!!a.next && DAY.test(a.next.date) && typeof a.next.text === "string")) &&
    (a.note === undefined || typeof a.note === "string")
  );
}

function read(): Store {
  if (snapshot) return snapshot;
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    snapshot = Object.fromEntries(Object.entries(raw).filter(([, v]) => valid(v))) as Store;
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
    const { [id]: old, ...rest } = read();
    const entry: Application = { ...(old ?? { status: null, date: today() }), ...patch };
    write(entry.status || entry.next || entry.note ? { ...rest, [id]: entry } : rest);
  }, []);
  /** Set a status (dated today) or clear it with null. */
  const setStatus = useCallback((id: string, status: AppStatus | null) => setTrack(id, { status, date: today() }), [setTrack]);

  return { applications: store, setStatus, setTrack, persistent };
}
