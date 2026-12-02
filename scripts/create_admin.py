"""Create the first Supabase Admin account using a Login ID (or email) and password.

Usage:
  python3 scripts/create_admin.py admin_rahul 'StrongPassword123!' "Rahul Sharma"
  python3 scripts/create_admin.py admin@example.com 'StrongPassword123!'
"""
from __future__ import annotations

import os
from pathlib import Path
import re
import sys

from dotenv import load_dotenv
from supabase import create_client


ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / "backend" / ".env", override=False)

LOGIN_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$")


def resolve_login_identifier(raw: str, domain: str) -> tuple[str, str]:
    cleaned = raw.strip().lower()
    if "@" in cleaned:
        local_part, _, domain_part = cleaned.partition("@")
        if not local_part or "." not in domain_part:
            raise SystemExit("Provide a valid Login ID (e.g. admin_rahul) or email address.")
        login_id = local_part if domain_part == domain else cleaned
        return cleaned, login_id
    if not LOGIN_ID_PATTERN.match(cleaned):
        raise SystemExit(
            "Login ID must be 3-32 characters using lowercase letters, numbers, dots, underscores, or hyphens."
        )
    return f"{cleaned}@{domain}", cleaned


def main() -> None:
    if len(sys.argv) not in (3, 4):
        raise SystemExit("Usage: python3 scripts/create_admin.py LOGIN_ID_OR_EMAIL PASSWORD [DISPLAY_NAME]")

    supabase_url = os.environ.get("SUPABASE_URL")
    service_key = os.environ.get("SUPABASE_SERVICE_KEY")
    if not supabase_url or not service_key:
        raise SystemExit("SUPABASE_URL and SUPABASE_SERVICE_KEY must be set (or present in backend/.env).")

    domain = os.environ.get("LOGIN_ID_DOMAIN", "login.statstrike.local").strip().lower() or "login.statstrike.local"
    email, login_id = resolve_login_identifier(sys.argv[1], domain)
    password = sys.argv[2]
    if len(password) < 8:
        raise SystemExit("Password must be at least 8 characters long.")
    display_name = sys.argv[3].strip() if len(sys.argv) == 4 and sys.argv[3].strip() else login_id

    client = create_client(supabase_url, service_key)
    result = client.auth.admin.create_user(
        {
            "email": email,
            "password": password,
            "email_confirm": True,
            "app_metadata": {
                "role": "Admin",
                "login_id": login_id,
                "display_name": display_name,
            },
            "user_metadata": {
                "display_name": display_name,
            },
        }
    )
    user = getattr(result, "user", None) or getattr(result, "data", None)
    print(f"Created Admin account — Login ID: {login_id} | Auth Email: {email} | User ID: {getattr(user, 'id', user)}")


if __name__ == "__main__":
    main()
