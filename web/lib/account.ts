"use client";

// Optional account: Google sign-in through Supabase Auth, and saved jobs, applications, skills and
// interests kept the same on every device. localStorage stays the source the pages read; signed in,
// it is merged with the student's own rows in user_items (supabase/schema.sql).
import type { AuthClient } from "@supabase/auth-js";
import { useSyncExternalStore } from "react";
import { INTERESTS_KEY, rememberInterests, storedInterests } from "./interests";
import { AUTH_URL, LOGIN_ON } from "./loginOn";
import { rememberSkills, SKILLS_KEY, storedSkills } from "./match";
import { canon, ITEM_ID, merge, validJob, type Base, type Items } from "./sync";
import { ALL_FIELDS, type Field, type Job } from "./types";
import { APPLICATIONS_KEY, cleanApplications, replaceApplications, type Application } from "./useApplications";
import { BOOKMARKS_KEY, replaceBookmarks } from "./useBookmarks";

const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

// Not "dsj:": lib/legacyHost.ts carries those keys between addresses, and a sign-in must never travel.
const SESSION = "internstack-auth";
const BASE = "internstack-sync"; // {uid, rows}: what this device and the account both had last

export interface Account {
  status: "loading" | "out" | "in";
  email: string;
  sync: "syncing" | "saved" | "error";
}
const LOADING: Account = { status: "loading", email: "", sync: "syncing" };
let account = LOADING;
const listeners = new Set<() => void>();
function set(patch: Partial<Account>) {
  account = { ...account, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useAccount = () => useSyncExternalStore(subscribe, () => account, () => LOADING);

let client: Promise<InstanceType<typeof AuthClient>> | null = null;
/** Loaded only for students who sign in or are signed in. */
function auth(): Promise<InstanceType<typeof AuthClient>> {
  client ??= import("@supabase/auth-js").then(
    ({ AuthClient }) =>
      new AuthClient({ url: `${AUTH_URL}/auth/v1`, headers: { apikey: KEY }, storageKey: SESSION, flowType: "pkce", detectSessionInUrl: true }),
  );
  return client;
}

const hasSession = () => {
  try {
    return localStorage.getItem(SESSION) !== null;
  } catch {
    return false;
  }
};

let started = false;
/** Once per page load. `page` = the account page, where Google sends the student back to. */
export function startAccount(page: boolean) {
  if (!LOGIN_ON || started) return;
  if (!page && !hasSession()) return set({ status: "out" });
  started = true;
  void auth().then((a) => {
    a.onAuthStateChange((event, session) => {
      if (session) {
        set({ status: "in", email: session.user.email ?? "" });
        if (event !== "TOKEN_REFRESHED") schedule(0); // not in here: the client is locked during this call
      } else if (event === "SIGNED_OUT" || event === "INITIAL_SESSION") set({ status: "out", email: "" });
    });
  });
  for (const e of ["dsj:bookmarks", "dsj:applications", "dsj:profile"]) window.addEventListener(e, () => !applying && schedule(1500));
  window.addEventListener("online", () => schedule(0));
  document.addEventListener("visibilitychange", () => schedule(0)); // leaving: send the rest; back: get what's new
}

export async function signIn() {
  const { error } = await (await auth()).signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/account/`,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error) throw error;
}

/** Signs out and takes the account's data off this device. False: the last changes aren't in the account yet. */
export async function signOut(force = false): Promise<boolean> {
  clearTimeout(timer);
  if (!force && !(await syncNow())) return false;
  await (await auth()).signOut({ scope: "local" });
  localStorage.removeItem(BASE); // first: without it, an empty device never reads as "deleted everything"
  apply({});
  return true;
}

/** Deletes the account and everything stored in it. This device keeps its copy. */
export async function deleteAccount() {
  clearTimeout(timer);
  await running;
  await request("rpc/delete_account", { method: "POST", body: "{}" });
  await (await auth()).signOut({ scope: "local" });
  localStorage.removeItem(BASE);
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await (await auth()).getSession();
  if (!data.session) throw new Error("signed out");
  const res = await fetch(`${AUTH_URL}/rest/v1/${path}`, {
    ...init,
    cache: "no-store",
    headers: { apikey: KEY, Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json", ...init.headers },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

/** This device's items. Broken JSON throws, so it never reads as "the student deleted everything". */
function readLocal(): Items {
  const json = (key: string) => JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
  const items: Items = {};
  for (const [id, job] of Object.entries(json(BOOKMARKS_KEY))) items[`job:${id}`] = job;
  for (const [id, app] of Object.entries(cleanApplications(json(APPLICATIONS_KEY)))) items[`app:${id}`] = app;
  if (storedSkills().length) items.skills = storedSkills();
  if (storedInterests().length) items.interests = storedInterests();
  return valid(items);
}

const valid = (items: Items): Items =>
  Object.fromEntries(
    Object.entries(items).filter(([id, v]) => {
      if (!ITEM_ID.test(id)) return false;
      if (id.startsWith("job:")) return validJob(v, id.slice(4));
      if (id.startsWith("app:")) return "x" in cleanApplications({ x: v });
      return Array.isArray(v) && v.every((s) => typeof s === "string");
    }),
  );

let applying = false;
function apply(items: Items) {
  const part = <T,>(prefix: string) =>
    Object.fromEntries(Object.entries(items).flatMap(([id, v]) => (id.startsWith(prefix) ? [[id.slice(4), v as T]] : [])));
  applying = true;
  replaceBookmarks(part<Job>("job:")); // before the applications: notes of an own job without its job are cleaned up
  replaceApplications(part<Application>("app:"));
  rememberSkills((items.skills as string[]) ?? []);
  rememberInterests(((items.interests as Field[]) ?? []).filter((f) => ALL_FIELDS.includes(f)));
  applying = false;
}

function readBase(uid: string): Base {
  const stored = JSON.parse(localStorage.getItem(BASE) ?? "null") as { uid: string; rows: Base } | null;
  if (!stored) return {};
  if (stored.uid !== uid) {
    apply({}); // another account's data, left by a session that expired: never mix the two
    return {};
  }
  // A store that is gone altogether (not just empty) was cleared, not emptied by the student.
  const gone = (id: string) =>
    localStorage.getItem(id.startsWith("job:") ? BOOKMARKS_KEY : id.startsWith("app:") ? APPLICATIONS_KEY : id === "skills" ? SKILLS_KEY : INTERESTS_KEY) === null;
  return Object.fromEntries(Object.entries(stored.rows).filter(([id]) => !gone(id)));
}

// shortcut: a change made on two devices within the same second can overwrite one of them; add row versions if it ever matters
async function syncOnce() {
  const { data } = await (await auth()).getSession();
  if (!data.session) return;
  const uid = data.session.user.id;
  const rows = (await (await request("user_items?select=id,data")).json()) as { id: string; data: unknown }[];
  if (!hasSession()) return; // signed out in another tab meanwhile
  const base = readBase(uid);
  const local = readLocal();
  const { items, push, remove } = merge(base, local, valid(Object.fromEntries(rows.map((r) => [r.id, r.data]))));
  if (canon(items) !== canon(local)) {
    apply(items);
    const kept = readLocal();
    if (Object.keys(items).some((id) => !(id in kept))) throw new Error("storage full"); // else the next sync would delete them
  }
  if (push.length) {
    await request("user_items?on_conflict=user_id,id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(push.map((id) => ({ user_id: uid, id, data: items[id] }))),
    });
  }
  for (let i = 0; i < remove.length; i += 50) {
    await request(`user_items?id=in.(${remove.slice(i, i + 50).map((id) => encodeURIComponent(`"${id}"`)).join(",")})`, { method: "DELETE" });
  }
  if (!hasSession()) return;
  localStorage.setItem(BASE, JSON.stringify({ uid, rows: Object.fromEntries(Object.entries(items).map(([id, v]) => [id, canon(v)])) }));
}

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<boolean> | null = null;

function schedule(ms: number) {
  if (account.status !== "in") return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), ms);
}

/** One at a time; true when everything is in the account. */
export async function syncNow(): Promise<boolean> {
  while (running) await running;
  set({ sync: "syncing" });
  running = syncOnce().then(
    () => true,
    () => false,
  );
  const ok = await running;
  running = null;
  set({ sync: ok ? "saved" : "error" });
  return ok;
}
