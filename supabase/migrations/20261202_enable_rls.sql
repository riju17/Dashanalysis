-- Enable Row Level Security (RLS) on all 12 live application tables so the public
-- Supabase anon key cannot directly query or mutate tables via PostgREST.
-- All application reads/writes go through the FastAPI backend using the
-- Supabase service_role key (which bypasses RLS) after verifying the user's
-- JWT, role, and tournament access.

alter table if exists public.tournaments enable row level security;
alter table if exists public.user_tournament_access enable row level security;
alter table if exists public.access_keys enable row level security;
alter table if exists public.access_key_redemptions enable row level security;
alter table if exists public.audit_logs enable row level security;
alter table if exists public.teams enable row level security;
alter table if exists public.venues enable row level security;
alter table if exists public.players enable row level security;
alter table if exists public.matches enable row level security;
alter table if exists public.player_match_stats enable row level security;
alter table if exists public.reports enable row level security;
alter table if exists public.match_imports enable row level security;
