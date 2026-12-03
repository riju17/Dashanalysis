from __future__ import annotations

import re
from datetime import date
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.api.deps import AuthUser, _grant_is_currently_active, require_admin, require_admin_user, require_authenticated
from app.data.store import store


router = APIRouter()


class TournamentCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    season: str = Field(..., min_length=2, max_length=32)
    slug: Optional[str] = Field(default=None, max_length=80)
    description: Optional[str] = Field(default=None, max_length=500)
    logo_url: Optional[str] = Field(default=None, max_length=500)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_active: bool = True


class TournamentUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    season: Optional[str] = Field(default=None, min_length=2, max_length=32)
    description: Optional[str] = Field(default=None, max_length=500)
    logo_url: Optional[str] = Field(default=None, max_length=500)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_active: Optional[bool] = None


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return slug or "tournament"


def normalize_tournament(record: dict[str, Any]) -> dict[str, Any]:
    name = str(record.get("name") or record.get("tournament_name") or record.get("slug") or "Unnamed Tournament")
    season = str(record.get("season") or "")
    slug = str(record.get("slug") or _slugify(f"{name}-{season}" if season and season not in name else name))
    return {
        "id": str(record.get("id") or ""),
        "name": name,
        "tournament_name": name,
        "slug": slug,
        "season": season,
        "description": record.get("description") or f"{name} analytics and match intelligence.",
        "logo_url": record.get("logo_url"),
        "is_active": bool(record.get("is_active", True)),
        "start_date": record.get("start_date"),
        "end_date": record.get("end_date"),
        "created_at": record.get("created_at"),
    }


@router.get("")
def list_tournaments(
    include_inactive: bool = Query(default=False),
    user: AuthUser = Depends(require_authenticated),
):
    rows = [normalize_tournament(row) for row in store.list("tournaments")]

    if user.role != "Admin":
        grants = [
            row
            for row in store.list("user_tournament_access")
            if str(row.get("user_id")) == str(user.id) and _grant_is_currently_active(row)
        ]
        if grants:
            allowed_ids = {str(row.get("tournament_id")) for row in grants}
            rows = [row for row in rows if row["id"] in allowed_ids]
        rows = [row for row in rows if row["is_active"]]
    elif not include_inactive:
        rows = [row for row in rows if row["is_active"]]

    rows.sort(key=lambda item: (not item["is_active"], item["name"].lower()))
    return rows


@router.post("", status_code=status.HTTP_201_CREATED)
def create_tournament(
    payload: TournamentCreate,
    acting_admin: AuthUser = Depends(require_admin_user),
):
    cleaned_name = payload.name.strip()
    cleaned_season = payload.season.strip()
    base_slug = payload.slug.strip() if payload.slug else f"{cleaned_name} {cleaned_season}"
    slug = _slugify(base_slug)

    existing = [normalize_tournament(row) for row in store.list("tournaments")]
    if any(row["slug"].lower() == slug for row in existing):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A tournament with slug '{slug}' already exists.",
        )

    record: dict[str, Any] = {
        "name": cleaned_name,
        "season": cleaned_season,
        "slug": slug,
        "description": (payload.description or "").strip() or f"{cleaned_name} ({cleaned_season}) analytics workspace.",
        "logo_url": (payload.logo_url or "").strip() or None,
        "start_date": payload.start_date.isoformat() if payload.start_date else None,
        "end_date": payload.end_date.isoformat() if payload.end_date else None,
        "is_active": payload.is_active,
    }
    if acting_admin.id and acting_admin.id != "dev-user":
        record["created_by"] = acting_admin.id

    created = store.insert("tournaments", record)
    return normalize_tournament(created)


@router.patch("/{tournament_id}")
def update_tournament(
    tournament_id: str,
    payload: TournamentUpdate,
    _: str = Depends(require_admin),
):
    existing = store.get("tournaments", tournament_id)
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tournament not found")

    updates = payload.model_dump(exclude_none=True)
    if "start_date" in updates and isinstance(updates["start_date"], date):
        updates["start_date"] = updates["start_date"].isoformat()
    if "end_date" in updates and isinstance(updates["end_date"], date):
        updates["end_date"] = updates["end_date"].isoformat()
    if not updates:
        return normalize_tournament(existing)

    updated = store.update("tournaments", tournament_id, updates)
    return normalize_tournament(updated or {**existing, **updates})


@router.delete("/{tournament_id}")
def delete_tournament(
    tournament_id: str,
    _: str = Depends(require_admin),
):
    if not store.get("tournaments", tournament_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tournament not found")

    # Delete children explicitly for databases that do not have cascading FKs.
    for match in store.list("matches", tournament_id=tournament_id):
        store.delete_match_cascade(str(match["id"]))
    for table in ("players", "teams", "venues"):
        for row in store.list(table, tournament_id=tournament_id):
            store.delete(table, str(row["id"]))
    for grant in store.filter("user_tournament_access", tournament_id=tournament_id):
        store.delete("user_tournament_access", str(grant["id"]))
    store.delete("tournaments", tournament_id)
    return {"success": True}
