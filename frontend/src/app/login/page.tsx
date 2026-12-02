"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import { useAuth } from "@/components/providers/AuthProvider";
import { getSafeNextPath, signInWithLoginId } from "@/lib/auth";
import { api, clearApiCache } from "@/lib/api";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, loading: authLoading, refresh } = useAuth();
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const nextPath = getSafeNextPath(searchParams.get("next"), "/");
  const configMissing = searchParams.get("config") === "missing";

  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      router.replace(nextPath);
    }
  }, [authLoading, isAuthenticated, nextPath, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      clearApiCache();
      await signInWithLoginId(loginId, password);
      await api.logLogin().catch(() => {});
      await refresh();
      router.replace(nextPath);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-8 text-white">
      <GlassCard className="w-full max-w-md border-cyan-300/20 bg-slate-950/85 p-8">
        <div className="mb-7 flex items-center gap-3">
          <div className="rounded-2xl border border-cyan-300/30 bg-cyan-400/10 p-3 text-cyan-200">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-cyan-300/70">StatStrike</p>
            <h1 className="text-2xl font-semibold">Sign in to Command Center</h1>
          </div>
        </div>

        {configMissing && (
          <div className="mb-4 rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-xs leading-5 text-amber-100">
            Supabase Auth is not configured in <code className="font-mono">frontend/.env.local</code>. Set{" "}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> and restart the dev server.
          </div>
        )}

        <form className="space-y-4" onSubmit={handleSubmit}>
          <label className="block text-sm text-slate-300">
            Login ID
            <div className="relative mt-2">
              <UserRound className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                required
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="e.g. coach_rahul or admin@team.com"
                value={loginId}
                onChange={(event) => setLoginId(event.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-slate-900 py-3 pl-11 pr-4 text-white outline-none transition focus:border-cyan-300/50"
              />
            </div>
          </label>

          <label className="block text-sm text-slate-300">
            Password
            <div className="relative mt-2">
              <input
                required
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-slate-900 py-3 pl-4 pr-11 text-white outline-none transition focus:border-cyan-300/50"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((value) => !value)}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:text-white"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          {error && (
            <p className="rounded-2xl border border-rose-300/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </p>
          )}

          <NeonButton type="submit" loading={submitting} className="w-full">
            <LockKeyhole className="h-4 w-4" />
            Sign in
          </NeonButton>
        </form>

        <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-4 text-xs leading-5 text-slate-400">
          <p className="font-medium text-slate-200">Need a Login ID?</p>
          <p className="mt-1">
            Accounts are provisioned by your team administrator with <span className="text-cyan-200">Admin</span>,{" "}
            <span className="text-cyan-200">Analyst</span>, or <span className="text-cyan-200">Viewer</span> access.
          </p>
        </div>
      </GlassCard>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center px-4 py-8 text-white">
          <GlassCard className="w-full max-w-md border-cyan-300/20 bg-slate-950/85 p-8 text-center text-sm text-slate-400">
            Loading sign-in...
          </GlassCard>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
