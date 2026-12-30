import { daysUntil, formatDate } from "./format";
import type { Job } from "./types";
import type { Application } from "./useApplications";

/** Days without an answer after which following up is normal. */
export const FOLLOW_UP_DAYS = 14;

export const OWN = "own-";
/** A job the student added from another site: never in the daily data, so never "closed". */
export const isOwn = (job: Job) => job.id.startsWith(OWN);

/** An https link, or null. Only these end up in href. */
export function httpsUrl(text: string): URL | null {
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export function ownJob(title: string, company: string, url: URL, id: string, today: string): Job {
  return {
    id: OWN + id, title: title.trim(), company: company.trim(), location: "", remote: false, type: "internship", types: [], fields: [],
    englishFriendly: true, postedAt: null, deadline: null, firstSeen: today, lastSeen: today,
    links: [{ source: url.hostname.replace(/^www\./, ""), url: url.href }], snippet: "",
  };
}

/** What to do about this job now, with the days left (negative = overdue) to sort by; null = nothing. */
export function todo(job: Job, app: Application | undefined, closed: boolean): { text: string; days: number } | null {
  if (app?.status === "rejected") return null;
  if (app?.next) {
    const days = daysUntil(app.next.date);
    const what = app.next.text || "Next step";
    if (days < 0) return { text: `${what} was on ${formatDate(app.next.date)}. How did it go?`, days };
    return { text: `${what} ${days === 0 ? "today" : days === 1 ? "tomorrow" : `on ${formatDate(app.next.date)}`}`, days };
  }
  if (app?.status === "applied") {
    const waited = -daysUntil(app.date);
    return waited >= FOLLOW_UP_DAYS ? { text: `No answer for ${waited} days. Follow up?`, days: 0 } : null;
  }
  if (!app?.status && !closed && job.deadline) {
    const days = daysUntil(job.deadline);
    if (days >= 0 && days <= 7) return { text: `Apply ${days === 0 ? "today" : `by ${formatDate(job.deadline)}`}`, days };
  }
  return null;
}
