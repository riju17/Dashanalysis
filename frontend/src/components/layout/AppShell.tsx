"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { Loader } from "@/components/ui/Loader";
import { useTournament } from "@/components/providers/TournamentProvider";

type AppShellProps = {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
};

export function AppShell({ title, subtitle, actionLabel, onAction, children }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const { activeTournament, loading: tournamentLoading } = useTournament();

  const leagueLabel = activeTournament
    ? `${activeTournament.name}${activeTournament.season && !activeTournament.name.includes(activeTournament.season) ? ` (${activeTournament.season})` : ""}`
    : null;

  return (
    <div className="flex min-h-screen text-slate-100">
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((value) => !value)}
        leagueId={activeTournament?.slug || null}
        leagueLabel={leagueLabel}
      />
      <div className="flex min-h-screen flex-1 flex-col">
        <Topbar
          title={title}
          subtitle={subtitle}
          actionLabel={actionLabel}
          onAction={onAction}
          leagueLabel={leagueLabel}
        />
        <motion.main
          key={activeTournament?.id || "all-tournaments"}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="flex-1 overflow-y-auto px-4 py-5 md:px-6"
        >
          {tournamentLoading ? <Loader /> : children}
        </motion.main>
      </div>
    </div>
  );
}
