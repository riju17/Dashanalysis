create table if not exists user_tournament_access (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tournament_id uuid not null references tournaments(id) on delete cascade,
  role text not null check (role in ('Admin', 'Analyst', 'Viewer')),
  created_at timestamp default now(),
  unique(user_id, tournament_id)
);

create index if not exists idx_user_tournament_access_user on user_tournament_access(user_id);
create index if not exists idx_user_tournament_access_tournament on user_tournament_access(tournament_id);
