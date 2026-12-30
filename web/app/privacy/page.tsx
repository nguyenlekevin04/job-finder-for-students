import type { Metadata } from "next";
import { ANALYTICS_ON } from "@/lib/analytics";
import { LOGIN_ON } from "@/lib/loginOn";
import { LEGAL_PLACEHOLDERS, OPERATOR } from "@/lib/legal";

// TODO before launch: check this text with a privacy policy generator (e.g. eRecht24)
// and fill in the real data in web/lib/legal.ts. Keep the list of browser storage keys
// in sync with the code (useBookmarks, useApplications, useSavedSearches, useHidden, Welcome, InstallOffer, ThemeToggle, useLastVisit). Also confirm the
// provider details: Vercel's, Supabase's and Umami's addresses, the Supabase project's region,
// and the legal basis for transfers outside the EU (Data Privacy Framework / SCCs).

export const metadata: Metadata = {
  title: "Privacy", // layout template adds " · internstack"
  // Keep the operator's name and address out of search results; the page stays reachable from the footer.
  robots: { index: false, follow: true },
};

const code = "rounded bg-line/60 px-1 font-mono text-[14px]";

const SECTIONS: [string, React.ReactNode][] = [
  [
    "Who is responsible",
    <>
      <p>The controller under the GDPR (DSGVO) for this website is:</p>
      <address className="not-italic">
        {OPERATOR.name}
        <br />
        {OPERATOR.street}
        <br />
        {OPERATOR.city}
        <br />
        <a href={`mailto:${OPERATOR.email}`} className="focus-ring link-u rounded">
          {OPERATOR.email}
        </a>
      </address>
    </>,
  ],
  [
    "Hosting",
    <>
      <p>
        The site is hosted by Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA. When you open a page, Vercel’s
        servers process the data your browser sends with every request: your IP address, the page requested, the time,
        the browser and operating system (user agent) and the referring page. Vercel keeps this in server logs for a short
        time to deliver the site and keep it secure.
      </p>
      <p>
        Legal basis: Art. 6 (1) (f) GDPR, our legitimate interest in a secure, working website. Data may be processed in
        the USA; Vercel is certified under the EU-US Data Privacy Framework and has signed the EU standard contractual
        clauses.
      </p>
    </>,
  ],
  [
    "Loading the jobs",
    <>
      <p>
        The job list is loaded by your browser directly from our database at Supabase (Supabase Inc., 970 Toa Payoh North #07-04, Singapore 318992).
        Like any web request, this sends your IP address and browser details to Supabase, which may log them briefly to run
        and protect the service. The request reads the public job list only and stores nothing about you.
      </p>
      <p>Legal basis: Art. 6 (1) (f) GDPR, our legitimate interest in showing you the jobs.</p>
    </>,
  ],
  [
    "Stored in your browser",
    <>
      <p>A few settings are kept in your browser’s local storage so the site works the way you left it:</p>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          <code className={code}>dsj:bookmarks:v1</code>: the jobs you saved for later, including the ones you added yourself.
        </li>
        <li>
          <code className={code}>dsj:applications:v1</code>: the application status (applied, interview, offer, rejected), the day you
          set it, and the next steps and notes you write for a job.
        </li>
        <li>
          <code className={code}>dsj:searches:v1</code>: the searches you saved (filters and search text) and the date of
          the newest job each one showed, to count new jobs for it.
        </li>
        <li>
          <code className={code}>dsj:hidden:v1</code>: the jobs you marked “Not for me” and the day you did, so they stay
          out of your list.
        </li>
        <li>
          <code className={code}>dsj:welcome:v1</code>: that you finished or skipped “Find my matches”, so it isn’t
          offered again.
        </li>
        <li>
          <code className={code}>dsj:interests:v1</code>: the interests you picked (for example Media &amp; UX), so your board
          opens with them next time.
        </li>
        <li>
          <code className={code}>dsj:skills:v1</code>: the skills you picked in “Find my matches”, to put fitting jobs
          first.
        </li>
        <li>
          <code className={code}>dsj:install:v1</code>: the day you tapped “Not now” on the home-screen offer, so it
          stays away for 30 days.
        </li>
        <li>
          <code className={code}>dsj:theme</code>: light or dark mode, if you picked one.
        </li>
        <li>
          <code className={code}>dsj:lastVisit</code>: the times of your current and previous visit, and the date of the
          newest job you saw on each, to show which jobs are new since then.
        </li>
      </ul>
      <p>
        {LOGIN_ON
          ? "This data stays on your device unless you sign in (see “Your account”)."
          : "This data never leaves your device and is never sent to us."}{" "}
        You can delete it at any time by clearing this site’s
        data in your browser settings.
      </p>
    </>,
  ],
  ...(LOGIN_ON
    ? ([
        [
          "Your account (only if you sign in)",
          <>
            <p>
              The site works without an account. If you choose “Continue with Google”, Google (Google Ireland Limited, Gordon
              House, Barrow Street, Dublin 4, Ireland) confirms who you are and passes on your name, email address, profile
              picture address and Google account number. We never see your password. Google learns that you signed in here.
            </p>
            <p>
              Your account then holds the jobs you saved, your application status, next steps and notes, and the skills and
              interests you picked, so they’re the same on all your devices. It is stored at Supabase, our database provider
              (see “Loading the jobs”). Please don’t write sensitive data about yourself or others into the notes. Saved
              searches, hidden jobs and settings stay on the device. The sign-in itself is kept in your browser’s local
              storage (<code className={code}>internstack-auth</code>, <code className={code}>internstack-sync</code>).
            </p>
            <p>
              We keep it until you delete it: “Delete my account” on the account page removes the account and everything in it
              at once. Signing out removes the data from that device only. Legal basis: Art. 6 (1) (b) GDPR, providing the
              account you asked for.
            </p>
          </>,
        ],
      ] as [string, React.ReactNode][])
    : []),
  ...(ANALYTICS_ON
    ? ([
        [
          "Usage statistics",
          <>
            <p>
              To learn which parts of the board help students, we count visits with Umami (Umami Software, Inc., USA), a
              cookieless analytics service. It counts which pages are opened, the referring site, the browser and operating
              system, device type, screen size, language and approximate location (country, region, city), which filters are turned on (for example “Werkstudent” or “Up to 20 h/week”, never what you
              type into search) and clicks on the Apply button with the job board the link goes to (for a job you added yourself only “own”), that a search was saved (not which one) that a deadline was added to a calendar, clicks on the feedback and report links, that alerts were turned on, clicks on “Read in English”, that this week’s jobs were copied or shared (not which ones), that a job was hidden (not which one), that the “All jobs at …” filter or the company or country menu was used (not for which), that a “Similar jobs” suggestion was opened (not which one), that a suggestion under a short list was used (not which one), whether “Find my matches” was finished or skipped (not your answers) and that the home-screen offer was used.
            </p>
            <p>
              Umami sets no cookies and stores nothing in your browser. It doesn’t store your IP address; it only uses it,
              together with your browser details and a value that changes every day, to count a visit once. That way we see
              totals, never a profile of you, and you can’t be followed across sites or days. If your browser sends “Do Not
              Track”, you aren’t counted at all.
            </p>
            <p>Legal basis: Art. 6 (1) (f) GDPR, our legitimate interest in improving the site with anonymous totals.</p>
          </>,
        ],
      ] as [string, React.ReactNode][])
    : []),
  [
    ANALYTICS_ON ? "No cookies, no profiles" : "No cookies, no tracking",
    <>
      <p>
        This site sets no cookies and uses no {ANALYTICS_ON ? "other analytics, " : "analytics, "}tracking pixels,
        advertising or social media plugins. Links to job postings open the employer’s or job board’s site, where their
        own privacy policy applies.
      </p>
    </>,
  ],
  [
    "Job alerts (push notifications)",
    <>
      <p>
        If you turn on “Get daily alerts”, your browser creates a push address at its push service (Google, Mozilla,
        Apple or Microsoft, depending on the browser) and we store it in our database at Supabase together with two
        technical keys, the board, job types and fields you chose, and the date of the last alert. Once a day, if new
        jobs match, we send one notification through that push service. We store no name, no email and nothing else
        about you.
      </p>
      <p>
        “Turn off” deletes the entry right away; it is also deleted when the push service tells us the address no longer
        works. You can block notifications for this site in your browser at any time. Legal basis: your consent, Art. 6
        (1) (a) GDPR, which you give by turning alerts on and can withdraw by turning them off.
      </p>
    </>,
  ],
  [
    "Read in English",
    <>
      <p>
        “Read in English” opens the original job posting in Google Translate (Google Ireland Ltd., Gordon House, Barrow
        Street, Dublin 4, Ireland) in a new tab. Only when you click it, Google receives the posting’s address and the
        data your browser sends with any request; Google’s privacy policy applies there. We send Google nothing about you.
      </p>
    </>,
  ],
  [
    "Feedback by email",
    <>
      <p>
        “Send feedback” and “Report a problem” open your own email app with our address. If you send the email, we
        receive your address and what you write, use it only to answer and improve the board, and delete it when it’s
        no longer needed. Legal basis: Art. 6 (1) (f) GDPR.
      </p>
    </>,
  ],
  [
    "Your rights",
    <>
      <p>Under the GDPR you have the right to:</p>
      <ul className="list-disc space-y-1 pl-5">
        <li>access the data we hold about you (Art. 15),</li>
        <li>have it corrected (Art. 16) or erased (Art. 17),</li>
        <li>restrict its processing (Art. 18),</li>
        <li>receive it in a portable format (Art. 20),</li>
        <li>object to processing based on legitimate interest (Art. 21).</li>
      </ul>
      <p>To use these rights, email the address above.</p>
      <p>
        You also have the right to complain to a data protection supervisory authority. For us this is the Sächsische
        Datenschutz- und Transparenzbeauftragte, Devrientstraße 5, 01067 Dresden (
        <a href="https://www.datenschutz.sachsen.de/" target="_blank" rel="noreferrer" className="focus-ring link-u rounded">
          datenschutz.sachsen.de
        </a>
        ).
      </p>
    </>,
  ],
];

export default function PrivacyPage() {
  return (
    <div className="max-w-4xl pt-10 pb-16 lg:pt-12">
      <p className="text-[13px] font-semibold text-muted">Datenschutzerklärung</p>
      <h1 className="text-[44px] leading-[0.96] font-semibold tracking-[-0.05em] sm:text-[56px]">
        Your <span className="font-serif text-[1.12em] font-normal tracking-[-0.02em] text-orange-text">privacy</span>.
      </h1>
      <p className="mt-4 max-w-md text-[17px] leading-snug text-muted">{LOGIN_ON ? "No account needed" : "No account"}, no cookies, {ANALYTICS_ON ? "no profiles of you" : "no tracking"}. Here’s
        what does happen.</p>
      {LEGAL_PLACEHOLDERS && (
        <p role="note" className="mt-6 border-l-2 border-rule pl-3 text-sm text-muted">
          Draft: the contact details below are placeholders and will be filled in before launch.
        </p>
      )}

      <div className="mt-10 max-w-[65ch]">
        {SECTIONS.map(([title, body], i) => (
          <section key={title} className="border-t-[1.5px] border-rule py-6">
            <span className="text-[13px] text-muted tabular-nums">{String(i + 1).padStart(2, "0")}</span>
            <h2 className="mt-1 text-xl font-semibold tracking-[-0.03em]">{title}</h2>
            <div className="mt-2 space-y-3 text-[16px] leading-relaxed text-ink">{body}</div>
          </section>
        ))}
        <p className="mt-8 text-xs text-muted">Last updated 17 Nov 2026</p>
      </div>
    </div>
  );
}
