from __future__ import annotations

import logging
from typing import Any, Optional

from app.data.store import store


logger = logging.getLogger(__name__)


def record_audit_log(
    user_id: Optional[str],
    action: str,
    tournament_id: Optional[str] = None,
    metadata: Optional[dict[str, Any]] = None,
) -> Optional[dict[str, Any]]:
    payload: dict[str, Any] = {
        "action": action,
        "metadata": metadata or {},
    }
    if user_id and user_id != "dev-user":
        payload["user_id"] = str(user_id)
    if tournament_id:
        payload["tournament_id"] = str(tournament_id)
    try:
        return store.insert("audit_logs", payload)
    except Exception:
        logger.warning("Failed to record audit log '%s' for user '%s'.", action, user_id, exc_info=True)
        return None


def list_user_audit_logs(user_id: str, limit: int = 50) -> list[dict[str, Any]]:
    target = str(user_id)
    rows = store.list("audit_logs")
    matched = [
        row
        for row in rows
        if str(row.get("user_id") or "") == target
        or str((row.get("metadata") or {}).get("target_user_id") or "") == target
    ]
    matched.sort(key=lambda item: str(item.get("created_at") or ""), reverse=True)
    return matched[:limit]
