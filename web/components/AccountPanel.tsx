"use client";

import Link from "next/link";
import { useState } from "react";
import { deleteAccount, signIn, signOut, syncNow, useAccount } from "@/lib/account";
import { LOGIN_ON } from "@/lib/loginOn";

const main = "focus-ring min-h-12 w-full rounded-[10px] bg-btn px-5 text-base font-semibold text-btn-ink hover:opacity-90 disabled:opacity-60 sm:w-auto";
const quiet = "focus-ring min-h-12 w-full rounded-[10px] border-[1.5px] border-line px-5 text-base font-semibold hover:border-ink disabled:opacity-60 sm:w-auto";

export function AccountPanel() {
  const { status, email, sync } = useAccount();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Google sends the student back with ?error=… when they cancel. ("out" is never prerendered, so window exists.)
  const cancelled = status === "out" && /[?&#]error=/.test(window.location.search + window.location.hash);
  const shown = message ?? (cancelled ? "Sign-in didn't finish. You can try again." : "");
  const run = async (action: () => Promise<unknown>, failed: string) => {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch {
      setMessage(failed);
    }
    setBusy(false);
  };

  return (
    <div className="max-w-xl pt-10 lg:pt-12">
      <h1 className="text-[44px] leading-[0.96] font-semibold tracking-[-0.05em] sm:text-[56px]">
        Your <span className="font-serif text-[1.12em] font-normal tracking-[-0.02em] text-orange-text">account</span>.
      </h1>
      {!LOGIN_ON ? (
        <p className="mt-4 text-[17px] text-muted">Sign-in isn’t available yet. Your saved jobs stay on this device.</p>
      ) : status === "in" ? (
        <>
          <p className="mt-4 text-[17px] leading-snug text-muted">
            Signed in as <b className="font-semibold break-all text-ink">{email}</b>
          </p>
          <p role="status" className="mt-6 rounded-xl bg-sage px-5 py-4 text-[15px] text-sage-ink">
            {sync === "saved"
              ? "Saved jobs, applications and skills are up to date on all your devices."
              : sync === "syncing"
                ? "Updating your saved jobs…"
                : "Your last changes aren’t in your account yet. They’re safe on this device."}
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {sync === "error" && (
              <button type="button" className={main} disabled={busy} onClick={() => run(syncNow, "")}>
                Try again
              </button>
            )}
            <button
              type="button"
              className={quiet}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (!(await signOut()) && window.confirm("Your last changes couldn't be saved to your account. Sign out anyway and lose them?"))
                    await signOut(true);
                }, "Couldn't sign out. Please try again.")
              }
            >
              Sign out
            </button>
          </div>
          <p className="mt-3 text-sm text-muted">Signing out removes your saved jobs from this device. They stay in your account.</p>
          <button
            type="button"
            disabled={busy}
            className="focus-ring hit link-u mt-10 rounded text-[15px] text-muted hover:text-ink"
            onClick={() =>
              window.confirm("Delete your account and everything stored in it? This can't be undone.") &&
              run(
                () => deleteAccount(window.confirm("Remove your saved jobs and notes from this device, too? Choose OK if others use it.")),
                "Couldn't delete the account. Check your connection and try again.")
            }
          >
            Delete my account
          </button>
        </>
      ) : (
        <>
          <p className="mt-4 text-[17px] leading-snug text-muted">
            Sign in to have your saved jobs, applications, notes and skills on your phone and your laptop. The site works without it, too.
          </p>
          <button
            type="button"
            className={`${main} mt-7`}
            disabled={busy || status === "loading"}
            onClick={() => run(signIn, "Couldn't reach the sign-in. Check your connection and try again.")}
          >
            Continue with Google
          </button>
          <p className="mt-4 text-sm leading-relaxed text-muted">
            We get your name, email address and profile picture from Google, never your password. What’s already saved on this device moves into your account.{" "}
            <Link href="/privacy/" className="focus-ring link-u rounded hover:text-ink">
              Privacy
            </Link>
          </p>
        </>
      )}
      {shown && (
        <p role="alert" className="mt-5 text-[15px] text-orange-text">
          {shown}
        </p>
      )}
    </div>
  );
}
