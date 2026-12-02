from __future__ import annotations

from functools import lru_cache
from typing import Any, Optional

from app.core.config import settings


@lru_cache(maxsize=1)
def get_supabase_client() -> Optional[Any]:
    if not settings.supabase_url or not settings.supabase_service_key:
        return None
    try:
        from supabase import create_client
    except Exception:
        return None
    return create_client(settings.supabase_url, settings.supabase_service_key)


def create_supabase_anon_client() -> Optional[Any]:
    """Create a fresh, uncached Supabase client using the anon key.

    Use this whenever verifying a user's password via sign_in_with_password so
    the shared singleton service-role client never has its auth session mutated.
    """
    if not settings.supabase_url or not settings.supabase_anon_key:
        return None
    try:
        from supabase import create_client
    except Exception:
        return None
    return create_client(settings.supabase_url, settings.supabase_anon_key)
