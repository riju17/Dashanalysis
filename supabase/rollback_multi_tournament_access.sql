-- Roll back the multi-tournament / auth schema changes and restore the
-- original single-league MPT20 structure.
--
-- Run this in the Supabase SQL editor or as a one-off migration against the
-- database you want to revert. It preserves existing cricket data.

begin;

create extension if not exists pgcrypto;

-- Restore the tournaments table to the original column layout.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'tournaments'
      and column_name = 'name'
  )
  and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'tournaments'
      and column_name = 'tournament_name'
  ) then
    alter table public.tournaments rename column name to tournament_name;
  end if;
end
$$;

alter table if exists public.tournaments
  alter column tournament_name drop not null,
  alter column season drop not null;

alter table if exists public.tournaments
  drop column if exists slug,
  drop column if exists description,
  drop column if exists logo_url,
  drop column if exists is_active,
  drop column if exists created_by;

drop index if exists public.tournaments_slug_key;
drop index if exists public.tournaments_is_active_idx;

-- Remove the tournament-scoped indexes before dropping the columns they depend on.
drop index if exists public.teams_tournament_id_idx;
drop index if exists public.players_tournament_id_idx;
drop index if exists public.venues_tournament_id_idx;
drop index if exists public.matches_tournament_id_idx;
drop index if exists public.player_match_stats_tournament_id_idx;
drop index if exists public.reports_tournament_id_idx;
drop index if exists public.match_imports_tournament_id_idx;
drop index if exists public.players_tournament_team_idx;
drop index if exists public.matches_tournament_date_idx;
drop index if exists public.player_match_stats_tournament_match_idx;
drop index if exists public.teams_tournament_name_uidx;
drop index if exists public.venues_tournament_name_uidx;
drop index if exists public.players_tournament_team_name_uidx;
drop index if exists public.matches_tournament_match_number_uidx;

alter table if exists public.teams
  drop column if exists tournament_id;
alter table if exists public.players
  drop column if exists tournament_id;
alter table if exists public.venues
  drop column if exists tournament_id;
alter table if exists public.matches
  drop column if exists tournament_id;
alter table if exists public.player_match_stats
  drop column if exists tournament_id;
alter table if exists public.reports
  drop column if exists tournament_id;
alter table if exists public.match_imports
  drop column if exists tournament_id;

-- Restore the original global unique constraints for the single-league app.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'teams'
      and column_name = 'team_name'
  )
  and not exists (
    select 1
    from pg_constraint
    where conname = 'teams_team_name_key'
      and conrelid = 'public.teams'::regclass
  ) then
    alter table public.teams
      add constraint teams_team_name_key unique (team_name);
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'venues'
      and column_name = 'venue_name'
  )
  and not exists (
    select 1
    from pg_constraint
    where conname = 'venues_venue_name_key'
      and conrelid = 'public.venues'::regclass
  ) then
    alter table public.venues
      add constraint venues_venue_name_key unique (venue_name);
  end if;
end
$$;

-- Remove the multi-tournament RLS policies and then disable RLS again.
drop policy if exists tournaments_select_policy on public.tournaments;
drop policy if exists tournaments_insert_policy on public.tournaments;
drop policy if exists tournaments_update_policy on public.tournaments;
drop policy if exists tournaments_delete_policy on public.tournaments;
drop policy if exists teams_select_policy on public.teams;
drop policy if exists teams_write_policy on public.teams;
drop policy if exists players_select_policy on public.players;
drop policy if exists players_write_policy on public.players;
drop policy if exists venues_select_policy on public.venues;
drop policy if exists venues_write_policy on public.venues;
drop policy if exists matches_select_policy on public.matches;
drop policy if exists matches_write_policy on public.matches;
drop policy if exists player_match_stats_select_policy on public.player_match_stats;
drop policy if exists player_match_stats_write_policy on public.player_match_stats;
drop policy if exists reports_select_policy on public.reports;
drop policy if exists reports_write_policy on public.reports;
drop policy if exists match_imports_select_policy on public.match_imports;
drop policy if exists match_imports_write_policy on public.match_imports;
drop policy if exists user_tournament_access_select_policy on public.user_tournament_access;
drop policy if exists user_tournament_access_write_policy on public.user_tournament_access;
drop policy if exists access_keys_select_policy on public.access_keys;
drop policy if exists access_keys_write_policy on public.access_keys;
drop policy if exists access_key_redemptions_select_policy on public.access_key_redemptions;
drop policy if exists access_key_redemptions_insert_policy on public.access_key_redemptions;
drop policy if exists audit_logs_select_policy on public.audit_logs;
drop policy if exists audit_logs_insert_policy on public.audit_logs;

alter table if exists public.tournaments disable row level security;
alter table if exists public.teams disable row level security;
alter table if exists public.players disable row level security;
alter table if exists public.venues disable row level security;
alter table if exists public.matches disable row level security;
alter table if exists public.player_match_stats disable row level security;
alter table if exists public.reports disable row level security;
alter table if exists public.match_imports disable row level security;
alter table if exists public.user_tournament_access disable row level security;
alter table if exists public.access_keys disable row level security;
alter table if exists public.access_key_redemptions disable row level security;
alter table if exists public.audit_logs disable row level security;

-- Remove the helper function and the auth/access tables.
drop function if exists public.has_active_tournament_access(uuid, text[]);

drop table if exists public.access_key_redemptions;
drop table if exists public.access_keys;
drop table if exists public.user_tournament_access;
drop table if exists public.audit_logs;

-- Reset view storage options that were changed for the multi-tournament rollout.
alter view if exists public.team_summary_view reset (security_invoker);
alter view if exists public.venue_summary_view reset (security_invoker);
alter view if exists public.player_summary_view reset (security_invoker);
alter view if exists public.toss_summary_view reset (security_invoker);
alter view if exists public.head_to_head_view reset (security_invoker);

commit;
