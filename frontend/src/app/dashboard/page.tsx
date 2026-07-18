"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Activity, Trophy, Users, MapPin, TrendingUp, Target, CircleDollarSign, Scale } from "lucide-react";
import { api } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { KPICard } from "@/components/cards/KPICard";
import { GlassCard } from "@/components/ui/GlassCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Loader } from "@/components/ui/Loader";
import type { DashboardData } from "@/types/cricket";

const neutralDashboardTheme = {
  primary: "#38BDF8",
  secondary: "#60A5FA",
  accent: "#A5B4FC",
  gradient: "linear-gradient(135deg, rgba(15,23,42,0.18), rgba(56,189,248,0.12), rgba(96,165,250,0.10))",
  glow: "rgba(56,189,248,0.18)",
  border: "rgba(148,163,184,0.22)",
};

const WinLossChart = dynamic(() => import("@/components/charts/WinLossChart").then((mod) => mod.WinLossChart), {
  ssr: false,
  loading: () => <ChartSkeleton title="Team Win Percentage" />,
});

const BatFirstVsChaseChart = dynamic(
  () => import("@/components/charts/BatFirstVsChaseChart").then((mod) => mod.BatFirstVsChaseChart),
  {
    ssr: false,
    loading: () => <ChartSkeleton title="Bat First vs Chase" />,
  },
);

const VenueTrendChart = dynamic(() => import("@/components/charts/VenueTrendChart").then((mod) => mod.VenueTrendChart), {
  ssr: false,
  loading: () => <ChartSkeleton title="Venue Score Trend" />,
});

const PlayerRankingChart = dynamic(
  () => import("@/components/charts/PlayerRankingChart").then((mod) => mod.PlayerRankingChart),
  {
    ssr: false,
    loading: () => <ChartSkeleton title="Player Rankings" />,
  },
);

