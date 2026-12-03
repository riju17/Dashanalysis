"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { api, type AdminUserRecord, type AuditLogRecord, type TournamentRecord } from "@/lib/api";
import { useAuth } from "@/components/providers/AuthProvider";
import { useTournament } from "@/components/providers/TournamentProvider";
import { AppShell } from "@/components/layout/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import { Loader } from "@/components/ui/Loader";
import { ErrorState } from "@/components/ui/ErrorState";
import { EmptyState } from "@/components/ui/EmptyState";
import { TeamForm } from "@/components/forms/TeamForm";
import { VenueForm } from "@/components/forms/VenueForm";
import { PlayerBulkForm } from "@/components/forms/PlayerBulkForm";
import type { Player, Team, Venue } from "@/types/cricket";

type AccessGrantRow = {
  id: string;
  user_id: string;
  tournament_id: string;
  role: string;
  is_active?: boolean;
};

function generateStrongPassword(length = 12): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
  const bytes = new Uint32Array(length);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (value) => chars[value % chars.length]).join("");
  }
  return Array.from({ length }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

function formatRoleLabel(role: string): string {
  const lower = (role || "").toLowerCase();
  if (lower === "owner" || lower === "admin") return "Admin";
  if (lower === "analyst") return "Analyst";
  if (lower === "viewer") return "Viewer";
  return role || "Viewer";
}

function formatActionLabel(action: string): string {
  const labels: Record<string, string> = {
    login: "Signed in",
    password_changed: "Changed own password",
    password_reset: "Password reset by admin",
    user_created: "Account created",
    user_updated: "Account updated",
    tournament_access_granted: "Tournament access granted",
    tournament_access_revoked: "Tournament access revoked",
  };
  return labels[action] || action.replaceAll("_", " ");
}

export default function AdminPage() {
  const { user: currentUser, loading: authLoading, isAdmin } = useAuth();
  const { activeTournament, activeTournamentId, refreshTournaments, selectTournament } = useTournament();
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [playerTeamFilter, setPlayerTeamFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [userError, setUserError] = useState("");
  const [userNotice, setUserNotice] = useState("");
  const [newUser, setNewUser] = useState({
    login_id: "",
    display_name: "",
    password: "",
    role: "Analyst",
  });
  const [newUserTournamentIds, setNewUserTournamentIds] = useState<string[]>([]);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{ login_id: string; password: string; role: string } | null>(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);
  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Per-user inspector (click on a user like Rajesh -> view login logs + edit tournament visibility)
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [userLogs, setUserLogs] = useState<Record<string, AuditLogRecord[]>>({});
  const [logsLoadingId, setLogsLoadingId] = useState<string | null>(null);
  const [logsError, setLogsError] = useState("");
  const [accessBusyKey, setAccessBusyKey] = useState<string | null>(null);

  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [newTournament, setNewTournament] = useState({
    name: "",
    season: String(new Date().getFullYear()),
    slug: "",
    description: "",
  });
  const [creatingTournament, setCreatingTournament] = useState(false);
  const [tournamentError, setTournamentError] = useState("");
  const [tournamentNotice, setTournamentNotice] = useState("");
  const [access, setAccess] = useState<AccessGrantRow[]>([]);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setUserError("");
    try {
      const [teamList, playerList, venueList, tournamentList, accessList, userList] = await Promise.all([
        api.getTeams(activeTournamentId),
        api.getPlayers(activeTournamentId),
        api.getVenues(activeTournamentId),
        api.getAdminTournaments(),
        api.getAdminAccess(),
        api.getAdminUsers().catch((reason) => {
          setUserError(reason instanceof Error ? reason.message : "Could not load user accounts.");
          return [] as AdminUserRecord[];
        }),
      ]);
      setTeams(teamList);
      setPlayers(playerList);
      setVenues(venueList);
      setTournaments(tournamentList);
      setAccess(accessList);
      setUsers(userList);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load admin data.");
    } finally {
      setLoading(false);
    }
  }, [activeTournamentId]);

  useEffect(() => {
    if (authLoading) return;
    if (isAdmin) {
      load();
    } else {
      setLoading(false);
    }
  }, [authLoading, isAdmin, load]);

  const tournamentLookup = useMemo(() => new Map(tournaments.map((item) => [item.id, item])), [tournaments]);
  const teamLookup = useMemo(() => new Map(teams.map((item) => [item.id, item])), [teams]);

  const accessByUser = useMemo(() => {
    const map = new Map<string, AccessGrantRow[]>();
    for (const row of access) {
      if (row.is_active === false) continue;
      const list = map.get(row.user_id) || [];
      list.push(row);
      map.set(row.user_id, list);
    }
    return map;
  }, [access]);

  const playerCountByTeam = useMemo(() => {
    const counts = new Map<string, number>();
    for (const player of players) {
      counts.set(player.team_id, (counts.get(player.team_id) || 0) + 1);
    }
    return counts;
  }, [players]);

  const filteredPlayers = useMemo(() => {
    if (playerTeamFilter === "all") return players;
    return players.filter((player) => player.team_id === playerTeamFilter);
  }, [players, playerTeamFilter]);

  const fetchUserLogs = useCallback(async (userId: string) => {
    setLogsLoadingId(userId);
    setLogsError("");
    try {
      const response = await api.getAdminUserLogs(userId, 50);
      setUserLogs((current) => ({ ...current, [userId]: response.logs || [] }));
    } catch (reason) {
      setLogsError(reason instanceof Error ? reason.message : "Could not load user activity logs.");
    } finally {
      setLogsLoadingId(null);
    }
  }, []);

  const toggleUserInspector = (userId: string) => {
    if (selectedUserId === userId) {
      setSelectedUserId(null);
      return;
    }
    setSelectedUserId(userId);
    fetchUserLogs(userId);
  };

  const toggleNewUserTournament = (tournamentId: string) => {
    setNewUserTournamentIds((current) =>
      current.includes(tournamentId) ? current.filter((id) => id !== tournamentId) : [...current, tournamentId],
    );
  };

  const handleCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setUserError("");
    setUserNotice("");
    setCreatedCredentials(null);
    setCreatingUser(true);
    try {
      const created = await api.createAdminUser({
        login_id: newUser.login_id.trim(),
        display_name: newUser.display_name.trim() || undefined,
        password: newUser.password,
        role: newUser.role,
      });

      if (newUser.role !== "Admin" && newUserTournamentIds.length > 0) {
        await Promise.all(
          newUserTournamentIds.map((tournamentId) =>
            api.grantAdminAccess({
              user_id: created.id,
              tournament_id: tournamentId,
              role: newUser.role,
            }),
          ),
        );
        setAccess(await api.getAdminAccess());
      }

      setUsers((current) => [...current, created].sort((a, b) => a.login_id.localeCompare(b.login_id)));
      setCreatedCredentials({
        login_id: created.login_id,
        password: newUser.password,
        role: created.role,
      });
      setCopiedCredentials(false);
      setNewUser({ login_id: "", display_name: "", password: "", role: "Analyst" });
      setNewUserTournamentIds([]);
      setUserNotice(
        `Created Login ID @${created.login_id} (${created.role})${
          newUser.role !== "Admin" && newUserTournamentIds.length > 0
            ? ` with access to ${newUserTournamentIds.length} tournament(s).`
            : "."
        }`,
      );
      setSelectedUserId(created.id);
      fetchUserLogs(created.id);
    } catch (reason) {
      setUserError(reason instanceof Error ? reason.message : "Could not create user.");
    } finally {
      setCreatingUser(false);
    }
  };

  const handleRoleChange = async (userId: string, nextRole: string) => {
    setUserError("");
    setUserNotice("");
    setBusyUserId(userId);
    try {
      const updated = await api.updateAdminUser(userId, { role: nextRole });
      setUsers((current) => current.map((item) => (item.id === userId ? updated : item)));
      setUserNotice(`Updated @${updated.login_id} to ${updated.role}.`);
      if (selectedUserId === userId) {
        fetchUserLogs(userId);
      }
    } catch (reason) {
      setUserError(reason instanceof Error ? reason.message : "Could not update user role.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetPassword = async (userId: string) => {
    if (resetPasswordValue.length < 8) {
      setUserError("Reset password must be at least 8 characters.");
      return;
    }
    setUserError("");
    setUserNotice("");
    setBusyUserId(userId);
    try {
      const updated = await api.updateAdminUser(userId, { password: resetPasswordValue });
      setUserNotice(`Password reset for @${updated.login_id}.`);
      setResetUserId(null);
      setResetPasswordValue("");
      if (selectedUserId === userId) {
        fetchUserLogs(userId);
      }
    } catch (reason) {
      setUserError(reason instanceof Error ? reason.message : "Could not reset password.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteUser = async (target: AdminUserRecord) => {
    if (!confirm(`Delete Login ID @${target.login_id}? This permanently revokes access.`)) {
      return;
    }
    setUserError("");
    setUserNotice("");
    setBusyUserId(target.id);
    try {
      await api.deleteAdminUser(target.id);
      setUsers((current) => current.filter((item) => item.id !== target.id));
      setAccess((current) => current.filter((item) => item.user_id !== target.id));
      if (selectedUserId === target.id) setSelectedUserId(null);
      setUserNotice(`Deleted account @${target.login_id}.`);
    } catch (reason) {
      setUserError(reason instanceof Error ? reason.message : "Could not delete user.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleUserTournament = async (
    account: AdminUserRecord,
    tournament: TournamentRecord,
    existingGrant: AccessGrantRow | undefined,
  ) => {
    const key = `${account.id}:${tournament.id}`;
    setAccessBusyKey(key);
    setUserError("");
    setUserNotice("");
    try {
      if (existingGrant) {
        await api.revokeAdminAccess(existingGrant.id);
        setAccess((current) => current.filter((item) => item.id !== existingGrant.id));
        setUserNotice(`Removed ${tournament.name} access for @${account.login_id}.`);
      } else {
        const defaultRole = account.role === "Admin" ? "Admin" : account.role === "Analyst" ? "Analyst" : "Viewer";
        await api.grantAdminAccess({
          user_id: account.id,
          tournament_id: tournament.id,
          role: defaultRole,
        });
        setAccess(await api.getAdminAccess());
        setUserNotice(`Granted ${tournament.name} (${defaultRole}) to @${account.login_id}.`);
      }
      if (selectedUserId === account.id) {
        fetchUserLogs(account.id);
      }
    } catch (reason) {
      setUserError(reason instanceof Error ? reason.message : "Could not update tournament access.");
    } finally {
      setAccessBusyKey(null);
    }
  };

  const handleChangeUserTournamentRole = async (
    account: AdminUserRecord,
    tournament: TournamentRecord,
    nextRole: string,
  ) => {
    const key = `${account.id}:${tournament.id}`;
    setAccessBusyKey(key);
    setUserError("");
    try {
      await api.grantAdminAccess({
        user_id: account.id,
        tournament_id: tournament.id,
        role: nextRole,
      });
      setAccess(await api.getAdminAccess());
      setUserNotice(`Updated @${account.login_id}'s role on ${tournament.name} to ${nextRole}.`);
      if (selectedUserId === account.id) {
        fetchUserLogs(account.id);
      }
    } catch (reason) {
      setUserError(reason instanceof Error ? reason.message : "Could not update tournament role.");
    } finally {
      setAccessBusyKey(null);
    }
  };

  const copyCreatedCredentials = async () => {
    if (!createdCredentials) return;
    const text = `StatStrike Login\nLogin ID: ${createdCredentials.login_id}\nPassword: ${createdCredentials.password}\nRole: ${createdCredentials.role}`;
    await navigator.clipboard.writeText(text);
    setCopiedCredentials(true);
  };

  const handleCreateTournament = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTournamentError("");
    setTournamentNotice("");
    setCreatingTournament(true);
    try {
      const created = await api.createTournament({
        name: newTournament.name.trim(),
        season: newTournament.season.trim(),
        slug: newTournament.slug.trim() || undefined,
        description: newTournament.description.trim() || undefined,
        is_active: true,
      });
      setTournaments((current) => [...current, created]);
      setNewTournament({ name: "", season: String(new Date().getFullYear()), slug: "", description: "" });
      setTournamentNotice(`Created tournament "${created.name}" (${created.slug}).`);
      await refreshTournaments();
    } catch (reason) {
      setTournamentError(reason instanceof Error ? reason.message : "Could not create tournament.");
    } finally {
      setCreatingTournament(false);
    }
  };

  const toggleTournamentVisibility = async (tournament: TournamentRecord) => {
    setTournamentError("");
    setTournamentNotice("");
    try {
      const updated = await api.updateTournament(tournament.id, { is_active: !tournament.is_active });
      setTournaments((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setTournamentNotice(`${updated.name} is now ${updated.is_active ? "Visible" : "Hidden"}.`);
      await refreshTournaments();
    } catch (reason) {
      setTournamentError(reason instanceof Error ? reason.message : "Could not update tournament visibility.");
    }
  };

  const handleDeleteTournament = async (tournament: TournamentRecord) => {
    if (!confirm(`Delete "${tournament.name}"? This permanently deletes its teams, players, venues, matches, and access.`)) return;
    setTournamentError("");
    setTournamentNotice("");
    setDeletingKey(`tournament:${tournament.id}`);
    try {
      await api.deleteTournament(tournament.id);
      setTournaments((current) => current.filter((item) => item.id !== tournament.id));
      setTournamentNotice(`Deleted tournament "${tournament.name}".`);
      await refreshTournaments();
      await load();
    } catch (reason) {
      setTournamentError(reason instanceof Error ? reason.message : "Could not delete tournament.");
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeleteTeam = async (team: Team) => {
    if (!confirm(`Delete ${team.team_name}? Its players and matches will also be deleted.`)) return;
    setError("");
    setDeletingKey(`team:${team.id}`);
    try {
      await api.deleteTeam(team.id);
      setTeams((current) => current.filter((item) => item.id !== team.id));
      setPlayers((current) => current.filter((item) => item.team_id !== team.id));
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete team.");
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeletePlayer = async (player: Player) => {
    if (!confirm(`Delete ${player.player_name}?`)) return;
    setError("");
    setDeletingKey(`player:${player.id}`);
    try {
      await api.deletePlayer(player.id);
      setPlayers((current) => current.filter((item) => item.id !== player.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete player.");
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeleteVenue = async (venue: Venue) => {
    if (!confirm(`Delete ${venue.venue_name}? Its matches will also be deleted.`)) return;
    setError("");
    setDeletingKey(`venue:${venue.id}`);
    try {
      await api.deleteVenue(venue.id);
      setVenues((current) => current.filter((item) => item.id !== venue.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete venue.");
    } finally {
      setDeletingKey(null);
    }
  };

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-white">
        <Loader />
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 text-white">
        <GlassCard className="max-w-md p-8 text-center">
          <h1 className="text-2xl font-semibold">Admin access required</h1>
          <p className="mt-2 text-sm text-slate-400">
            Sign in with an Admin Login ID to manage user accounts, tournament visibility, squads, and team branding.
          </p>
          <NeonButton className="mt-6" onClick={() => window.location.assign("/login?next=%2Fadmin")}>
            Go to sign in
          </NeonButton>
        </GlassCard>
      </main>
    );
  }

  return (
    <AppShell
      title="Admin Panel"
      subtitle="Manage Login IDs, per-user tournament visibility & login logs, tournaments, team logos/colors, venues, and squad players."
      actionLabel="Reload"
      onAction={load}
    >
      {loading && <Loader />}
      {error && !loading && <ErrorState message={error} onRetry={load} />}
      {!loading && !error && (
        <div className="space-y-6">
          {/* 1. USER ACCOUNTS + CLICK-TO-INSPECT TOURNAMENT ACCESS & LOGIN LOGS */}
          <GlassCard className="border-cyan-300/20 bg-gradient-to-br from-slate-950 via-slate-900/90 to-cyan-950/35">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.32em] text-cyan-200/70">User Accounts &amp; Access</p>
                <h3 className="mt-1 flex items-center gap-2 text-lg font-semibold text-white">
                  <Users className="h-5 w-5 text-cyan-300" />
                  Login IDs, Per-Tournament Visibility &amp; Login Logs
                </h3>
                <p className="mt-1 text-sm text-slate-400">
                  Click any user below (e.g. Rajesh) to choose which tournaments they can see and inspect their login &amp; activity logs.
                </p>
              </div>
              <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1 text-xs font-semibold text-cyan-100">
                {users.length} account{users.length === 1 ? "" : "s"}
              </span>
            </div>

            <form onSubmit={handleCreateUser} className="mt-5 space-y-3">
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1.2fr_0.8fr_auto]">
                <input
                  required
                  placeholder="Login ID (e.g. rajesh_analyst)"
                  value={newUser.login_id}
                  onChange={(event) => setNewUser({ ...newUser, login_id: event.target.value })}
                  className="rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/50"
                />
                <input
                  placeholder="Display name (e.g. Rajesh)"
                  value={newUser.display_name}
                  onChange={(event) => setNewUser({ ...newUser, display_name: event.target.value })}
                  className="rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/50"
                />
                <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-slate-900 px-3">
                  <input
                    required
                    minLength={8}
                    type={showNewPassword ? "text" : "password"}
                    placeholder="Password (min 8 chars)"
                    value={newUser.password}
                    onChange={(event) => setNewUser({ ...newUser, password: event.target.value })}
                    className="w-full bg-transparent py-3 text-sm text-white outline-none"
                  />
                  <button
                    type="button"
                    title="Generate strong password"
                    onClick={() => {
                      setNewUser((current) => ({ ...current, password: generateStrongPassword() }));
                      setShowNewPassword(true);
                    }}
                    className="rounded-lg p-1.5 text-cyan-300 transition hover:bg-white/5"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title={showNewPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowNewPassword((value) => !value)}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:text-white"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <select
                  value={newUser.role}
                  onChange={(event) => setNewUser({ ...newUser, role: event.target.value })}
                  className="rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/50"
                >
                  <option value="Viewer">Viewer</option>
                  <option value="Analyst">Analyst</option>
                  <option value="Admin">Admin</option>
                </select>
                <NeonButton type="submit" loading={creatingUser}>
                  <UserPlus className="h-4 w-4" />
                  Create user
                </NeonButton>
              </div>

              {newUser.role !== "Admin" && tournaments.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-2.5 text-xs">
                  <span className="text-slate-400">Visible tournaments for new user (leave unselected for all active):</span>
                  {tournaments.map((tournament) => {
                    const checked = newUserTournamentIds.includes(tournament.id);
                    return (
                      <button
                        key={tournament.id}
                        type="button"
                        onClick={() => toggleNewUserTournament(tournament.id)}
                        className={`rounded-full border px-3 py-1 font-medium transition ${
                          checked
                            ? "border-cyan-300/60 bg-cyan-400/20 text-cyan-100"
                            : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
                        }`}
                      >
                        {checked ? "✓ " : "+ "}
                        {tournament.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </form>

            {userError && (
              <p className="mt-3 rounded-2xl border border-rose-300/20 bg-rose-400/10 px-4 py-2.5 text-xs text-rose-200">
                {userError}
              </p>
            )}
            {userNotice && (
              <p className="mt-3 rounded-2xl border border-emerald-300/20 bg-emerald-400/10 px-4 py-2.5 text-xs text-emerald-200">
                {userNotice}
              </p>
            )}

            {createdCredentials && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-300/30 bg-cyan-400/10 px-4 py-3 text-xs text-cyan-100">
                <div>
                  <p className="font-semibold text-white">New account credentials (copy now — password will not be shown again):</p>
                  <p className="mt-1 font-mono">
                    Login ID: <span className="text-white">{createdCredentials.login_id}</span> • Password:{" "}
                    <span className="text-white">{createdCredentials.password}</span> • Role: {createdCredentials.role}
                  </p>
                </div>
                <NeonButton className="bg-white/15" onClick={copyCreatedCredentials}>
                  {copiedCredentials ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copiedCredentials ? "Copied" : "Copy"}
                </NeonButton>
              </div>
            )}

            <div className="mt-5 space-y-2.5">
              {users.length === 0 && (
                <div className="rounded-2xl border border-dashed border-white/10 bg-white/5 px-4 py-4 text-xs text-slate-400">
                  No users returned yet. Create a Login ID above or verify your Supabase service key in <code className="font-mono">backend/.env</code>.
                </div>
              )}
              {users.map((account) => {
                const isSelf = currentUser?.id === account.id;
                const isResetting = resetUserId === account.id;
                const isSelected = selectedUserId === account.id;
                const userGrants = accessByUser.get(account.id) || [];
                const logs = userLogs[account.id] || [];

                return (
                  <div
                    key={account.id}
                    className={`rounded-2xl border transition ${
                      isSelected
                        ? "border-cyan-300/45 bg-cyan-950/25 shadow-[0_0_24px_rgba(34,211,238,0.12)]"
                        : "border-white/10 bg-white/5 hover:border-white/20"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleUserInspector(account.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-white/10 bg-slate-900 text-cyan-300">
                          {isSelected ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-white">{account.display_name}</span>
                            <span className="rounded-full border border-white/10 bg-slate-900 px-2.5 py-0.5 font-mono text-xs text-cyan-200">
                              @{account.login_id}
                            </span>
                            <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-cyan-100">
                              {account.role}
                            </span>
                            {isSelf && (
                              <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-200">
                                You
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                            <span>
                              {account.last_sign_in_at
                                ? `Last sign-in: ${new Date(account.last_sign_in_at).toLocaleString()}`
                                : "Never signed in"}
                            </span>
                            <span>•</span>
                            <span className="text-cyan-200/80">
                              {account.role === "Admin"
                                ? "All tournaments (Admin)"
                                : userGrants.length === 0
                                  ? "All active tournaments (unrestricted)"
                                  : `Allowed: ${userGrants
                                      .map((g) => tournamentLookup.get(g.tournament_id)?.name || "Tournament")
                                      .join(", ")}`}
                            </span>
                          </div>
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleUserInspector(account.id)}
                          className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                            isSelected
                              ? "border-cyan-300/50 bg-cyan-400/20 text-cyan-100"
                              : "border-white/10 bg-white/5 text-cyan-200 hover:border-cyan-300/40"
                          }`}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {isSelected ? "Hide access & logs" : "Access & logs"}
                        </button>

                        <select
                          aria-label={`Role for ${account.login_id}`}
                          disabled={busyUserId === account.id || isSelf}
                          value={account.role}
                          onChange={(event) => handleRoleChange(account.id, event.target.value)}
                          className="rounded-xl border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-white disabled:opacity-50"
                        >
                          <option value="Viewer">Viewer</option>
                          <option value="Analyst">Analyst</option>
                          <option value="Admin">Admin</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => {
                            if (isResetting) {
                              setResetUserId(null);
                              setResetPasswordValue("");
                            } else {
                              setResetUserId(account.id);
                              setResetPasswordValue("");
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 transition hover:border-cyan-300/40 hover:text-white"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Reset password
                        </button>

                        {!isSelf && (
                          <button
                            type="button"
                            disabled={busyUserId === account.id}
                            onClick={() => handleDeleteUser(account)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:border-rose-300/40 hover:bg-rose-500/20 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    </div>

                    {isResetting && (
                      <div className="mx-4 mb-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                        <input
                          type="text"
                          minLength={8}
                          placeholder="New password (min 8 chars)"
                          value={resetPasswordValue}
                          onChange={(event) => setResetPasswordValue(event.target.value)}
                          className="min-w-[220px] flex-1 rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-cyan-300/50"
                        />
                        <button
                          type="button"
                          onClick={() => setResetPasswordValue(generateStrongPassword())}
                          className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-cyan-200 hover:bg-white/10"
                        >
                          Generate
                        </button>
                        <NeonButton loading={busyUserId === account.id} onClick={() => handleResetPassword(account.id)}>
                          Save password
                        </NeonButton>
                      </div>
                    )}

                    {/* CLICKED USER INSPECTOR: PER-TOURNAMENT VISIBILITY + LOGIN/ACTIVITY LOGS */}
                    {isSelected && (
                      <div className="grid gap-4 border-t border-cyan-300/20 bg-slate-950/60 p-4 lg:grid-cols-2">
                        {/* Column 1: Tournament Visibility Matrix */}
                        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                              <Trophy className="h-4 w-4 text-cyan-300" />
                              Tournament Visibility for {account.display_name}
                            </h4>
                          </div>
                          <p className="mt-1 text-xs text-slate-400">
                            {account.role === "Admin"
                              ? "Global Admins automatically have full access to every tournament."
                              : userGrants.length === 0
                                ? "Currently unrestricted (can see all active tournaments). Turn ON one or more tournaments below to restrict this user only to selected tournaments."
                                : `Restricted to ${userGrants.length} enabled tournament${userGrants.length === 1 ? "" : "s"}. All other tournaments are hidden for @${account.login_id}.`}
                          </p>

                          <div className="mt-3 space-y-2">
                            {tournaments.length === 0 && (
                              <p className="text-xs text-slate-500">No tournaments created yet.</p>
                            )}
                            {tournaments.map((tournament) => {
                              const existingGrant = userGrants.find((g) => g.tournament_id === tournament.id);
                              const busy = accessBusyKey === `${account.id}:${tournament.id}`;
                              const isAllowed = account.role === "Admin" || Boolean(existingGrant);
                              return (
                                <div
                                  key={tournament.id}
                                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                                    isAllowed ? "border-cyan-300/30 bg-cyan-400/10" : "border-white/10 bg-white/5"
                                  }`}
                                >
                                  <div>
                                    <p className="font-semibold text-white">{tournament.name}</p>
                                    <p className="text-[11px] text-slate-400">
                                      Season {tournament.season} • {tournament.is_active ? "Active" : "Hidden"}
                                    </p>
                                  </div>
                                  {account.role === "Admin" ? (
                                    <span className="rounded-full bg-emerald-400/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                                      Full Admin
                                    </span>
                                  ) : (
                                    <div className="flex items-center gap-2">
                                      {existingGrant && (
                                        <select
                                          disabled={busy}
                                          value={formatRoleLabel(existingGrant.role)}
                                          onChange={(event) =>
                                            handleChangeUserTournamentRole(account, tournament, event.target.value)
                                          }
                                          className="rounded-lg border border-white/15 bg-slate-950 px-2 py-1 text-xs text-white"
                                        >
                                          <option value="Viewer">Viewer</option>
                                          <option value="Analyst">Analyst</option>
                                          <option value="Admin">Admin</option>
                                        </select>
                                      )}
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleToggleUserTournament(account, tournament, existingGrant)}
                                        className={`rounded-lg px-3 py-1 text-xs font-semibold transition disabled:opacity-50 ${
                                          existingGrant
                                            ? "border border-emerald-300/40 bg-emerald-400/20 text-emerald-100 hover:bg-rose-500/25 hover:text-rose-100"
                                            : "border border-white/15 bg-white/10 text-slate-200 hover:border-cyan-300/40 hover:bg-cyan-400/20 hover:text-white"
                                        }`}
                                      >
                                        {busy ? "Saving..." : existingGrant ? "Visible ✓" : "Grant access"}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Column 2: Login & Activity Logs */}
                        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                              <Activity className="h-4 w-4 text-cyan-300" />
                              Login &amp; Activity Logs for {account.display_name}
                            </h4>
                            <button
                              type="button"
                              onClick={() => fetchUserLogs(account.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-cyan-200 hover:bg-white/10"
                            >
                              <RefreshCw className={`h-3 w-3 ${logsLoadingId === account.id ? "animate-spin" : ""}`} />
                              Refresh
                            </button>
                          </div>

                          <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                            <div className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2">
                              <p className="text-slate-400">Account created</p>
                              <p className="mt-0.5 font-medium text-white">
                                {account.created_at ? new Date(account.created_at).toLocaleString() : "—"}
                              </p>
                            </div>
                            <div className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2">
                              <p className="text-slate-400">Last sign-in</p>
                              <p className="mt-0.5 font-medium text-white">
                                {account.last_sign_in_at ? new Date(account.last_sign_in_at).toLocaleString() : "Never"}
                              </p>
                            </div>
                          </div>

                          {logsError && <p className="mt-2 text-xs text-rose-300">{logsError}</p>}

                          <div className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1">
                            {logsLoadingId === account.id && (
                              <p className="text-xs text-slate-400">Loading activity logs...</p>
                            )}
                            {logsLoadingId !== account.id && logs.length === 0 && (
                              <p className="rounded-xl border border-dashed border-white/10 bg-white/5 px-3 py-3 text-xs text-slate-400">
                                No login events recorded yet. Future logins and permission changes for @{account.login_id} will appear here automatically.
                              </p>
                            )}
                            {logs.map((entry) => {
                              const meta = (entry.metadata || {}) as Record<string, string>;
                              const linkedTournament = entry.tournament_id
                                ? tournamentLookup.get(entry.tournament_id)?.name
                                : null;
                              return (
                                <div
                                  key={entry.id}
                                  className="rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span
                                      className={`font-semibold ${
                                        entry.action === "login" ? "text-emerald-300" : "text-cyan-200"
                                      }`}
                                    >
                                      {formatActionLabel(entry.action)}
                                      {linkedTournament ? ` • ${linkedTournament}` : ""}
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                      <Clock className="h-3 w-3" />
                                      {entry.created_at ? new Date(entry.created_at).toLocaleString() : "Just now"}
                                    </span>
                                  </div>
                                  {(meta.ip || meta.role || meta.by_login_id) && (
                                    <p className="mt-1 text-[11px] text-slate-400">
                                      {meta.role ? `Role: ${meta.role}` : ""}
                                      {meta.ip ? `${meta.role ? " • " : ""}IP: ${meta.ip}` : ""}
                                      {meta.by_login_id ? `${meta.role || meta.ip ? " • " : ""}By: @${meta.by_login_id}` : ""}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </GlassCard>

          {/* 2. TOURNAMENTS MANAGER */}
          <GlassCard className="border-cyan-300/20 bg-gradient-to-r from-slate-950 via-cyan-950/40 to-slate-950">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.32em] text-cyan-200/70">Tournaments</p>
                <h3 className="mt-1 flex items-center gap-2 text-lg font-semibold text-white">
                  <Trophy className="h-5 w-5 text-cyan-300" />
                  Create &amp; manage isolated tournament workspaces
                </h3>
                <p className="mt-1 text-sm text-slate-400">
                  Backed directly by <code className="font-mono text-cyan-200">public.tournaments</code>. Switch workspace below to add teams, players, and venues for that league.
                </p>
              </div>
              <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1 text-xs font-semibold text-cyan-100">
                {tournaments.length} tournament{tournaments.length === 1 ? "" : "s"}
              </span>
            </div>

            <form onSubmit={handleCreateTournament} className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-[1.2fr_0.6fr_0.9fr_1.4fr_auto]">
              <input
                required
                placeholder="Tournament name (e.g. Assam Premier League)"
                value={newTournament.name}
                onChange={(event) => setNewTournament({ ...newTournament, name: event.target.value })}
                className="rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/50"
              />
              <input
                required
                placeholder="Season (e.g. 2026)"
                value={newTournament.season}
                onChange={(event) => setNewTournament({ ...newTournament, season: event.target.value })}
                className="rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/50"
              />
              <input
                placeholder="Slug (optional, e.g. apl-2026)"
                value={newTournament.slug}
                onChange={(event) => setNewTournament({ ...newTournament, slug: event.target.value })}
                className="rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/50"
              />
              <input
                placeholder="Short description (optional)"
                value={newTournament.description}
                onChange={(event) => setNewTournament({ ...newTournament, description: event.target.value })}
                className="rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/50"
              />
              <NeonButton type="submit" loading={creatingTournament}>
                <Plus className="h-4 w-4" />
                Add tournament
              </NeonButton>
            </form>

            {tournamentError && (
              <p className="mt-3 rounded-2xl border border-rose-300/20 bg-rose-400/10 px-4 py-2.5 text-xs text-rose-200">
                {tournamentError}
              </p>
            )}
            {tournamentNotice && (
              <p className="mt-3 rounded-2xl border border-emerald-300/20 bg-emerald-400/10 px-4 py-2.5 text-xs text-emerald-200">
                {tournamentNotice}
              </p>
            )}

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {tournaments.map((tournament) => {
                const isVisible = tournament.is_active;
                const isSelected = activeTournament?.id === tournament.id;
                return (
                  <div
                    key={tournament.id}
                    className={`rounded-3xl border p-4 ${
                      isVisible ? "border-cyan-300/20 bg-cyan-400/10" : "border-white/10 bg-white/5"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-base font-semibold text-white">{tournament.name}</p>
                          {isSelected && (
                            <span className="rounded-full bg-cyan-400/25 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-cyan-100">
                              Active workspace
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm text-slate-400">
                          {tournament.description || "Isolated tournament analytics workspace."}
                        </p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${isVisible ? "bg-emerald-400/20 text-emerald-200" : "bg-slate-500/20 text-slate-300"}`}>
                        {isVisible ? "Visible" : "Hidden"}
                      </span>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs uppercase tracking-[0.22em] text-slate-400">
                        {tournament.slug} • Season {tournament.season}
                      </div>
                      <div className="flex items-center gap-2">
                        {!isSelected && isVisible && (
                          <button
                            type="button"
                            onClick={() => selectTournament(tournament.slug, "/admin")}
                            className="rounded-xl border border-cyan-300/30 bg-cyan-400/10 px-3 py-1.5 text-xs font-medium text-cyan-100 hover:bg-cyan-400/20"
                          >
                            Switch here
                          </button>
                        )}
                        <NeonButton className="bg-white/10" onClick={() => toggleTournamentVisibility(tournament)}>
                          {isVisible ? (
                            <>
                              Hide <EyeOff className="h-4 w-4" />
                            </>
                          ) : (
                            <>
                              Show <Eye className="h-4 w-4" />
                            </>
                          )}
                        </NeonButton>
                        <NeonButton
                          className="bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
                          onClick={() => handleDeleteTournament(tournament)}
                          loading={deletingKey === `tournament:${tournament.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete
                        </NeonButton>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </GlassCard>

          {/* 3. ADD TEAM (WITH LOGO COLOR EXTRACTION), ADD VENUE, AND BULK ADD PLAYERS */}
          <div className="grid gap-4 xl:grid-cols-2">
            <TeamForm
              onSaved={load}
              editingTeam={editingTeam}
              onCancelEdit={() => setEditingTeam(null)}
            />
            <VenueForm onSaved={load} />
          </div>

          <PlayerBulkForm teams={teams} onSaved={load} />

          {/* 4. ACTIVE TOURNAMENT TEAMS, SQUAD PLAYERS, AND VENUES */}
          <div className="grid gap-4 xl:grid-cols-3">
            <GlassCard>
              <h3 className="text-lg font-semibold text-white">
                Teams {activeTournament ? `(${activeTournament.name})` : ""}
              </h3>
              <div className="mt-4 space-y-2">
                {teams.length === 0 && <p className="text-xs text-slate-500">No teams in this tournament yet.</p>}
                {teams.map((team) => (
                  <div
                    key={team.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-3 text-sm text-slate-300"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {team.logo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={team.logo_url}
                          alt={team.team_name}
                          className="h-9 w-9 shrink-0 rounded-xl border border-white/15 bg-slate-900 object-contain p-1"
                        />
                      ) : (
                        <div
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-bold text-white"
                          style={{ background: team.primary_color || "#2563EB" }}
                        >
                          {team.short_name || team.team_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-white">{team.team_name}</p>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full border border-white/20"
                            style={{ background: team.primary_color || "#38BDF8" }}
                          />
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full border border-white/20"
                            style={{ background: team.secondary_color || "#1E3A8A" }}
                          />
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full border border-white/20"
                            style={{ background: team.accent_color || "#93C5FD" }}
                          />
                          <span className="ml-1">{playerCountByTeam.get(team.id) || 0} players</span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingTeam(team)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-cyan-200 hover:border-cyan-300/40"
                    >
                      <Pencil className="h-3 w-3" />
                      Logo / Colors
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTeam(team)}
                      disabled={deletingKey === `team:${team.id}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-300/20 bg-rose-400/10 px-2.5 py-1.5 text-xs text-rose-200 hover:bg-rose-400/20 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </GlassCard>

            <GlassCard>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-semibold text-white">
                  Players ({filteredPlayers.length})
                </h3>
                <select
                  value={playerTeamFilter}
                  onChange={(event) => setPlayerTeamFilter(event.target.value)}
                  className="max-w-[160px] rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="all">All teams</option>
                  {teams.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.team_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-4 max-h-96 space-y-2 overflow-y-auto pr-1">
                {filteredPlayers.length === 0 && (
                  <p className="text-xs text-slate-500">No players added yet. Use Squad Builder above to add or import players.</p>
                )}
                {filteredPlayers.map((player) => (
                  <div key={player.id} className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs text-slate-300">
                    <div className="min-w-0">
                      <p className="font-semibold text-white">{player.player_name}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {teamLookup.get(player.team_id)?.team_name || "Team"} • {player.role || "All-rounder"}
                        {player.batting_style ? ` • ${player.batting_style}` : ""}
                        {player.bowling_style ? ` • ${player.bowling_style}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeletePlayer(player)}
                      disabled={deletingKey === `player:${player.id}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-300/20 bg-rose-400/10 px-2.5 py-1.5 text-xs text-rose-200 hover:bg-rose-400/20 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </GlassCard>

            <GlassCard>
              <h3 className="text-lg font-semibold text-white">
                Venues {activeTournament ? `(${activeTournament.name})` : ""}
              </h3>
              <div className="mt-4 space-y-2">
                {venues.length === 0 && <p className="text-xs text-slate-500">No venues in this tournament yet.</p>}
                {venues.map((venue) => (
                  <div key={venue.id} className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-300">
                    <span>{venue.venue_name} {venue.city ? `• ${venue.city}` : ""} {venue.country ? `, ${venue.country}` : ""}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteVenue(venue)}
                      disabled={deletingKey === `venue:${venue.id}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-300/20 bg-rose-400/10 px-2.5 py-1.5 text-xs text-rose-200 hover:bg-rose-400/20 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </GlassCard>
          </div>
        </div>
      )}
      {!loading && !error && teams.length === 0 && players.length === 0 && venues.length === 0 && tournaments.length === 0 && (
        <EmptyState
          title="No admin data"
          description="Create your first tournament above to start adding teams, players, and venues."
          actionLabel="Open dashboard"
          onAction={() => window.location.assign("/dashboard")}
        />
      )}
    </AppShell>
  );
}
