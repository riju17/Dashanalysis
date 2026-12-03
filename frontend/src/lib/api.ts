import type {
  ImportConfirmPayload,
  ImportConfirmResult,
  DashboardData,
  MatchImportRecord,
  MatchRecord,
  MatchPlayerStatRecord,
  Player,
  PlayerAnalytics,
  PredictionInput,
  PredictionOutput,
  LeagueSettingRecord,
  MatchReportCreateResponse,
  PlayerPerformanceReportRequest,
  PlayerPerformanceReportResponse,
  ReportExportRequest,
  ReportRecord,
  Team,
  TeamAnalytics,
  TossAnalytics,
  Venue,
  VenueAnalytics,
  StandingRow,
} from "@/types/cricket";
import { defaultLeagueSettings } from "@/config/leagues";
import { registerTeamThemes } from "@/config/teamThemes";
import { getSupabaseBrowser } from "@/lib/auth";
import {
  getActiveTournamentId,
  withTournamentPayload,
  withTournamentQuery,
} from "@/lib/tournamentScope";
import {
  demoDashboard,
  demoMatches,
  demoPlayerAnalytics,
  demoPlayers,
  demoStandings,
  demoTeamAnalytics,
  demoTeams,
  demoTossAnalytics,
  demoVenueAnalytics,
  demoVenues,
} from "@/lib/demoData";

export type TournamentRecord = {
  id: string;
  name: string;
  tournament_name: string;
  slug: string;
  season: string;
  description?: string | null;
  logo_url?: string | null;
  is_active: boolean;
  start_date?: string | null;
  end_date?: string | null;
  created_at?: string | null;
};

export type AdminUserRecord = {
  id: string;
  login_id: string;
  email: string;
  display_name: string;
  role: string;
  created_at?: string | null;
  last_sign_in_at?: string | null;
};

export type AuditLogRecord = {
  id: string;
  user_id?: string | null;
  action: string;
  tournament_id?: string | null;
  metadata?: Record<string, unknown>;
  created_at?: string | null;
};

export type AdminUserLogsResponse = {
  user: Partial<AdminUserRecord> & { id: string };
  logs: AuditLogRecord[];
};

export type BulkPlayersResult = {
  created: Player[];
  created_count: number;
  skipped_count: number;
  skipped_names: string[];
};

export type CurrentUserProfile = {
  id: string;
  login_id: string;
  email: string;
  display_name: string;
  role: string;
  tournament_access: Array<{ id: string; user_id: string; tournament_id: string; role: string }>;
};

const API_BASE_PATH = "/api/backend";
const GET_CACHE_TTL = 30_000;
const getCache = new Map<string, { expiresAt: number; value: unknown }>();
const getInFlight = new Map<string, Promise<unknown>>();

export function clearApiCache() {
  getCache.clear();
  getInFlight.clear();
}

class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function getResponseErrorMessage(response: Response, fallback: string) {
  const body = await response.text();
  if (!body) return fallback;

  try {
    const payload = JSON.parse(body) as { detail?: string; message?: string };
    return payload.detail || payload.message || body;
  } catch {
    return body;
  }
}

function getDirectApiBaseUrl() {
  return process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "";
}

function buildHeaders(init?: RequestInit) {
  const headers = new Headers(init?.headers || {});
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const method = (init?.method || "GET").toUpperCase();
  const shouldSendJsonContentType = method !== "GET" && method !== "HEAD";
  if (!isFormData && shouldSendJsonContentType && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return headers;
}

async function buildAuthenticatedHeaders(init?: RequestInit) {
  const headers = buildHeaders(init);
  const supabase = getSupabaseBrowser();
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      headers.set("Authorization", `Bearer ${data.session.access_token}`);
    }
  }
  return headers;
}

function getFallbackTargets(path: string, method: string) {
  const targets = [`${API_BASE_PATH}${path}`];
  const directApiBaseUrl = getDirectApiBaseUrl();
  const isSafeMethod = method === "GET" || method === "HEAD";
  if (isSafeMethod && directApiBaseUrl) {
    targets.push(`${directApiBaseUrl}${path}`);
  }
  return targets;
}

