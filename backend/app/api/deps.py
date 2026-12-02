from __future__ import annotations

from datetime import datetime, timezone
import re
from typing import Any, Optional

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from app.core.config import settings
from app.core.supabase_client import get_supabase_client
from app.data.store import store


VALID_ROLES = ("Admin", "Analyst", "Viewer")
ALLOWED_ROLES = ("Admin", "Analyst")
LOGIN_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$")
bearer = HTTPBearer(auto_error=False)


class AuthUser(BaseModel):
    id: str
    login_id: str
    email: str
    display_name: str
    role: str


def normalize_login_id(raw: str) -> str:
    candidate = raw.strip().lower()
    if not LOGIN_ID_PATTERN.match(candidate):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Login ID must be 3-32 characters using lowercase letters, numbers, dots, underscores, or hyphens.",
        )
    return candidate


def login_id_to_email(raw: str) -> tuple[str, str]:
    cleaned = raw.strip().lower()
    if "@" in cleaned:
        local_part, _, domain_part = cleaned.partition("@")
        if not local_part or "." not in domain_part:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enter a valid Login ID or email address.")
        login_id = local_part if domain_part == settings.login_id_domain else cleaned
        return cleaned, login_id
    login_id = normalize_login_id(cleaned)
    return f"{login_id}@{settings.login_id_domain}", login_id


def _field(obj: Any, name: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def extract_app_metadata(user: Any) -> dict[str, Any]:
    # Never fall back to user_metadata for roles or login_id because users can
    # self-modify user_metadata via the Supabase browser SDK.
    metadata = _field(user, "app_metadata", None)
    return metadata if isinstance(metadata, dict) else {}


def extract_user_metadata(user: Any) -> dict[str, Any]:
    metadata = _field(user, "user_metadata", None)
    return metadata if isinstance(metadata, dict) else {}


def extract_login_id(user: Any) -> str:
    app_meta = extract_app_metadata(user)
    explicit = app_meta.get("login_id")
    if isinstance(explicit, str) and explicit.strip():
        return explicit.strip().lower()
    email = str(_field(user, "email", "") or "").strip().lower()
    suffix = f"@{settings.login_id_domain}"
    if email.endswith(suffix):
        return email[: -len(suffix)]
    return email


def extract_display_name(user: Any) -> str:
    app_meta = extract_app_metadata(user)
    user_meta = extract_user_metadata(user)
    for source in (app_meta, user_meta):
        name = source.get("display_name") or source.get("full_name")
        if isinstance(name, str) and name.strip():
            return name.strip()
    return extract_login_id(user)


def extract_role(user: Any) -> Optional[str]:
    role = extract_app_metadata(user).get("role")
    return str(role) if isinstance(role, str) and role in VALID_ROLES else None


def build_auth_user(user: Any) -> AuthUser:
    role = extract_role(user)
    if role is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has no assigned role. Contact an administrator.",
        )
    return AuthUser(
        id=str(_field(user, "id", "") or ""),
        login_id=extract_login_id(user),
        email=str(_field(user, "email", "") or ""),
        display_name=extract_display_name(user),
        role=role,
    )


def normalize_access_role(raw_role: Any) -> Optional[str]:
    cleaned = str(raw_role or "").strip().lower()
    mapping = {
        "owner": "Admin",
        "admin": "Admin",
        "analyst": "Analyst",
        "viewer": "Viewer",
    }
    return mapping.get(cleaned)


def _grant_is_currently_active(row: dict[str, Any]) -> bool:
    if row.get("is_active") is False:
        return False
    expires_at = row.get("access_expires_at")
    if isinstance(expires_at, str) and expires_at.strip():
        try:
            parsed = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            if parsed <= datetime.now(timezone.utc):
                return False
        except ValueError:
            pass
    return True


def enforce_tournament_access(
    user: AuthUser,
    tournament_id: Optional[str],
    required_roles: tuple[str, ...] = VALID_ROLES,
) -> None:
    if not tournament_id or user.role == "Admin":
        return
    grants = [
        row
        for row in store.list("user_tournament_access")
        if str(row.get("user_id")) == str(user.id) and _grant_is_currently_active(row)
    ]
    if not grants:
        if user.role not in required_roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return
    matching = next((row for row in grants if str(row.get("tournament_id")) == str(tournament_id)), None)
    grant_role = normalize_access_role(matching.get("role")) if matching else None
    if not matching or grant_role not in required_roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this tournament.",
        )


def require_authenticated(
    request: Request,
    x_user_role: Optional[str] = Header(default=None),
    authorization: Optional[HTTPAuthorizationCredentials] = Depends(bearer),
) -> AuthUser:
    # Development-only escape hatch; disabled by default and never active in production.
    if settings.app_env.lower() != "production" and settings.allow_dev_role_header and x_user_role in VALID_ROLES:
        return AuthUser(
            id="dev-user",
            login_id=f"dev-{x_user_role.lower()}",
            email="",
            display_name=f"Dev {x_user_role}",
            role=x_user_role,
        )

    token = authorization.credentials if authorization else None
    client = get_supabase_client()
    if not token or client is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="A valid bearer token is required")

    try:
        user_response = client.auth.get_user(token)
        raw_user = getattr(user_response, "user", None) or getattr(user_response, "data", None)
        raw_user = raw_user.get("user") if isinstance(raw_user, dict) and "user" in raw_user else raw_user
        if not raw_user:
            raise ValueError("Empty user payload")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired bearer token") from exc

    auth_user = build_auth_user(raw_user)

    tournament_id = request.query_params.get("tournament_id")
    if tournament_id:
        required_roles = VALID_ROLES if request.method.upper() in {"GET", "HEAD", "OPTIONS"} else ALLOWED_ROLES
        enforce_tournament_access(auth_user, tournament_id, required_roles=required_roles)

    return auth_user


def require_role(user: AuthUser = Depends(require_authenticated)) -> str:
    if user.role not in ALLOWED_ROLES:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Analyst or Admin role required")
    return user.role


def require_admin_user(user: AuthUser = Depends(require_authenticated)) -> AuthUser:
    if user.role != "Admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin role required")
    return user


def require_admin(user: AuthUser = Depends(require_admin_user)) -> str:
    return user.role
