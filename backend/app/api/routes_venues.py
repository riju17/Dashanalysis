from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.deps import require_role
from app.data.store import store
from app.models.schemas import VenueCreate, VenueResponse
from app.services.analytics_service import analytics_service
from app.services.validation_service import validate_venue_payload


router = APIRouter()


@router.get("", response_model=list[VenueResponse])
def list_venues(limit: int = Query(default=500, ge=1, le=2000), offset: int = Query(default=0, ge=0), tournament_id: str | None = None):
    return store.list("venues", limit=limit, offset=offset, tournament_id=tournament_id)


@router.post("", response_model=VenueResponse, status_code=status.HTTP_201_CREATED)
def create_venue(payload: VenueCreate, x_user_role: str = Depends(require_role)):
    validate_venue_payload(payload.model_dump())
    return store.insert("venues", payload.model_dump())


@router.get("/{venue_id}")
def get_venue(venue_id: str):
    venue = store.get("venues", venue_id)
    if not venue:
        raise HTTPException(status_code=404, detail="Venue not found")
    return venue


@router.delete("/{venue_id}")
def delete_venue(venue_id: str, x_user_role: str = Depends(require_role)):
    if not store.get("venues", venue_id):
        raise HTTPException(status_code=404, detail="Venue not found")

    for match in store.filter("matches", venue_id=venue_id):
        store.delete_match_cascade(str(match["id"]))
    store.delete("venues", venue_id)
    return {"success": True}


@router.get("/{venue_id}/analytics")
def venue_analytics(venue_id: str):
    return analytics_service.venue_summary(venue_id)
