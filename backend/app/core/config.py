from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv
from pydantic import BaseModel, Field


load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=False)


class Settings(BaseModel):
    app_name: str = Field(default="StatStrike Match Intelligence Engine")
    app_env: str = Field(default="development")
    supabase_url: Optional[str] = None
    supabase_service_key: Optional[str] = None
    supabase_anon_key: Optional[str] = None
    allowed_origins: List[str] = Field(default_factory=lambda: ["http://localhost:3000"])
    allowed_origin_regex: Optional[str] = Field(default=None)
    allow_dev_role_header: bool = False
    login_id_domain: str = Field(default="login.statstrike.local")
    max_upload_bytes: int = 15 * 1024 * 1024
    max_upload_files: int = 8
    max_pdf_pages: int = 30
    allowed_import_hosts: List[str] = Field(default_factory=list)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    import os

    allowed_origins_raw = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000")
    allowed_origin_regex_raw = os.getenv("ALLOWED_ORIGIN_REGEX", "").strip()
    return Settings(
        app_name=os.getenv("APP_NAME", "StatStrike Match Intelligence Engine"),
        app_env=os.getenv("APP_ENV", "development"),
        supabase_url=os.getenv("SUPABASE_URL"),
        supabase_service_key=os.getenv("SUPABASE_SERVICE_KEY"),
        supabase_anon_key=os.getenv("SUPABASE_ANON_KEY"),
        allowed_origins=[origin.strip() for origin in allowed_origins_raw.split(",") if origin.strip()],
        allowed_origin_regex=allowed_origin_regex_raw or None,
        allow_dev_role_header=os.getenv("ALLOW_DEV_ROLE_HEADER", "false").lower() == "true",
        login_id_domain=os.getenv("LOGIN_ID_DOMAIN", "login.statstrike.local").strip().lower() or "login.statstrike.local",
        max_upload_bytes=int(os.getenv("MAX_UPLOAD_BYTES", str(15 * 1024 * 1024))),
        max_upload_files=int(os.getenv("MAX_UPLOAD_FILES", "8")),
        max_pdf_pages=int(os.getenv("MAX_PDF_PAGES", "30")),
        allowed_import_hosts=[host.strip().lower() for host in os.getenv("ALLOWED_IMPORT_HOSTS", "").split(",") if host.strip()],
    )


settings = get_settings()
