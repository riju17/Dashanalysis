from __future__ import annotations

import logging
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query, status

from app.models.schemas import PlayerAnalyticsResponse
from app.services.insights_service import insights_service
from app.services.analytics_service import analytics_service


router = APIRouter()
logger = logging.getLogger(__name__)


def _context(tournament_id: str | None):
    if not tournament_id:
        return None
    tables = ["teams", "venues", "players", "matches", "player_match_stats", "match_imports"]
    snapshot = analytics_service.store.snapshot(tables)
    return {
        table: [row for row in rows if str(row.get("tournament_id")) == str(tournament_id)]
        for table, rows in snapshot.items()
    }


@router.get("/dashboard")
def dashboard(tournament_id: str | None = Query(default=None)):
    try:
        return analytics_service.dashboard_summary(context=_context(tournament_id))
    except Exception:
        request_id = uuid4().hex
        logger.exception("Failed to build /analytics/dashboard [request_id=%s]", request_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Dashboard data could not be loaded. Request ID: {request_id}",
        )


@router.get("/standings")
def standings(tournament_id: str | None = Query(default=None)):
    return analytics_service.standings(context=_context(tournament_id))


@router.get("/team/{team_id}")
def team_dashboard(team_id: str, tournament_id: str | None = Query(default=None)):
    return analytics_service.team_summary(team_id, context=_context(tournament_id))


@router.get("/player/{player_id}", response_model=PlayerAnalyticsResponse)
def player_dashboard(player_id: str, tournament_id: str | None = Query(default=None)):
    return analytics_service.player_summary(player_id, context=_context(tournament_id))


@router.get("/venue/{venue_id}")
def venue_dashboard(venue_id: str, tournament_id: str | None = Query(default=None)):
    return analytics_service.venue_summary(venue_id, context=_context(tournament_id))


@router.get("/toss")
def toss_dashboard(tournament_id: str | None = Query(default=None)):
    return analytics_service.toss_summary(context=_context(tournament_id))


@router.get("/head-to-head/{team_a_id}/{team_b_id}")
def head_to_head(team_a_id: str, team_b_id: str, tournament_id: str | None = Query(default=None)):
    return analytics_service.head_to_head(team_a_id, team_b_id, context=_context(tournament_id))


@router.get("/opponent-strategy/{our_team_id}/{opponent_team_id}/{venue_id}")
def opponent_strategy(
    our_team_id: str,
    opponent_team_id: str,
    venue_id: str,
    tournament_id: str | None = Query(default=None),
):
    return insights_service.generate_opponent_strategy(our_team_id, opponent_team_id, venue_id)
