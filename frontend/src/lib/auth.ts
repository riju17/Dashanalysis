"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Session, SupabaseClient, User } from "@supabase/supabase-js";

export type AppRole = "Admin" | "Analyst" | "Viewer" | "";

export const VALID_ROLES = new Set<AppRole>(["Admin", "Analyst", "Viewer"]);
export const LOGIN_ID_DOMAIN =
  process.env.NEXT_PUBLIC_LOGIN_ID_DOMAIN?.trim().toLowerCase() || "login.statstrike.local";
export const LOGIN_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$/;

let cachedBrowserClient: SupabaseClient | null = null;

function hasConfiguredSupabaseEnv(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  if (!url || !anonKey) return false;
  if (url.includes("your-project") || anonKey.includes("your-anon-key")) return false;
  return true;
}

export function getSupabaseBrowser(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  if (!hasConfiguredSupabaseEnv()) return null;
  if (!cachedBrowserClient) {
    cachedBrowserClient = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
  }
  return cachedBrowserClient;
}

export function resolveLoginEmail(loginIdOrEmail: string): string {
  const cleaned = loginIdOrEmail.trim().toLowerCase();
  if (!cleaned) {
    throw new Error("Enter your Login ID or email.");
  }
  if (cleaned.includes("@")) {
    const [localPart, domainPart] = cleaned.split("@");
    if (!localPart || !domainPart || !domainPart.includes(".")) {
      throw new Error("Enter a valid Login ID or email address.");
    }
    return cleaned;
  }
  if (!LOGIN_ID_PATTERN.test(cleaned)) {
    throw new Error(
      "Login ID must be 3-32 characters using lowercase letters, numbers, dots, underscores, or hyphens.",
    );
  }
  return `${cleaned}@${LOGIN_ID_DOMAIN}`;
}

export function userRole(user: User | null | undefined): AppRole {
  // Never trust user_metadata for roles because users can edit their own user_metadata.
  const role = String(user?.app_metadata?.role || "");
  return VALID_ROLES.has(role as AppRole) ? (role as AppRole) : "";
}

export function userLoginId(user: User | null | undefined): string {
  const explicit = user?.app_metadata?.login_id;
  if (typeof explicit === "string" && explicit.trim()) {
    return explicit.trim().toLowerCase();
  }
  const email = (user?.email || "").trim().toLowerCase();
  const suffix = `@${LOGIN_ID_DOMAIN}`;
  if (email.endsWith(suffix)) {
    return email.slice(0, -suffix.length);
  }
  return email;
}

export function userDisplayName(user: User | null | undefined): string {
  const appName = user?.app_metadata?.display_name;
  if (typeof appName === "string" && appName.trim()) {
    return appName.trim();
  }
  const userName = user?.user_metadata?.display_name;
  if (typeof userName === "string" && userName.trim()) {
    return userName.trim();
  }
  return userLoginId(user);
}

export function canWrite(role: AppRole): boolean {
  return role === "Admin" || role === "Analyst";
}

export function isAdminRole(role: AppRole): boolean {
  return role === "Admin";
}

export function getSafeNextPath(nextPath: string | null | undefined, fallback = "/"): string {
  if (!nextPath) return fallback;
  if (!nextPath.startsWith("/") || nextPath.startsWith("//") || nextPath.startsWith("/login") || nextPath.startsWith("/admin/login")) {
    return fallback;
  }
  return nextPath;
}

export async function getVerifiedUser(): Promise<User | null> {
  const supabase = getSupabaseBrowser();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

export async function getActiveSession(): Promise<Session | null> {
  const supabase = getSupabaseBrowser();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export async function signInWithLoginId(loginIdOrEmail: string, password: string) {
  const supabase = getSupabaseBrowser();
  if (!supabase) {
    throw new Error("Supabase Auth is not configured. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }
  const email = resolveLoginEmail(loginIdOrEmail);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.message.toLowerCase().includes("invalid login credentials")) {
      throw new Error("Invalid Login ID or password.");
    }
    throw error;
  }
  const role = userRole(data.user);
  if (!role) {
    await supabase.auth.signOut();
    throw new Error("This account has no assigned role. Contact an administrator.");
  }
  return { session: data.session, user: data.user, role };
}

export async function signOutUser() {
  const supabase = getSupabaseBrowser();
  await supabase?.auth.signOut();
}
