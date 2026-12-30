"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { startAccount } from "@/lib/account";

/** Keeps a signed-in student's data in sync on every page. */
export function AccountStart() {
  const onAccount = usePathname().replace(/\/$/, "").endsWith("/account");
  useEffect(() => startAccount(onAccount), [onAccount]);
  return null;
}
