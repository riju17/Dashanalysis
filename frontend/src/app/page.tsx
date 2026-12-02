"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowRight, Sparkles, Shield, Trophy, Radar, Settings2, LogOut, UserRound } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useTournament } from "@/components/providers/TournamentProvider";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import { teamThemes } from "@/config/teamThemes";

const featuredTeams = Object.values(teamThemes).slice(0, 4);

const cardPalettes = [
  "linear-gradient(135deg, #38BDF8 0%, #2563EB 60%, #A5B4FC 100%)",
  "linear-gradient(135deg, #34D399 0%, #F97316 60%, #86EFAC 100%)",
  "linear-gradient(135deg, #A855F7 0%, #6366F1 60%, #22D3EE 100%)",
  "linear-gradient(135deg, #F43F5E 0%, #EA580C 60%, #FDE047 100%)",
];

export default function HomePage() {
  const router = useRouter();
  const { isAuthenticated, isAdmin, canEdit, loginId, displayName, role, signOut } = useAuth();
  const { tournaments, loading: tournamentsLoading, selectTournament } = useTournament();

  const visibleTournaments = tournaments.filter((item) => item.is_active);

  const handleLogout = async () => {
    await signOut();
    router.replace("/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen px-4 py-6 text-white md:px-8">
      <div className="mx-auto max-w-7xl">
        {isAuthenticated && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-white/10 bg-slate-950/60 px-5 py-3 backdrop-blur-xl">
            <div className="flex items-center gap-2.5 text-sm">
              <UserRound className="h-4 w-4 text-cyan-300" />
              <span className="font-semibold text-white">{displayName || loginId}</span>
              <span className="text-xs text-slate-400">@{loginId}</span>
              <span className="rounded-full border border-cyan-300/25 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-200">
                {role}
              </span>
            </div>
            <NeonButton className="bg-white/10" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
              Sign out
            </NeonButton>
          </div>
        )}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          className="overflow-hidden rounded-[2rem] border border-white/10 bg-white/5 p-8 backdrop-blur-2xl md:p-12"
        >
          <div className="grid gap-8 lg:grid-cols-[1.4fr_0.9fr] lg:items-center">
            <div>
              <p className="text-xs uppercase tracking-[0.45em] text-cyan-300/80">StatStrike Match Intelligence Engine</p>
              <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-tight md:text-6xl">
                Broadcast-grade cricket analytics for analysts, coaches, and franchise operations.
              </h1>
              <p className="mt-5 max-w-2xl text-base text-slate-300 md:text-lg">
                Each tournament runs in its own isolated workspace so teams, players, matches, and reports never overlap.
              </p>
              <div className="mt-8 space-y-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.32em] text-cyan-200/70">Choose tournament</p>
                  {tournamentsLoading ? (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="h-24 animate-pulse rounded-2xl border border-white/10 bg-white/5" />
                      <div className="h-24 animate-pulse rounded-2xl border border-white/10 bg-white/5" />
                    </div>
                  ) : (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {visibleTournaments.map((tournament, index) => (
                        <NeonButton
                          key={tournament.id}
                          onClick={() => selectTournament(tournament.slug, "/dashboard")}
                          className="h-auto w-full flex-col items-start gap-1 px-5 py-4 text-left"
                          style={{
                            background: cardPalettes[index % cardPalettes.length],
                          }}
                        >
                          <span className="flex w-full items-center justify-between text-base font-semibold">
                            {tournament.name}
                            <ArrowRight className="h-4 w-4" />
                          </span>
                          <span className="text-xs uppercase tracking-[0.22em] text-white/75">
                            Season {tournament.season}
                          </span>
                          <span className="text-sm font-normal text-white/85">
                            {tournament.description || `${tournament.name} analytics workspace.`}
                          </span>
                        </NeonButton>
                      ))}
                    </div>
                  )}
                </div>

                {!tournamentsLoading && visibleTournaments.length === 0 && (
                  <GlassCard className="border-dashed border-cyan-300/30 bg-white/5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-white">No active tournaments are visible right now.</p>
                        <p className="mt-1 text-sm text-slate-400">
                          {isAdmin
                            ? "Open the admin panel to create a tournament or turn an existing one active."
                            : "Ask an administrator to activate a tournament for your account."}
                        </p>
                      </div>
                      {isAdmin && (
                        <Link href="/admin">
                          <NeonButton className="bg-white/10">
                            Admin <Settings2 className="h-4 w-4" />
                          </NeonButton>
                        </Link>
                      )}
                    </div>
                  </GlassCard>
                )}

                <div className="flex flex-wrap gap-3">
                  {isAdmin && (
                    <Link href="/admin">
                      <NeonButton className="bg-white/10">
                        Admin dashboard <Settings2 className="h-4 w-4" />
                      </NeonButton>
                    </Link>
                  )}
                  {canEdit && (
                    <Link href="/add-match">
                      <NeonButton className="bg-white/10">Log a match</NeonButton>
                    </Link>
                  )}
                </div>
              </div>

              <div className="mt-8 grid gap-3 sm:grid-cols-3">
                {[
                  [`${visibleTournaments.length} Tournament${visibleTournaments.length === 1 ? "" : "s"}`, "Isolated per-league workspaces"],
                  ["Rule-based", "prediction engine"],
                  ["FastAPI + Supabase", "tournament-scoped API"],
                ].map(([headline, sub]) => (
                  <GlassCard key={headline} className="p-4">
                    <p className="text-lg font-semibold text-white">{headline}</p>
                    <p className="mt-1 text-sm text-slate-400">{sub}</p>
                  </GlassCard>
                ))}
              </div>
            </div>
            <div className="grid gap-4">
              {featuredTeams.map((team) => (
                <GlassCard key={team.teamName} className="relative overflow-hidden">
                  <div className="absolute inset-0 opacity-80" style={{ background: team.gradient }} />
                  <div className="relative flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-[0.35em] text-white/80">{team.teamName}</p>
                      <p className="mt-2 text-sm text-white/90">Dynamic theme with glow, gradient, and HUD-style treatment.</p>
                    </div>
                    <div className="rounded-2xl border border-white/20 bg-white/10 p-3">
                      <Sparkles className="h-5 w-5 text-white" />
                    </div>
                  </div>
                </GlassCard>
              ))}
            </div>
          </div>
        </motion.div>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            { icon: Trophy, title: "Analyst dashboards", text: "Match intelligence, team signals, venue scoring, and player impact." },
            { icon: Shield, title: "Opponent strategy", text: "Toss guidance, target setting, phase planning, and matchup notes." },
            { icon: Radar, title: "Futuristic UX", text: "Glassmorphism, neon borders, motion, and broadcast-grade visuals." },
          ].map((item) => (
            <GlassCard key={item.title} className="p-5">
              <item.icon className="h-6 w-6 text-cyan-300" />
              <h3 className="mt-4 text-lg font-semibold text-white">{item.title}</h3>
              <p className="mt-2 text-sm text-slate-400">{item.text}</p>
            </GlassCard>
          ))}
        </div>
      </div>
    </div>
  );
}
