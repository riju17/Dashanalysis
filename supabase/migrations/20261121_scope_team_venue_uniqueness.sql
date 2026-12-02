alter table if exists teams drop constraint if exists teams_team_name_key;
alter table if exists venues drop constraint if exists venues_venue_name_key;

create index if not exists idx_teams_tournament_id on teams(tournament_id);
create index if not exists idx_venues_tournament_id on venues(tournament_id);
create index if not exists idx_players_tournament_id on players(tournament_id);
create unique index if not exists teams_tournament_name_key on teams(tournament_id, lower(team_name));
create unique index if not exists venues_tournament_name_key on venues(tournament_id, lower(venue_name));
