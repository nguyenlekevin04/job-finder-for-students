// The interests (fields) a student picked, so their board opens with them next time. Kept in this browser, and in their account if they sign in.
import type { Filters } from "./filters";
import { getPref, setPref } from "./prefs";
import { ALL_FIELDS, type Field } from "./types";

export const INTERESTS_KEY = "dsj:interests:v1";

export function rememberInterests(fields: Field[]): void {
  setPref(INTERESTS_KEY, fields.join(","));
  if (typeof window !== "undefined") window.dispatchEvent?.(new Event("dsj:profile"));
}

export function storedInterests(): Field[] {
  if (typeof window === "undefined") return [];
  const stored = (getPref(INTERESTS_KEY) ?? "").split(",");
  return ALL_FIELDS.filter((f) => stored.includes(f));
}

/** A plain board link opens with the stored interests. Any query string (a shared link) is shown exactly as sent. */
export function withInterests(filters: Filters, query: string): Filters {
  return query ? filters : { ...filters, fields: storedInterests() };
}
