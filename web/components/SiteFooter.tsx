"use client";

import Link from "next/link";
import { track } from "@/lib/analytics";
import { feedbackHref } from "@/lib/legal";
import { LOGIN_ON } from "@/lib/loginOn";
import { useJobsFile } from "@/lib/useJobs";

const SOURCE_LINKS: Record<string, string> = {
  Arbeitsagentur: "https://www.arbeitsagentur.de/jobsuche/",
  Arbeitnow: "https://www.arbeitnow.com/",
  "TU Dresden": "https://tu-dresden.de/tu-dresden/arbeiten-an-der-tud/stellenangebote",
  Fraunhofer: "https://jobs.fraunhofer.de/",
  HZDR: "https://www.hzdr.de/db/Cms?pNid=490",
};

const STEPS = [
  ["Collected every morning", "Job boards, employers and research institutes in Dresden, Leipzig, Chemnitz and Berlin are checked once a day. Jobs that have closed are removed the same morning."],
  ["Filtered for students", "Only Werkstudent roles, internships and thesis topics in AI, data, software and embedded systems make the cut."],
  LOGIN_ON
    ? ["Saved for you", "Saved jobs and applications stay on this device. Sign in if you want them on all your devices."]
    : ["Saved in your browser", "Saved jobs, searches and application status stay on this device. No account needed."],
];

export function SiteFooter() {
  const { state } = useJobsFile();
  const sources = state.status === "ready" ? state.data.sources : null;

  return (
    <footer id="about" className="mx-auto w-full max-w-7xl scroll-mt-6 px-4 sm:px-8 lg:px-10">
      <div className="border-t-[1.5px] border-rule py-12">
        <h2 className="text-3xl font-semibold tracking-[-0.045em] sm:text-4xl">
          How it <span className="font-serif text-[1.1em] font-normal tracking-[-0.02em] text-orange-text">works</span>
        </h2>
        <ol className="mt-8 grid gap-8 sm:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title}>
              <span className="text-[13px] text-muted tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-1 text-lg font-semibold tracking-[-0.03em]">{title}</h3>
              <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{text}</p>
            </li>
          ))}
        </ol>

        <div className="mt-10 rounded-[14px] border-[1.5px] border-rule px-5 py-4 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <p className="text-[15px] leading-snug">
            <b className="font-semibold">Missing something?</b>{" "}
            <span className="text-muted">Tell us what would make this board more useful for you. Every message is read.</span>
          </p>
          <a
            href={feedbackHref("Feedback on the student job board")}
            onClick={() => track("feedback")}
            className="focus-ring mt-3 inline-flex shrink-0 rounded-[10px] bg-btn px-4 py-2.5 text-[15px] font-semibold tracking-[-0.02em] text-btn-ink hover:opacity-90 sm:mt-0"
          >
            Send feedback
          </a>
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-line pt-6 text-sm text-muted md:flex-row md:items-start md:justify-between">
          <ul className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Data sources">
            {Object.entries(SOURCE_LINKS).map(([name, url]) => {
              const s = sources?.[name];
              const dot = !s ? "bg-line" : s.ok ? "bg-live" : s.skipped ? "bg-muted/50" : "bg-red-500";
              const title = !s ? "" : s.ok ? `${s.count} postings checked` : s.skipped ? "Not enabled" : `Failed last run: ${s.error ?? ""}`;
              return (
                <li key={name} className="flex items-center gap-2" title={title}>
                  <span className={`size-1.5 rounded-full ${dot}`} />
                  <a href={url} target="_blank" rel="noreferrer" className="hover:text-ink hover:underline">
                    {name}
                  </a>
                </li>
              );
            })}
          </ul>
          <p className="max-w-md text-xs leading-relaxed">
            Matched by keywords, so a few may be off. Check the original posting before applying. Remote jobs come from{" "}
            <a className="underline hover:text-ink" href="https://www.arbeitnow.com/" target="_blank" rel="noreferrer">
              Arbeitnow
            </a>
            .
          </p>
        </div>

        <nav aria-label="More" className="mt-6 flex gap-5 text-sm text-muted">
          <Link href="/guide/" className="focus-ring hit rounded hover:text-ink hover:underline">
            Work rules
          </Link>
          <Link href="/guide/#pay" className="focus-ring hit rounded hover:text-ink hover:underline">
            Fair pay
          </Link>
          <Link href="/imprint/" className="focus-ring hit rounded hover:text-ink hover:underline">
            Imprint
          </Link>
          <Link href="/privacy/" className="focus-ring hit rounded hover:text-ink hover:underline">
            Privacy
          </Link>
        </nav>
      </div>
    </footer>
  );
}
