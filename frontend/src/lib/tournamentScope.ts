let activeTournamentId: string | null = null;

export function getActiveTournamentId(): string | null {
  return activeTournamentId;
}

export function setActiveTournamentId(tournamentId: string | null) {
  activeTournamentId = tournamentId || null;
}

export function withTournamentQuery(path: string, explicitTournamentId?: string | null): string {
  const tournamentId = explicitTournamentId !== undefined ? explicitTournamentId : activeTournamentId;
  if (!tournamentId) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}tournament_id=${encodeURIComponent(tournamentId)}`;
}

export function withTournamentPayload<T extends Record<string, unknown>>(
  payload: T,
  explicitTournamentId?: string | null,
): T {
  const tournamentId =
    (payload.tournament_id as string | undefined) ||
    (explicitTournamentId !== undefined ? explicitTournamentId : activeTournamentId);
  if (!tournamentId) return payload;
  return { ...payload, tournament_id: tournamentId };
}
