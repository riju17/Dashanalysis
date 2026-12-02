from __future__ import annotations

from typing import Any, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.api.deps import (
    AuthUser,
    VALID_ROLES,
    extract_app_metadata,
    extract_display_name,
    extract_login_id,
    extract_role,
    login_id_to_email,
    require_admin,
    require_admin_user,
)
from app.core.supabase_client import get_supabase_client
from app.data.store import store
from app.services.audit_service import list_user_audit_logs, record_audit_log


router = APIRouter()


class AccessGrant(BaseModel):
    user_id: UUID
    tournament_id: UUID
    role: str


class CreateUserPayload(BaseModel):
    login_id: str = Field(..., min_length=3, max_length=120)
    password: str = Field(..., min_length=8, max_length=128)
    display_name: Optional[str] = Field(default=None, max_length=100)
    role: str = Field(default="Viewer")


class UpdateUserPayload(BaseModel):
    role: Optional[str] = None
    display_name: Optional[str] = Field(default=None, max_length=100)
    password: Optional[str] = Field(default=None, min_length=8, max_length=128)


def _validate_role(role: str) -> str:
    if role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail="Role must be Admin, Analyst, or Viewer")
    return role


def _field(obj: Any, name: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _serialize_user(raw_user: Any) -> dict[str, Any]:
    created_at = _field(raw_user, "created_at", None)
    last_sign_in_at = _field(raw_user, "last_sign_in_at", None)
    return {
        "id": str(_field(raw_user, "id", "") or ""),
        "login_id": extract_login_id(raw_user),
        "email": str(_field(raw_user, "email", "") or ""),
        "display_name": extract_display_name(raw_user),
        "role": extract_role(raw_user) or "Unassigned",
        "created_at": str(created_at) if created_at else None,
        "last_sign_in_at": str(last_sign_in_at) if last_sign_in_at else None,
    }


def _extract_user_list(response: Any) -> list[Any]:
    if isinstance(response, list):
        return response
    users = getattr(response, "users", None)
    if isinstance(users, list):
        return users
    if isinstance(response, dict) and isinstance(response.get("users"), list):
        return response["users"]
    data = getattr(response, "data", None)
    if isinstance(data, list):
        return data
    if isinstance(data, dict) and isinstance(data.get("users"), list):
        return data["users"]
    return []


def _extract_single_user(response: Any) -> Any:
    raw = getattr(response, "user", None) or getattr(response, "data", None) or response
    if isinstance(raw, dict) and "user" in raw:
        return raw["user"]
    return raw


@router.get("/users")
def list_users(_: AuthUser = Depends(require_admin_user)):
    client = get_supabase_client()
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured on the backend.",
        )
    try:
        response = client.auth.admin.list_users(page=1, per_page=200)
        users = [_serialize_user(item) for item in _extract_user_list(response)]
        users.sort(key=lambda item: (item["role"] != "Admin", item["login_id"]))
        return users
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to load users from Supabase Auth: {exc}",
        ) from exc


@router.post("/users", status_code=status.HTTP_201_CREATED)
def create_user(payload: CreateUserPayload, acting_admin: AuthUser = Depends(require_admin_user)):
    client = get_supabase_client()
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured on the backend.",
        )
    role = _validate_role(payload.role)
    email, login_id = login_id_to_email(payload.login_id)
    display_name = (payload.display_name or "").strip() or login_id

    try:
        response = client.auth.admin.create_user(
            {
                "email": email,
                "password": payload.password,
                "email_confirm": True,
                "app_metadata": {
                    "role": role,
                    "login_id": login_id,
                    "display_name": display_name,
                },
                "user_metadata": {
                    "display_name": display_name,
                },
            }
        )
        created = _extract_single_user(response)
        serialized = _serialize_user(created)
        record_audit_log(
            user_id=acting_admin.id,
            action="user_created",
            metadata={
                "target_user_id": serialized["id"],
                "target_login_id": serialized["login_id"],
                "role": serialized["role"],
                "by_login_id": acting_admin.login_id,
            },
        )
        return serialized
    except HTTPException:
        raise
    except Exception as exc:
        message = str(exc)
        if "already" in message.lower() or "exists" in message.lower() or "registered" in message.lower():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Login ID '{login_id}' is already in use.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not create user: {message}",
        ) from exc


