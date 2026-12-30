// The Supabase project's address, set only where sign-in is switched on (NEXT_PUBLIC_AUTH_URL).
// Its own file, so server-rendered pages can ask without loading lib/account.ts.
export const AUTH_URL = process.env.NEXT_PUBLIC_AUTH_URL?.trim().replace(/\/$/, "") ?? "";
export const LOGIN_ON = AUTH_URL !== "";
