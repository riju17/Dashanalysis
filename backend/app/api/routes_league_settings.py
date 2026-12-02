from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import require_admin
from app.data.store import store
from app.models.schemas import LeagueSettingResponse, LeagueSettingUpdate


router = APIRouter()

DEFAULT_LEAGUE_SETTINGS = [
    {
        "league_id": "mpt20-2026",
        "league_name": "MPT20 2026",
        "short_label": "MPT20",
        "season": "2026",
        "description": "Madhya Pradesh T20 season dashboard and analytics.",
        "dashboard_href": "/dashboard?league=mpt20-2026",
        "primary_color": "#38BDF8",
        "secondary_color": "#2563EB",
        "accent_color": "#A5B4FC",
        "is_active": True,
    },
    {
        "league_id": "apl-2026",
        "league_name": "APL 2026",
        "short_label": "APL",
        "season": "2026",
        "description": "Assam Premier League preview space for upcoming details.",
        "dashboard_href": "/dashboard?league=apl-2026",
        "primary_color": "#34D399",
        "secondary_color": "#F97316",
        "accent_color": "#86EFAC",
        "is_active": True,
    },
]


def _normalize_setting(record: dict[str, object]) -> dict[str, object]:
    return {
        "id": record.get("id"),
        "league_id": str(record.get("league_id") or ""),
        "league_name": str(record.get("league_name") or record.get("name") or ""),
        "short_label": str(record.get("short_label") or ""),
        "season": str(record.get("season") or ""),
        "description": str(record.get("description") or ""),
        "dashboard_href": str(record.get("dashboard_href") or ""),
        "primary_color": str(record.get("primary_color") or ""),
        "secondary_color": str(record.get("secondary_color") or ""),
        "accent_color": str(record.get("accent_color") or ""),
        "is_active": bool(record.get("is_active", True)),
        "created_at": record.get("created_at"),
    }


def _ensure_default_settings() -> list[dict[str, object]]:
    rows = store.list("league_settings")
    existing_ids = {str(row.get("league_id") or row.get("id")) for row in rows}
    for defaults in DEFAULT_LEAGUE_SETTINGS:
        if defaults["league_id"] not in existing_ids:
            store.insert("league_settings", defaults)
    return store.list("league_settings")


@router.get("", response_model=list[LeagueSettingResponse])
def list_league_settings():
    return [_normalize_setting(row) for row in _ensure_default_settings()]


@router.put("/{league_setting_id}", response_model=LeagueSettingResponse)
def update_league_setting(
    league_setting_id: str,
    payload: LeagueSettingUpdate,
    x_user_role: str = Depends(require_admin),
):
    existing = store.get("league_settings", league_setting_id)
    if not existing:
        raise HTTPException(status_code=404, detail="League setting not found")
    updated = store.update("league_settings", league_setting_id, payload.model_dump(exclude_none=True))
    return _normalize_setting(updated)