@router.patch("/users/{user_id}")
def update_user(
    user_id: UUID,
    payload: UpdateUserPayload,
    acting_admin: AuthUser = Depends(require_admin_user),
):
    client = get_supabase_client()
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured on the backend.",
        )

    target_id = str(user_id)
    if payload.role is not None:
        _validate_role(payload.role)
        if target_id == acting_admin.id and payload.role != "Admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot remove Admin role from your own account.",
            )

    try:
        existing_response = client.auth.admin.get_user_by_id(target_id)
        existing_user = _extract_single_user(existing_response)
        if not existing_user:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found") from exc

    app_metadata = dict(extract_app_metadata(existing_user))
    user_metadata = dict(_field(existing_user, "user_metadata", None) or {})
    attributes: dict[str, Any] = {}

    if payload.role is not None:
        app_metadata["role"] = payload.role
    if payload.display_name is not None:
        cleaned_name = payload.display_name.strip() or extract_login_id(existing_user)
        app_metadata["display_name"] = cleaned_name
        user_metadata["display_name"] = cleaned_name
    if payload.role is not None or payload.display_name is not None:
        attributes["app_metadata"] = app_metadata
        attributes["user_metadata"] = user_metadata
    if payload.password is not None:
        attributes["password"] = payload.password

    if not attributes:
        return _serialize_user(existing_user)

    try:
        updated_response = client.auth.admin.update_user_by_id(target_id, attributes)
        serialized = _serialize_user(_extract_single_user(updated_response))
        record_audit_log(
            user_id=acting_admin.id,
            action="password_reset" if payload.password is not None and payload.role is None else "user_updated",
            metadata={
                "target_user_id": target_id,
                "target_login_id": serialized["login_id"],
                "role": serialized["role"],
                "password_reset": payload.password is not None,
                "by_login_id": acting_admin.login_id,
            },
        )
        return serialized
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not update user: {exc}",
        ) from exc


@router.get("/users/{user_id}/logs")
def get_user_logs(user_id: UUID, limit: int = 50, _: AuthUser = Depends(require_admin_user)):
    target_id = str(user_id)
    client = get_supabase_client()
    user_summary: dict[str, Any] = {"id": target_id}
    if client is not None:
        try:
            user_response = client.auth.admin.get_user_by_id(target_id)
            raw_user = _extract_single_user(user_response)
            if raw_user:
                user_summary = _serialize_user(raw_user)
        except Exception:
            pass
    logs = list_user_audit_logs(target_id, limit=max(1, min(limit, 200)))
    return {
        "user": user_summary,
        "logs": logs,
    }


@router.delete("/users/{user_id}")
def delete_user(
    user_id: UUID,
    acting_admin: AuthUser = Depends(require_admin_user),
):
    client = get_supabase_client()
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured on the backend.",
        )

    target_id = str(user_id)
    if target_id == acting_admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot delete your own account while signed in.",
        )

    try:
        client.auth.admin.delete_user(target_id)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not delete user: {exc}",
        ) from exc

    for grant in store.list("user_tournament_access"):
        if str(grant.get("user_id")) == target_id and grant.get("id"):
            store.delete("user_tournament_access", str(grant["id"]))

    return {"success": True}


from app.api.routes_tournaments import normalize_tournament


def _validate_access_role(role: str) -> str:
    cleaned = role.strip().lower()
    if cleaned not in {"owner", "admin", "analyst", "viewer"}:
        raise HTTPException(status_code=400, detail="Role must be Admin, Analyst, Viewer, or Owner")
    return cleaned


@router.get("/tournaments")
def list_tournaments(_: str = Depends(require_admin)):
    return [normalize_tournament(row) for row in store.list("tournaments")]


@router.get("/access")
def list_access(_: str = Depends(require_admin)):
    return store.list("user_tournament_access")


@router.post("/access")
def grant_access(payload: AccessGrant, acting_admin: AuthUser = Depends(require_admin_user)):
    if not store.get("tournaments", str(payload.tournament_id)):
        raise HTTPException(status_code=404, detail="Tournament not found")
    # Live Supabase CHECK constraint expects lowercase: owner | admin | analyst | viewer
    db_role = _validate_access_role(payload.role)
    client = get_supabase_client()
    if client is not None:
        try:
            user_response = client.auth.admin.get_user_by_id(str(payload.user_id))
            if not getattr(user_response, "user", None) and not getattr(user_response, "data", None):
                raise HTTPException(status_code=404, detail="User not found")
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=404, detail="User not found") from exc
    existing = next(
        (
            row
            for row in store.list("user_tournament_access")
            if str(row.get("user_id")) == str(payload.user_id)
            and str(row.get("tournament_id")) == str(payload.tournament_id)
        ),
        None,
    )
    data = {
        "user_id": str(payload.user_id),
        "tournament_id": str(payload.tournament_id),
        "role": db_role,
        "is_active": True,
    }
    saved = store.update("user_tournament_access", str(existing["id"]), data) if existing else store.insert("user_tournament_access", data)
    record_audit_log(
        user_id=acting_admin.id,
        action="tournament_access_granted",
        tournament_id=str(payload.tournament_id),
        metadata={
            "target_user_id": str(payload.user_id),
            "role": db_role,
            "by_login_id": acting_admin.login_id,
        },
    )
    return saved


@router.delete("/access/{access_id}")
def revoke_access(access_id: str, acting_admin: AuthUser = Depends(require_admin_user)):
    existing = store.get("user_tournament_access", access_id)
    if not store.delete("user_tournament_access", access_id):
        raise HTTPException(status_code=404, detail="Access grant not found")
    if existing:
        record_audit_log(
            user_id=acting_admin.id,
            action="tournament_access_revoked",
            tournament_id=str(existing.get("tournament_id") or "") or None,
            metadata={
                "target_user_id": str(existing.get("user_id") or ""),
                "by_login_id": acting_admin.login_id,
            },
        )
    return {"success": True}
