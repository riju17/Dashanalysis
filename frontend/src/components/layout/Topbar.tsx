"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LogOut, Shield, Trophy, UserRound, X } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useTournament } from "@/components/providers/TournamentProvider";
import { NeonButton } from "@/components/ui/NeonButton";
import { GlassCard } from "@/components/ui/GlassCard";
import { api } from "@/lib/api";

type TopbarProps = {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  leagueLabel?: string | null;
};

export function Topbar({ title, subtitle, actionLabel, onAction, leagueLabel }: TopbarProps) {
  const router = useRouter();
  const { isAuthenticated, loginId, displayName, role, signOut } = useAuth();
  const { tournaments, activeTournament, selectTournament } = useTournament();
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");

  const logout = async () => {
    await signOut();
    router.replace("/login");
    router.refresh();
  };

  const submitPasswordChange = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPwError("");
    setPwSuccess("");
    if (newPassword.length < 8) {
      setPwError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("New password and confirmation do not match.");
      return;
    }
    setPwSaving(true);
    try {
      const result = await api.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setPwSuccess(result.message || "Password updated.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (reason) {
      setPwError(reason instanceof Error ? reason.message : "Could not update password.");
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <>
      <header className="flex flex-col gap-4 border-b border-white/10 bg-slate-950/35 px-5 py-4 backdrop-blur-xl md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.35em] text-cyan-300/70">Cricket Intelligence Engine</p>
          <h2 className="mt-1 text-2xl font-semibold text-white">{title}</h2>
          {subtitle && <p className="mt-1 max-w-3xl text-sm text-slate-400">{subtitle}</p>}
          {leagueLabel && (
            <div className="mt-3 inline-flex rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.3em] text-cyan-100">
              Viewing {leagueLabel}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {tournaments.length > 0 && (
            <label className="inline-flex items-center gap-2 rounded-2xl border border-cyan-300/25 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-100">
              <Trophy className="h-3.5 w-3.5 text-cyan-300" />
              <span className="sr-only">Active tournament</span>
              <select
                aria-label="Active tournament"
                value={activeTournament?.slug || ""}
                onChange={(event) => selectTournament(event.target.value)}
                className="bg-transparent font-semibold text-white outline-none"
              >
                {tournaments.map((item) => (
                  <option key={item.id} value={item.slug} className="bg-slate-950 text-white">
                    {item.name} {item.season && !item.name.includes(item.season) ? `(${item.season})` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {actionLabel && onAction && <NeonButton onClick={onAction}>{actionLabel}</NeonButton>}
          {isAuthenticated && (
            <>
              <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs text-slate-200">
                <UserRound className="h-4 w-4 text-cyan-300" />
                <div className="leading-tight">
                  <p className="font-semibold text-white">{displayName || loginId}</p>
                  <p className="text-[11px] text-slate-400">@{loginId}</p>
                </div>
                <span className="ml-1 inline-flex items-center gap-1 rounded-full border border-cyan-300/25 bg-cyan-400/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-200">
                  <Shield className="h-3 w-3" />
                  {role}
                </span>
              </div>
              <button
                type="button"
                title="Change password"
                onClick={() => {
                  setPwError("");
                  setPwSuccess("");
                  setPasswordModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs font-medium text-slate-200 transition hover:border-cyan-300/40 hover:text-white"
              >
                <KeyRound className="h-4 w-4" />
                Password
              </button>
              <NeonButton className="bg-white/10" onClick={logout}>
                <LogOut className="h-4 w-4" />
                Sign out
              </NeonButton>
            </>
          )}
        </div>
      </header>

      {passwordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 px-4 backdrop-blur-sm">
          <GlassCard className="w-full max-w-md border-cyan-300/20 bg-slate-950/95 p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.3em] text-cyan-300/70">Account security</p>
                <h3 className="mt-1 text-lg font-semibold text-white">Change password</h3>
              </div>
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form className="mt-4 space-y-3" onSubmit={submitPasswordChange}>
              <label className="block text-xs text-slate-300">
                Current password
                <input
                  required
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  className="mt-1.5 w-full rounded-2xl border border-white/10 bg-slate-900 px-4 py-2.5 text-sm text-white outline-none focus:border-cyan-300/50"
                />
              </label>
              <label className="block text-xs text-slate-300">
                New password (min 8 chars)
                <input
                  required
                  minLength={8}
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  className="mt-1.5 w-full rounded-2xl border border-white/10 bg-slate-900 px-4 py-2.5 text-sm text-white outline-none focus:border-cyan-300/50"
                />
              </label>
              <label className="block text-xs text-slate-300">
                Confirm new password
                <input
                  required
                  minLength={8}
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="mt-1.5 w-full rounded-2xl border border-white/10 bg-slate-900 px-4 py-2.5 text-sm text-white outline-none focus:border-cyan-300/50"
                />
              </label>
              {pwError && <p className="rounded-2xl border border-rose-300/20 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">{pwError}</p>}
              {pwSuccess && <p className="rounded-2xl border border-emerald-300/20 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-200">{pwSuccess}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="rounded-2xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Close
                </button>
                <NeonButton type="submit" loading={pwSaving}>
                  Update password
                </NeonButton>
              </div>
            </form>
          </GlassCard>
        </div>
      )}
    </>
  );
}
