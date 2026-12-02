from __future__ import annotations

from typing import Optional

from fastapi import HTTPException, status

from app.data.store import store


def _raise(message: str):
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=message)


def _same_tournament(left: object, right: object) -> bool:
    if not left or not right:
        return True
    return str(left) == str(right)


def validate_team_payload(payload: dict, team_id: Optional[str] = None):
    team_name = (payload.get("team_name") or "").strip()
    if not team_name:
        _raise("team_name is required")
    tournament_id = str(payload.get("tournament_id")) if payload.get("tournament_id") else None
    teams = store.list("teams", tournament_id=tournament_id) if tournament_id else store.list("teams")
    for team in teams:
        if team["team_name"].lower() == team_name.lower() and str(team["id"]) != str(team_id):
            _raise("Duplicate team name in this tournament")


def validate_venue_payload(payload: dict, venue_id: Optional[str] = None):
    venue_name = (payload.get("venue_name") or "").strip()
    if not venue_name:
        _raise("venue_name is required")
    tournament_id = str(payload.get("tournament_id")) if payload.get("tournament_id") else None
    for venue in store.list("venues"):
        if venue["venue_name"].lower() == venue_name.lower() and str(venue["id"]) != str(venue_id):
            if _same_tournament(venue.get("tournament_id"), tournament_id):
                _raise("Duplicate venue name in this tournament")
            _raise(
                f"Venue name '{venue_name}' is already used in another tournament. "
                "Add a league suffix (for example, 'Stadium Name (APL)') to keep tournaments separate."
            )


def validate_player_payload(payload: dict):
    if not (payload.get("player_name") or "").strip():
        _raise("player_name is required")
    if not payload.get("team_id"):
        _raise("team_id is required")
    team = store.get("teams", str(payload["team_id"]))
    if not team:
        _raise("team_id does not exist")
    tournament_id = payload.get("tournament_id")
    if tournament_id and team.get("tournament_id") and str(team["tournament_id"]) != str(tournament_id):
        _raise("Selected team belongs to a different tournament")


def validate_match_payload(payload: dict):
    if not payload.get("team_a_id") or not payload.get("team_b_id"):
        _raise("Both team_a_id and team_b_id are required")
    if str(payload["team_a_id"]) == str(payload["team_b_id"]):
        _raise("team_a_id and team_b_id must be different")
    team_a = store.get("teams", str(payload["team_a_id"]))
    team_b = store.get("teams", str(payload["team_b_id"]))
    if not team_a or not team_b:
        _raise("Team ids must exist")
    venue = store.get("venues", str(payload["venue_id"]))
    if not venue:
        _raise("venue_id must exist")
    if (
        team_a.get("tournament_id")
        and team_b.get("tournament_id")
        and str(team_a["tournament_id"]) != str(team_b["tournament_id"])
    ):
        _raise("Teams in a match must belong to the same tournament")
    tournament_id = payload.get("tournament_id")
    if tournament_id:
        for label, record in (("team_a_id", team_a), ("team_b_id", team_b), ("venue_id", venue)):
            if record.get("tournament_id") and str(record["tournament_id"]) != str(tournament_id):
                _raise(f"{label} belongs to a different tournament")
