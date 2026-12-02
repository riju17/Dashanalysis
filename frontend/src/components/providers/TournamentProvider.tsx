"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, clearApiCache, type TournamentRecord } from "@/lib/api";
import { useAuth } from "@/components/providers/AuthProvider";
import { setActiveTournamentId } from "@/lib/tournamentScope";

const STORAGE_KEY = "statstrike.activeTournamentSlug";

type TournamentContextValue = {
  tournaments: TournamentRecord[];
  activeTournament: TournamentRecord | null;
  activeTournamentId: string | null;
  loading: boolean;
  selectTournament: (slugOrId: string, navigateToPath?: string) => void;
  refreshTournaments: () => Promise<void>;
};

const TournamentContext = createContext<TournamentContextValue | null>(null);

function findMatchingTournament(list: TournamentRecord[], query: string | null): TournamentRecord | null {
  if (!query || list.length === 0) return null;
  const normalized = query.trim().toLowerCase();
  if (!normalized) return null;

  const exact = list.find(
    (item) =>
      item.id.toLowerCase() === normalized ||
      item.slug.toLowerCase() === normalized ||
      item.name.toLowerCase() === normalized,
  );
  if (exact) return exact;

  // Match base token (e.g. "mpt20-2026" <-> "mpt20", "apl-2026" <-> "apl")
  const prefix = normalized.split("-")[0];
  if (prefix && prefix.length >= 2) {
    const partial = list.find(
      (item) =>
        item.slug.toLowerCase().startsWith(prefix) ||
        item.name.toLowerCase().startsWith(prefix),
    );
    if (partial) return partial;
  }

  return null;
}

export function TournamentProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [activeTournament, setActiveTournament] = useState<TournamentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const previousIdRef = useRef<string | null>(null);

  const applyActiveTournament = useCallback((selected: TournamentRecord | null) => {
    const nextId = selected?.id || null;
    if (previousIdRef.current !== nextId) {
      setActiveTournamentId(nextId);
      clearApiCache();
      previousIdRef.current = nextId;
    }
    setActiveTournament(selected);
    if (selected && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, selected.slug || selected.id);
      } catch {
        // Ignore storage errors in restricted environments
      }
    }
  }, []);

  const refreshTournaments = useCallback(async () => {
    if (!isAuthenticated) {
      setTournaments([]);
      applyActiveTournament(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await api.getTournaments();
      setTournaments(list);
      const urlParam =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("league") : null;
      const storedParam =
        typeof window !== "undefined"
          ? (() => {
              try {
                return window.localStorage.getItem(STORAGE_KEY);
              } catch {
                return null;
              }
            })()
          : null;
      const resolved =
        findMatchingTournament(list, urlParam) ||
        findMatchingTournament(list, storedParam) ||
        list.find((item) => item.is_active) ||
        list[0] ||
        null;
      applyActiveTournament(resolved);
    } catch {
      setTournaments([]);
      applyActiveTournament(null);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, applyActiveTournament]);

  useEffect(() => {
    if (authLoading) return;
    refreshTournaments();
  }, [authLoading, isAuthenticated, refreshTournaments]);

  // Keep active tournament synced when navigating via ?league=<slug>
  useEffect(() => {
    if (tournaments.length === 0 || typeof window === "undefined") return;
    const urlParam = new URLSearchParams(window.location.search).get("league");
    if (!urlParam) return;
    const matched = findMatchingTournament(tournaments, urlParam);
    if (matched && matched.id !== activeTournament?.id) {
      applyActiveTournament(matched);
    }
  }, [pathname, tournaments, activeTournament?.id, applyActiveTournament]);

  const selectTournament = useCallback(
    (slugOrId: string, navigateToPath?: string) => {
      const matched = findMatchingTournament(tournaments, slugOrId);
      if (!matched) return;
      applyActiveTournament(matched);
      const targetPath = navigateToPath || pathname || "/dashboard";
      const params =
        typeof window !== "undefined" && !navigateToPath
          ? new URLSearchParams(window.location.search)
          : new URLSearchParams();
      params.set("league", matched.slug);
      router.push(`${targetPath}?${params.toString()}`);
    },
    [tournaments, applyActiveTournament, pathname, router],
  );

  const value = useMemo<TournamentContextValue>(
    () => ({
      tournaments,
      activeTournament,
      activeTournamentId: activeTournament?.id || null,
      loading,
      selectTournament,
      refreshTournaments,
    }),
    [tournaments, activeTournament, loading, selectTournament, refreshTournaments],
  );

  return <TournamentContext.Provider value={value}>{children}</TournamentContext.Provider>;
}

export function useTournament() {
  const ctx = useContext(TournamentContext);
  if (!ctx) {
    throw new Error("useTournament must be used inside <TournamentProvider>.");
  }
  return ctx;
}