function toSafeNumber(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asSafeArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function normalizeDismissalCategory(dismissal?: string | null) {
  const normalized = (dismissal || "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!normalized || normalized.includes("not out")) {
    return null;
  }
  if (normalized.includes("run out")) return "run_out";
  if (normalized.includes("stump")) return "stumping";
  if (normalized.includes("hit wicket")) return "hit_wicket";
  if (normalized.includes("lbw")) return "lbw";
  if (
    normalized.includes("caught and bowled") ||
    normalized.startsWith("c ") ||
    normalized.startsWith("c&b") ||
    normalized.startsWith("c & b") ||
    normalized.startsWith("c and b") ||
    normalized.includes("catch")
  ) {
    return "caught";
  }
  if (normalized.startsWith("b ") || normalized === "b" || normalized.includes("bowled")) {
    return "bowled";
  }
  return "other";
}

async function loadDismissalTotalsFromMatchStats() {
  const matches = await api.getMatches();
  const totals = {
    total: 0,
    bowled: 0,
    stumping: 0,
    caught: 0,
    lbw: 0,
    run_out: 0,
    hit_wicket: 0,
    other: 0,
  };

  const settledStats = await Promise.allSettled(matches.map((match) => api.getMatchPlayerStats(match.id)));
  for (const result of settledStats) {
    if (result.status !== "fulfilled") continue;

    for (const row of result.value) {
      const category = normalizeDismissalCategory(row.dismissal);
      if (!category) continue;
      totals.total += 1;
      totals[category] += 1;
    }
  }

  return totals;
}

function buildSafeDashboard(data: DashboardData | null) {
  return {
    total_matches: toSafeNumber(data?.total_matches),
    total_teams: toSafeNumber(data?.total_teams),
    total_players: toSafeNumber(data?.total_players),
    average_first_innings_score: toSafeNumber(data?.average_first_innings_score),
    total_runs: toSafeNumber(data?.total_runs),
    avg_strike_rate: toSafeNumber(data?.avg_strike_rate),
    avg_economy: toSafeNumber(data?.avg_economy),
    fours: toSafeNumber(data?.fours),
    sixes: toSafeNumber(data?.sixes),
    wickets_taken: toSafeNumber(data?.wickets_taken),
    chase_win_percentage: toSafeNumber(data?.chase_win_percentage),
    bat_first_win_percentage: toSafeNumber(data?.bat_first_win_percentage),
    toss_conversion_percentage: toSafeNumber(data?.toss_conversion_percentage),
    highest_score: toSafeNumber(data?.highest_score),
    dismissal_totals: {
      total: toSafeNumber(data?.dismissal_totals?.total),
      bowled: toSafeNumber(data?.dismissal_totals?.bowled),
      stumping: toSafeNumber(data?.dismissal_totals?.stumping),
      caught: toSafeNumber(data?.dismissal_totals?.caught),
      lbw: toSafeNumber(data?.dismissal_totals?.lbw),
      run_out: toSafeNumber(data?.dismissal_totals?.run_out),
      hit_wicket: toSafeNumber(data?.dismissal_totals?.hit_wicket),
      other: toSafeNumber(data?.dismissal_totals?.other),
    },
    top_run_scorers: asSafeArray<DashboardData["top_run_scorers"][number]>(data?.top_run_scorers),
    top_wicket_takers: asSafeArray<DashboardData["top_wicket_takers"][number]>(data?.top_wicket_takers),
    top_four_hitters: asSafeArray<DashboardData["top_four_hitters"][number]>(data?.top_four_hitters),
    top_six_hitters: asSafeArray<DashboardData["top_six_hitters"][number]>(data?.top_six_hitters),
    top_dot_ball_bowlers: asSafeArray<DashboardData["top_dot_ball_bowlers"][number]>(data?.top_dot_ball_bowlers),
    team_win_percentage_chart: asSafeArray<DashboardData["team_win_percentage_chart"][number]>(data?.team_win_percentage_chart),
    venue_score_chart: asSafeArray<DashboardData["venue_score_chart"][number]>(data?.venue_score_chart),
    summary_points: asSafeArray<string>(data?.summary_points).filter((point): point is string => typeof point === "string"),
  };
}

function ChartSkeleton({ title }: { title: string }) {
  return (
    <GlassCard>
      <h3 className="mb-4 text-lg font-semibold text-white">{title}</h3>
      <div className="h-80 rounded-2xl border border-dashed border-white/10 bg-white/5" />
    </GlassCard>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const dashboard = buildSafeDashboard(data);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const dashboard = await api.getDashboard();
      const dismissalTotals =
        dashboard.dismissal_totals?.total > 0 ? dashboard.dismissal_totals : await loadDismissalTotalsFromMatchStats();
      setData({
        ...dashboard,
        dismissal_totals: dismissalTotals,
      });
    } catch (err) {
      setError("Dashboard data could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const dashboardTotals = [
    { label: "Total Runs", value: dashboard.total_runs.toLocaleString() },
    { label: "Wickets", value: dashboard.wickets_taken.toLocaleString() },
    { label: "4s", value: dashboard.fours.toLocaleString() },
    { label: "6s", value: dashboard.sixes.toLocaleString() },
    { label: "Avg Strike Rate", value: `${dashboard.avg_strike_rate.toFixed(2)}%` },
    { label: "Avg Economy", value: dashboard.avg_economy.toFixed(2) },
  ];

  const dismissalCards = [
    { label: "Total Dismissals", value: dashboard.dismissal_totals.total.toLocaleString() },
    { label: "Bowled", value: dashboard.dismissal_totals.bowled.toLocaleString() },
    { label: "Stumping", value: dashboard.dismissal_totals.stumping.toLocaleString() },
    { label: "Caught / Catchout", value: dashboard.dismissal_totals.caught.toLocaleString() },
    { label: "LBW", value: dashboard.dismissal_totals.lbw.toLocaleString() },
    { label: "Run Out", value: dashboard.dismissal_totals.run_out.toLocaleString() },
    { label: "Hit Wicket", value: dashboard.dismissal_totals.hit_wicket.toLocaleString() },
  ];

  return (
    <AppShell
      title="Main Dashboard"
      subtitle="Completed-match intelligence, team momentum, venue behaviour, and player rankings in one cockpit."
      actionLabel="Refresh"
      onAction={load}
    >
      {loading && <Loader />}
      {error && !loading && <ErrorState message={error} onRetry={load} />}
      {!loading && !error && data && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KPICard label="Total Matches" value={dashboard.total_matches} icon={<Activity className="h-4 w-4" />} theme={neutralDashboardTheme} />
            <KPICard label="Total Teams" value={dashboard.total_teams} icon={<Trophy className="h-4 w-4" />} theme={neutralDashboardTheme} />
            <KPICard label="Total Players" value={dashboard.total_players} icon={<Users className="h-4 w-4" />} theme={neutralDashboardTheme} />
            <KPICard label="Average 1st Innings" value={dashboard.average_first_innings_score.toFixed(1)} icon={<MapPin className="h-4 w-4" />} theme={neutralDashboardTheme} />
            <KPICard label="Chase Win %" value={`${dashboard.chase_win_percentage.toFixed(1)}%`} icon={<TrendingUp className="h-4 w-4" />} trend="Chasing edge rising" trendDirection="up" theme={neutralDashboardTheme} />
            <KPICard label="Bat First Win %" value={`${dashboard.bat_first_win_percentage.toFixed(1)}%`} icon={<CircleDollarSign className="h-4 w-4" />} theme={neutralDashboardTheme} />
            <KPICard label="Toss Conversion %" value={`${dashboard.toss_conversion_percentage.toFixed(1)}%`} icon={<Target className="h-4 w-4" />} theme={neutralDashboardTheme} />
            <KPICard label="Highest Score" value={dashboard.highest_score} icon={<Scale className="h-4 w-4" />} theme={neutralDashboardTheme} />
          </div>

          <GlassCard className="overflow-hidden border border-cyan-300/20 bg-gradient-to-r from-slate-950 via-cyan-950/70 to-slate-950">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.32em] text-cyan-200/70">Match Totals</p>
                <h3 className="mt-2 text-lg font-semibold text-white">Aggregate batting and bowling output</h3>
              </div>
              <p className="text-sm text-cyan-100/80">Team-wide performance snapshot</p>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
              {dashboardTotals.map((item, index) => (
                <div
                  key={item.label}
                  className={`rounded-2xl border px-4 py-4 ${
                    index % 2 === 0 ? "border-sky-300/20 bg-sky-400/10" : "border-blue-300/20 bg-blue-400/10"
                  }`}
                >
                  <p className="text-[10px] uppercase tracking-[0.24em] text-slate-300/80">{item.label}</p>
                  <p className="mt-2 text-2xl font-semibold text-white">{item.value}</p>
                </div>
              ))}
            </div>
          </GlassCard>

          <GlassCard className="overflow-hidden border border-fuchsia-300/20 bg-gradient-to-r from-slate-950 via-fuchsia-950/50 to-slate-950">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.32em] text-fuchsia-200/70">Dismissal Breakdown</p>
                <h3 className="mt-2 text-lg font-semibold text-white">How wickets are being taken</h3>
              </div>
              <p className="text-sm text-fuchsia-100/80">Dismissal types across all completed matches</p>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {dismissalCards.map((item, index) => (
                <div
                  key={item.label}
                  className={`rounded-2xl border px-4 py-4 ${
                    index === 0
                      ? "border-fuchsia-300/20 bg-fuchsia-400/10"
                      : index % 2 === 0
                        ? "border-violet-300/20 bg-violet-400/10"
                        : "border-rose-300/20 bg-rose-400/10"
                  }`}
                >
                  <p className="text-[10px] uppercase tracking-[0.24em] text-slate-300/80">{item.label}</p>
                  <p className="mt-2 text-2xl font-semibold text-white">{item.value}</p>
                </div>
              ))}
            </div>
          </GlassCard>

          <div className="grid gap-4 xl:grid-cols-2">
            <WinLossChart data={dashboard.team_win_percentage_chart as any} />
            <BatFirstVsChaseChart batFirst={dashboard.bat_first_win_percentage} chase={dashboard.chase_win_percentage} />
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <VenueTrendChart data={dashboard.venue_score_chart as any} />
            <GlassCard>
              <h3 className="text-lg font-semibold text-white">Analyst summary</h3>
              <div className="mt-4 space-y-3">
                {dashboard.summary_points.map((point) => (
                  <p key={point} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-300">
                    {point}
                  </p>
                ))}
              </div>
            </GlassCard>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <PlayerRankingChart
              title="Top Run Scorers"
              data={dashboard.top_run_scorers.map((player) => ({
                name: player.player_name,
                value: player.runs,
              }))}
            />
            <PlayerRankingChart
              title="Top Wicket Takers"
              data={dashboard.top_wicket_takers.map((player) => ({
                name: player.player_name,
                value: player.wickets,
              }))}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <PlayerRankingChart
              title="Top 4s"
              fill="#60A5FA"
              data={dashboard.top_four_hitters.map((player) => ({
                name: player.player_name,
                value: player.fours,
              }))}
            />
            <PlayerRankingChart
              title="Top 6s"
              fill="#3B82F6"
              data={dashboard.top_six_hitters.map((player) => ({
                name: player.player_name,
                value: player.sixes,
              }))}
            />
            <PlayerRankingChart
              title="Most Dot Balls"
              fill="#1D4ED8"
              data={dashboard.top_dot_ball_bowlers.map((player) => ({
                name: player.player_name,
                value: player.dot_balls,
              }))}
            />
          </div>
        </div>
      )}
      {!loading && !error && !data && <EmptyState title="No data yet" description="The analytics layer has no completed matches to analyse." actionLabel="Add match" onAction={() => window.location.assign("/add-match")} />}
    </AppShell>
  );
}
