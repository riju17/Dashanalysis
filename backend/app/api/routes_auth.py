from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from app.api.deps import AuthUser, require_authenticated
from app.core.supabase_client import create_supabase_anon_client, get_supabase_client
from app.data.store import store
from app.services.audit_service import record_audit_log


router = APIRouter()


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8, max_length=128)


@router.get("/me")
def get_me(user: AuthUser = Depends(require_authenticated)):
    grants = [
        row
        for row in store.list("user_tournament_access")
        if str(row.get("user_id")) == str(user.id)
    ]
    return {
        "id": user.id,
        "login_id": user.login_id,
        "email": user.email,
        "display_name": user.display_name,
        "role": user.role,
        "tournament_access": grants,
    }


@router.post("/log-login")
def log_login(request: Request, user: AuthUser = Depends(require_authenticated)):
    forwarded = request.headers.get("x-forwarded-for")
    client_ip = forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "")
    user_agent = (request.headers.get("user-agent") or "")[:240]
    entry = record_audit_log(
        user_id=user.id,
        action="login",
        metadata={
            "login_id": user.login_id,
            "role": user.role,
            "ip": client_ip,
            "user_agent": user_agent,
        },
    )
    return {"success": True, "log_id": entry.get("id") if entry else None}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    user: AuthUser = Depends(require_authenticated),
):
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your current password.",
        )

    admin_client = get_supabase_client()
    anon_client = create_supabase_anon_client()
    if admin_client is None or anon_client is None or not user.email:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Password management is unavailable because Supabase Auth is not fully configured.",
        )

    try:
        verify_response = anon_client.auth.sign_in_with_password(
            {"email": user.email, "password": payload.current_password}
        )
        verified_user = getattr(verify_response, "user", None)
        if not verified_user:
            raise ValueError("Invalid credentials")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        ) from exc

    try:
        admin_client.auth.admin.update_user_by_id(user.id, {"password": payload.new_password})
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not update password. Please try again.",
        ) from exc

    record_audit_log(
        user_id=user.id,
        action="password_changed",
        metadata={"login_id": user.login_id},
    )
    return {"success": True, "message": "Password updated successfully."}
