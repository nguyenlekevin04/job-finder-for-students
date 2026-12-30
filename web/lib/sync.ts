// Which version of a saved thing wins when this device and the account differ. Pure; lib/account.ts does the talking.
//
// Three-way merge: `base` is what both sides had after the last sync, so a thing missing on one side
// was deleted there if the base had it, and is new on the other side if it didn't.
import type { Application } from "./useApplications";
import type { Job } from "./types";

/** "job:<id>", "app:<id>", "skills" or "interests" -> value (one row each in the user_items table). */
export type Items = Record<string, unknown>;
/** Item -> canonical text of the version both sides had. */
export type Base = Record<string, string>;

export const ITEM_ID = /^((job|app):[A-Za-z0-9_-]{1,80}|skills|interests)$/;

/** JSON with sorted keys: Postgres stores objects in its own key order. */
export function canon(v: unknown): string {
  return JSON.stringify(v, (_, x: unknown) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x,
  );
}

/** Both sides changed the same thing: keep everything the student typed. */
function combine(id: string, mine: unknown, theirs: unknown): unknown {
  if (id.startsWith("app:")) {
    const [a, b] = [mine as Application, theirs as Application];
    const [newer, older] = b.date > a.date ? [b, a] : [a, b];
    const [n, o] = [newer.note ?? "", older.note ?? ""];
    const note = n.includes(o) ? n : o.includes(n) ? o : [...`${n}\n${o}`].slice(0, 3500).join("");
    const next = newer.next ?? older.next;
    return { status: newer.status ?? older.status, date: newer.date, ...(next && { next }), ...(note && { note }) };
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) return [...new Set([...mine, ...theirs])];
  return theirs;
}

export function merge(base: Base, local: Items, remote: Items): { items: Items; push: string[]; remove: string[] } {
  const items: Items = {};
  const push: string[] = [];
  const remove: string[] = [];
  for (const id of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const L = id in local ? canon(local[id]) : undefined;
    const R = id in remote ? canon(remote[id]) : undefined;
    const B: string | undefined = base[id];
    if (L === R || L === B) {
      if (R !== undefined) items[id] = remote[id];
    } else if (R === B) {
      if (L !== undefined) {
        items[id] = local[id];
        push.push(id);
      } else remove.push(id);
    } else if (L === undefined) items[id] = remote[id]; // deleted here, changed there: the change wins
    else {
      items[id] = R === undefined ? local[id] : combine(id, local[id], remote[id]);
      if (canon(items[id]) !== R) push.push(id);
    }
  }
  return { items, push, remove };
}

const day = (v: unknown) => v == null || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v));
const number = (v: unknown) => v == null || Number.isFinite(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** A stored job the pages can show: complete, and with https links only. */
export function validJob(v: unknown, id: string): v is Job {
  const j = v as Job;
  return (
    !!j && j.id === id && [j.title, j.company, j.location, j.snippet].every((s) => typeof s === "string") &&
    !!j.firstSeen && [j.firstSeen, j.postedAt, j.deadline].every(day) && [j.hoursMin, j.hoursMax, j.payAmount].every(number) &&
    strings(j.types) && strings(j.fields) && (j.cities === undefined || strings(j.cities)) && (j.skills == null || strings(j.skills)) &&
    Array.isArray(j.links) && j.links.length > 0 && j.links.every((l) => typeof l?.source === "string" && typeof l.url === "string" && /^https:\/\//.test(l.url))
  );
}

/** Over the database's 16,000 bytes per row, with room for the spaces Postgres adds. */
export const tooBig = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length > 14_000;

/**
 * What stays on a device where another account was in use: only what that account never knew. An edited
 * note about one of its jobs is still that student's, so it goes too.
 */
export function withoutOther(local: Items, rows: Base): Items {
  const known = new Set(Object.keys(rows).map((id) => id.replace(/^(job|app):/, "")));
  return Object.fromEntries(Object.entries(local).filter(([id]) => !known.has(id.replace(/^(job|app):/, ""))));
}