async function requestOnce<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), 30_000);
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store", ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timeout);
  }
  if (!response.ok) {
    const errorMessage = await getResponseErrorMessage(response, `Request failed with status ${response.status}.`);
    throw new ApiError(errorMessage, response.status);
  }
  const payload = await response.json();
  return payload.data ?? payload;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = await buildAuthenticatedHeaders(init);
  const method = (init?.method || "GET").toUpperCase();
  if (method === "GET") {
    const cached = getCache.get(path);
    if (cached && cached.expiresAt > Date.now()) return cached.value as T;
    const pending = getInFlight.get(path);
    if (pending) return pending as Promise<T>;
  }
  let lastError: unknown = null;

  const operation = (async () => {
    for (const url of getFallbackTargets(path, method)) {
      try {
        return await requestOnce<T>(url, { ...init, headers });
      } catch (error) {
        lastError = error;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          throw error;
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Request failed.");
  })();
  if (method === "GET") {
    getInFlight.set(path, operation);
    try {
      const value = await operation;
      getCache.set(path, { value, expiresAt: Date.now() + GET_CACHE_TTL });
      return value;
    } finally {
      getInFlight.delete(path);
    }
  }

  const value = await operation;
  getCache.clear();
  return value;
}

async function requestBlob(path: string, init?: RequestInit): Promise<Blob> {
  const headers = await buildAuthenticatedHeaders(init);
  const method = (init?.method || "GET").toUpperCase();
  let lastError: unknown = null;

  for (const url of getFallbackTargets(path, method)) {
    try {
      const controller = new AbortController();
      const timeout = globalThis.setTimeout(() => controller.abort(), 30_000);
      let response: Response;
      try {
        response = await fetch(url, { cache: "no-store", ...init, headers, signal: controller.signal });
      } finally {
        globalThis.clearTimeout(timeout);
      }
      if (!response.ok) {
        const errorMessage = await getResponseErrorMessage(response, `Request failed with status ${response.status}.`);
        throw new Error(errorMessage);
      }
      return response.blob();
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Request failed.");
}

function normalizePlayerAnalytics(payload: unknown): PlayerAnalytics {
  const candidate = (payload && typeof payload === "object" ? payload : {}) as Partial<PlayerAnalytics>;

  return {
    player: candidate.player ?? {
      id: "",
      player_name: "Unknown player",
      team_id: "",
    },
    batting: candidate.batting ?? {
      total_runs: 0,
      total_balls: 0,
      batting_strike_rate: 0,
      average_runs_per_match: 0,
      fours: 0,
      sixes: 0,
      boundary_percentage: 0,
      finishing_score: 0,
    },
    bowling: candidate.bowling ?? {
      overs: 0,
      wickets: 0,
      economy: 0,
      runs_conceded: 0,
      dot_balls: 0,
      dot_ball_percentage: 0,
      bowling_strike_impact: 0,
      pressure_bowling_score: 0,
    },
    impact: candidate.impact ?? {
      batting_impact: 0,
      bowling_impact: 0,
      all_rounder_index: 0,
    },
    insights: Array.isArray(candidate.insights) ? candidate.insights : [],
    matchwise_performance: Array.isArray(candidate.matchwise_performance) ? candidate.matchwise_performance : [],
  };
}

function scorePlayerAnalytics(candidate: PlayerAnalytics) {
  const hasMatchwiseRows = candidate.matchwise_performance.length > 0;
  const hasAggregateActivity =
    candidate.batting.total_runs > 0 ||
    candidate.batting.total_balls > 0 ||
    candidate.bowling.overs > 0 ||
    candidate.bowling.wickets > 0 ||
    candidate.bowling.runs_conceded > 0;

  return (hasMatchwiseRows ? 10 : 0) + (hasAggregateActivity ? 1 : 0);
}

const emptyDashboardTotals = {
  total: 0,
  bowled: 0,
  stumping: 0,
  caught: 0,
  lbw: 0,
  run_out: 0,
  hit_wicket: 0,
  other: 0,
};

function normalizeDashboardData(payload: unknown): DashboardData {
  const candidate = (payload && typeof payload === "object" ? payload : {}) as Partial<DashboardData> & {
    dismissal_totals?: Partial<DashboardData["dismissal_totals"]>;
  };

  return {
    total_matches: candidate.total_matches ?? 0,
    total_teams: candidate.total_teams ?? 0,
    total_players: candidate.total_players ?? 0,
    average_first_innings_score: candidate.average_first_innings_score ?? 0,
    total_runs: candidate.total_runs ?? 0,
    avg_strike_rate: candidate.avg_strike_rate ?? 0,
    avg_economy: candidate.avg_economy ?? 0,
    fours: candidate.fours ?? 0,
    sixes: candidate.sixes ?? 0,
    wickets_taken: candidate.wickets_taken ?? 0,
    chase_win_percentage: candidate.chase_win_percentage ?? 0,
    bat_first_win_percentage: candidate.bat_first_win_percentage ?? 0,
    toss_conversion_percentage: candidate.toss_conversion_percentage ?? 0,
    highest_score: candidate.highest_score ?? 0,
    dismissal_totals: {
      ...emptyDashboardTotals,
      ...(candidate.dismissal_totals ?? {}),
    },
    top_run_scorers: Array.isArray(candidate.top_run_scorers) ? candidate.top_run_scorers : [],
    top_wicket_takers: Array.isArray(candidate.top_wicket_takers) ? candidate.top_wicket_takers : [],
    top_four_hitters: Array.isArray(candidate.top_four_hitters) ? candidate.top_four_hitters : [],
    top_six_hitters: Array.isArray(candidate.top_six_hitters) ? candidate.top_six_hitters : [],
    top_dot_ball_bowlers: Array.isArray(candidate.top_dot_ball_bowlers) ? candidate.top_dot_ball_bowlers : [],
    team_win_percentage_chart: Array.isArray(candidate.team_win_percentage_chart) ? candidate.team_win_percentage_chart : [],
    venue_score_chart: Array.isArray(candidate.venue_score_chart) ? candidate.venue_score_chart : [],
    summary_points: Array.isArray(candidate.summary_points) ? candidate.summary_points : [],
  };
}

function hasItems<T>(value: unknown): value is T[] {
  return Array.isArray(value) && value.length > 0;
}

function isEmptyDashboard(data: DashboardData) {
  return (
    data.total_matches === 0 &&
    data.total_teams === 0 &&
    data.total_players === 0 &&
    data.top_run_scorers.length === 0 &&
    data.top_wicket_takers.length === 0 &&
    data.team_win_percentage_chart.length === 0 &&
    data.venue_score_chart.length === 0 &&
    data.summary_points.length === 0
  );
}

function findDemoTeam(teamId: string) {
  return demoTeams.find((team) => team.id === teamId) || demoTeams[0];
}

function findDemoPlayer(playerId: string) {
  return demoPlayers.find((player) => player.id === playerId) || demoPlayers[0];
}

function findDemoVenue(venueId: string) {
  return demoVenues.find((venue) => venue.id === venueId) || demoVenues[0];
}

function fallbackTeamAnalytics(teamId: string): TeamAnalytics {
  const team = findDemoTeam(teamId);
  return {
    team,
    metrics: { ...demoTeamAnalytics.metrics },
    insights: [...demoTeamAnalytics.insights],
    recent_matches: [...demoMatches],
    head_to_head_summary: [],
  };
}

function fallbackPlayerAnalytics(playerId: string): PlayerAnalytics {
  const player = findDemoPlayer(playerId);
  return {
    player,
    batting: { ...demoPlayerAnalytics.batting },
    bowling: { ...demoPlayerAnalytics.bowling },
    impact: { ...demoPlayerAnalytics.impact },
    insights: [...demoPlayerAnalytics.insights],
    matchwise_performance: [],
  };
}

function fallbackVenueAnalytics(venueId: string): VenueAnalytics {
  const venue = findDemoVenue(venueId);
  return {
    venue,
    metrics: { ...demoVenueAnalytics.metrics },
    insights: [...demoVenueAnalytics.insights],
  };
}

async function getPlayerAnalytics(path: string): Promise<PlayerAnalytics> {
  const headers = await buildAuthenticatedHeaders();
  let lastError: unknown = null;
  let bestCandidate: PlayerAnalytics | null = null;
  let bestScore = -1;

  for (const url of getFallbackTargets(path, "GET")) {
    try {
      const payload = await requestOnce<unknown>(url, { headers });
      const normalized = normalizePlayerAnalytics(payload);
      const score = scorePlayerAnalytics(normalized);

      if (score > bestScore) {
        bestCandidate = normalized;
        bestScore = score;
      }

      if (normalized.matchwise_performance.length > 0) {
        return normalized;
      }
    } catch (error) {
      lastError = error;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        throw error;
      }
    }
  }

  if (bestCandidate) {
    return bestCandidate;
  }

  throw lastError instanceof Error ? lastError : new Error("Request failed.");
}

export const api = {
  getMe: () => request<CurrentUserProfile>("/auth/me"),
  logLogin: () => request<{ success: boolean; log_id?: string | null }>("/auth/log-login", { method: "POST" }),
  changePassword: (payload: { current_password: string; new_password: string }) =>
    request<{ success: boolean; message: string }>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getAdminUsers: () => request<AdminUserRecord[]>("/admin/users"),
  getAdminUserLogs: (userId: string, limit = 50) =>
    request<AdminUserLogsResponse>(`/admin/users/${userId}/logs?limit=${limit}`),
  createAdminUser: (payload: { login_id: string; password: string; display_name?: string; role: string }) =>
    request<AdminUserRecord>("/admin/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateAdminUser: (userId: string, payload: { role?: string; display_name?: string; password?: string }) =>
    request<AdminUserRecord>(`/admin/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteAdminUser: (userId: string) => request<{ success: boolean }>(`/admin/users/${userId}`, { method: "DELETE" }),
  getTournaments: (includeInactive = false) =>
    request<TournamentRecord[]>(includeInactive ? "/tournaments?include_inactive=true" : "/tournaments"),
  createTournament: (payload: {
    name: string;
    season: string;
    slug?: string;
    description?: string;
    is_active?: boolean;
  }) =>
    request<TournamentRecord>("/tournaments", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTournament: (
    tournamentId: string,
    payload: {
      name?: string;
      season?: string;
      description?: string;
      is_active?: boolean;
    },
  ) =>
    request<TournamentRecord>(`/tournaments/${tournamentId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteTournament: (tournamentId: string) => request<{ success: boolean }>(`/tournaments/${tournamentId}`, { method: "DELETE" }),
  getAdminTournaments: () => request<TournamentRecord[]>("/admin/tournaments"),
  getAdminAccess: () => request<Array<{ id: string; user_id: string; tournament_id: string; role: string }>>("/admin/access"),
  grantAdminAccess: (payload: { user_id: string; tournament_id: string; role: string }) =>
    request("/admin/access", { method: "POST", body: JSON.stringify(payload) }),
  revokeAdminAccess: (accessId: string) => request(`/admin/access/${accessId}`, { method: "DELETE" }),
  getDashboard: async (tournamentId?: string | null) => {
    return normalizeDashboardData(await request<unknown>(withTournamentQuery("/analytics/dashboard", tournamentId)));
  },
  getTeams: async (tournamentId?: string | null) => {
    const scoped = tournamentId !== undefined ? tournamentId : getActiveTournamentId();
    try {
      const teams = await request<Team[]>(withTournamentQuery("/teams", scoped));
      if (Array.isArray(teams)) {
        registerTeamThemes(teams);
      }
      if (scoped) return Array.isArray(teams) ? teams : [];
      return hasItems<Team>(teams) ? teams : demoTeams;
    } catch {
      return scoped ? [] : demoTeams;
    }
  },
  getTeam: async (teamId: string, tournamentId?: string | null) => {
    const scoped = tournamentId !== undefined ? tournamentId : getActiveTournamentId();
    try {
      const analytics = await request<TeamAnalytics>(withTournamentQuery(`/analytics/team/${teamId}`, scoped));
      return analytics && analytics.team ? analytics : fallbackTeamAnalytics(teamId);
    } catch {
      return fallbackTeamAnalytics(teamId);
    }
  },
  getVenues: async (tournamentId?: string | null) => {
    const scoped = tournamentId !== undefined ? tournamentId : getActiveTournamentId();
    try {
      const venues = await request<Venue[]>(withTournamentQuery("/venues", scoped));
      if (scoped) return Array.isArray(venues) ? venues : [];
      return hasItems<Venue>(venues) ? venues : demoVenues;
    } catch {
      return scoped ? [] : demoVenues;
    }
  },
  getVenue: async (venueId: string, tournamentId?: string | null) => {
    const scoped = tournamentId !== undefined ? tournamentId : getActiveTournamentId();
    try {
      const analytics = await request<VenueAnalytics>(withTournamentQuery(`/analytics/venue/${venueId}`, scoped));
      return analytics && analytics.venue ? analytics : fallbackVenueAnalytics(venueId);
    } catch {
      return fallbackVenueAnalytics(venueId);
    }
  },
  getLeagueSettings: async () => {
    try {
      const settings = await request<LeagueSettingRecord[]>("/league-settings");
      return hasItems<LeagueSettingRecord>(settings) ? settings : (defaultLeagueSettings as unknown as LeagueSettingRecord[]);
    } catch {
      return defaultLeagueSettings as unknown as LeagueSettingRecord[];
    }
  },
  updateLeagueSetting: async (leagueSettingId: string, isActive: boolean) =>
    request<LeagueSettingRecord>(`/league-settings/${leagueSettingId}`, {
      method: "PUT",
      body: JSON.stringify({ is_active: isActive }),
    }),
  getPlayers: async (tournamentId?: string | null) => {
    const scoped = tournamentId !== undefined ? tournamentId : getActiveTournamentId();
    try {
      const players = await request<Player[]>(withTournamentQuery("/players", scoped));
      if (scoped) return Array.isArray(players) ? players : [];
      return hasItems<Player>(players) ? players : demoPlayers;
    } catch {
      return scoped ? [] : demoPlayers;
    }
  },
  getPlayersByTeam: async (teamId: string, tournamentId?: string | null) => {
    const scoped = tournamentId !== undefined ? tournamentId : getActiveTournamentId();
    try {
      const players = await request<Player[]>(withTournamentQuery(`/players/team/${teamId}`, scoped));
      if (scoped) return Array.isArray(players) ? players : [];
      return hasItems<Player>(players) ? players : demoPlayers.filter((player) => player.team_id === teamId);
    } catch {
      return scoped ? [] : demoPlayers.filter((player) => player.team_id === teamId);
    }
  },
  getPlayer: async (playerId: string, tournamentId?: string | null) => {
    const scoped = tournamentId !== undefined ? tournamentId : getActiveTournamentId();
    try {
      const analytics = await getPlayerAnalytics(withTournamentQuery(`/analytics/player/${playerId}`, scoped));
      return analytics && analytics.player ? analytics : fallbackPlayerAnalytics(playerId);
    } catch {
      return fallbackPlayerAnalytics(playerId);
    }
  },
  getTossAnalytics: async (tournamentId?: string | null): Promise<TossAnalytics> => {
    const scoped = tournamentId !== undefined ? tournamentId : getActiveTournamentId();
    const emptyToss: TossAnalytics = {
      overall: {
        toss_winner_match_win_percentage: 0,
        bat_decision_success_percentage: 0,
        bowl_decision_success_percentage: 0,
      },
      team_wise: [],
      insights: [],
    };
    try {
      const analytics = await request<TossAnalytics>(withTournamentQuery("/analytics/toss", scoped));
      if (scoped) {
        return analytics || emptyToss;
      }
      return analytics && Array.isArray(analytics.team_wise) && analytics.team_wise.length > 0 ? analytics : demoTossAnalytics;
    } catch {
      return scoped ? emptyToss : demoTossAnalytics;
    }
  },
  getMatches: async (tournamentId?: string | null) => {
    const scoped = tournamentId !== undefined ? tournamentId : getActiveTournamentId();
    try {
      const matches = await request<MatchRecord[]>(withTournamentQuery("/matches", scoped));
      if (scoped) return Array.isArray(matches) ? matches : [];
      return hasItems<MatchRecord>(matches) ? matches : demoMatches;
    } catch {
      return scoped ? [] : demoMatches;
    }
  },
  getMatch: (matchId: string) => request<MatchRecord>(`/matches/${matchId}`),
  getMatchPlayerStats: (matchId: string) => request<MatchPlayerStatRecord[]>(`/matches/${matchId}/player-stats`),
  getStandings: async (tournamentId?: string | null) => {
    const scoped = tournamentId !== undefined ? tournamentId : getActiveTournamentId();
    try {
      const standings = await request<StandingRow[]>(withTournamentQuery("/analytics/standings", scoped));
      if (scoped) return Array.isArray(standings) ? standings : [];
      return hasItems<StandingRow>(standings) ? standings : demoStandings;
    } catch {
      return scoped ? [] : demoStandings;
    }
  },
  getHeadToHead: (teamAId: string, teamBId: string, tournamentId?: string | null) =>
    request(withTournamentQuery(`/analytics/head-to-head/${teamAId}/${teamBId}`, tournamentId)),
  predictWinProbability: (payload: PredictionInput) =>
    request<PredictionOutput>("/prediction/win-probability", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createMatch: async (payload: Record<string, unknown>, tournamentId?: string | null) =>
    request<MatchRecord>("/matches", {
      method: "POST",
      body: JSON.stringify(withTournamentPayload(payload, tournamentId)),
    }),
  createPlayerStats: async (matchId: string, payload: Record<string, unknown>[], tournamentId?: string | null) =>
    request(`/matches/${matchId}/player-stats`, {
      method: "POST",
      body: JSON.stringify(payload.map((row) => withTournamentPayload(row, tournamentId))),
    }),
  createTeam: async (payload: Record<string, unknown>, tournamentId?: string | null) => {
    const created = await request<Team>("/teams", {
      method: "POST",
      body: JSON.stringify(withTournamentPayload(payload, tournamentId)),
    });
    registerTeamThemes([created]);
    return created;
  },
  updateTeam: async (teamId: string, payload: Record<string, unknown>) => {
    const updated = await request<Team>(`/teams/${teamId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    registerTeamThemes([updated]);
    return updated;
  },
  deleteTeam: (teamId: string) => request<{ success: boolean }>(`/teams/${teamId}`, { method: "DELETE" }),
  createPlayer: async (payload: Record<string, unknown>, tournamentId?: string | null) =>
    request<Player>("/players", {
      method: "POST",
      body: JSON.stringify(withTournamentPayload(payload, tournamentId)),
    }),
  deletePlayer: (playerId: string) => request<{ success: boolean }>(`/players/${playerId}`, { method: "DELETE" }),
  createPlayersBulk: async (
    payload: {
      team_id: string;
      players: Array<{ player_name: string; role?: string; batting_style?: string; bowling_style?: string | null }>;
    },
    tournamentId?: string | null,
  ) =>
    request<BulkPlayersResult>("/players/bulk", {
      method: "POST",
      body: JSON.stringify(withTournamentPayload(payload, tournamentId)),
    }),
  importPlayersFile: async (teamId: string, file: File, tournamentId?: string | null) => {
    const formData = new FormData();
    formData.append("team_id", teamId);
    const scoped = tournamentId !== undefined ? tournamentId : getActiveTournamentId();
    if (scoped) {
      formData.append("tournament_id", scoped);
    }
    formData.append("file", file);
    return request<BulkPlayersResult>("/players/import-file", {
      method: "POST",
      body: formData,
    });
  },
  createVenue: async (payload: Record<string, unknown>, tournamentId?: string | null) =>
    request<Venue>("/venues", {
      method: "POST",
      body: JSON.stringify(withTournamentPayload(payload, tournamentId)),
    }),
  deleteVenue: (venueId: string) => request<{ success: boolean }>(`/venues/${venueId}`, { method: "DELETE" }),
  deleteMatch: async (matchId: string) =>
    request(`/matches/${matchId}`, { method: "DELETE" }),
  createReport: async (matchId: string) =>
    request<MatchReportCreateResponse>(`/reports/match/${matchId}`, { method: "POST" }),
  createPlayerPerformanceReport: async (payload: PlayerPerformanceReportRequest, tournamentId?: string | null) =>
    request<PlayerPerformanceReportResponse>(withTournamentQuery("/reports/player-performance", tournamentId), {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  exportReport: async (payload: ReportExportRequest) =>
    requestBlob("/reports/export", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  importScreenshots: async (files: File[], tournamentId?: string | null) => {
    const formData = new FormData();
    files.forEach((file) => formData.append("files", file));
    return request<MatchImportRecord>(withTournamentQuery("/imports/screenshot", tournamentId), {
      method: "POST",
      body: formData,
    });
  },
  importUrl: async (url: string, tournamentId?: string | null) =>
    request<MatchImportRecord>(withTournamentQuery("/imports/url", tournamentId), {
      method: "POST",
      body: JSON.stringify(withTournamentPayload({ url }, tournamentId)),
    }),
  importPdf: async (file: File, tournamentId?: string | null) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<MatchImportRecord>(withTournamentQuery("/imports/pdf", tournamentId), {
      method: "POST",
      body: formData,
    });
  },
  getImport: (importId: string) => request<MatchImportRecord>(`/imports/${importId}`),
  getImportForMatch: (matchId: string) => request<MatchImportRecord>(`/imports/match/${matchId}`),
  confirmImport: async (payload: ImportConfirmPayload, tournamentId?: string | null) =>
    request<ImportConfirmResult>(withTournamentQuery("/imports/confirm", tournamentId), {
      method: "POST",
      body: JSON.stringify(withTournamentPayload(payload as unknown as Record<string, unknown>, tournamentId)),
    }),
  getReports: (tournamentId?: string | null) =>
    request<ReportRecord[]>(withTournamentQuery("/reports", tournamentId)),
  getOpponentStrategy: (ourTeamId: string, opponentTeamId: string, venueId: string, tournamentId?: string | null) =>
    request(withTournamentQuery(`/analytics/opponent-strategy/${ourTeamId}/${opponentTeamId}/${venueId}`, tournamentId)),
};

export type ApiClient = typeof api;
