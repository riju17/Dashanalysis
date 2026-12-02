from __future__ import annotations

import sys
from types import SimpleNamespace
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4


ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from fastapi.testclient import TestClient

from backend.main import app
from app.api.deps import login_id_to_email, normalize_login_id
from app.core.config import settings
from app.data.store import store


class FakeAdminAuth:
    def __init__(self, users: dict[str, SimpleNamespace]):
        self.users = users

    def list_users(self, **_kwargs):
        return SimpleNamespace(users=list(self.users.values()))

    def get_user_by_id(self, user_id: str):
        user = self.users.get(user_id)
        if not user:
            raise RuntimeError("not found")
        return SimpleNamespace(user=user)

    def create_user(self, attrs: dict):
        email = attrs["email"]
        if any(existing.email == email for existing in self.users.values()):
            raise RuntimeError("User already registered")
        user_id = str(uuid4())
        user = SimpleNamespace(
            id=user_id,
            email=email,
            app_metadata=dict(attrs.get("app_metadata") or {}),
            user_metadata=dict(attrs.get("user_metadata") or {}),
            created_at="2026-12-02T00:00:00Z",
            last_sign_in_at=None,
        )
        self.users[user_id] = user
        return SimpleNamespace(user=user)

    def update_user_by_id(self, user_id: str, attrs: dict):
        user = self.users[user_id]
        if "app_metadata" in attrs:
            user.app_metadata = dict(attrs["app_metadata"])
        if "user_metadata" in attrs:
            user.user_metadata = dict(attrs["user_metadata"])
        return SimpleNamespace(user=user)

    def delete_user(self, user_id: str):
        self.users.pop(user_id, None)
        return {"deleted": True}


class FakeAuthClient:
    def __init__(self, tokens: dict[str, SimpleNamespace], users: dict[str, SimpleNamespace]):
        self._tokens = tokens
        self.admin = FakeAdminAuth(users)

    def get_user(self, token: str):
        user = self._tokens.get(token)
        if not user:
            raise RuntimeError("invalid token")
        return SimpleNamespace(user=user)


class FakeSupabase:
    def __init__(self, tokens: dict[str, SimpleNamespace], users: dict[str, SimpleNamespace]):
        self.auth = FakeAuthClient(tokens, users)


class AuthAndUserManagementTests(unittest.TestCase):
    def setUp(self):
        store.reset()
        self.admin_id = str(uuid4())
        self.analyst_id = str(uuid4())
        self.viewer_id = str(uuid4())
        self.spoofed_id = str(uuid4())

        self.admin_user = SimpleNamespace(
            id=self.admin_id,
            email="admin_boss@login.statstrike.local",
            app_metadata={"role": "Admin", "login_id": "admin_boss", "display_name": "Head Admin"},
            user_metadata={"display_name": "Head Admin"},
            created_at="2026-12-01T00:00:00Z",
            last_sign_in_at="2026-12-02T10:00:00Z",
        )
        self.analyst_user = SimpleNamespace(
            id=self.analyst_id,
            email="coach_rahul@login.statstrike.local",
            app_metadata={"role": "Analyst", "login_id": "coach_rahul", "display_name": "Coach Rahul"},
            user_metadata={},
            created_at="2026-12-01T00:00:00Z",
            last_sign_in_at=None,
        )
        self.viewer_user = SimpleNamespace(
            id=self.viewer_id,
            email="scout_anita@login.statstrike.local",
            app_metadata={"role": "Viewer", "login_id": "scout_anita", "display_name": "Scout Anita"},
            user_metadata={},
            created_at="2026-12-01T00:00:00Z",
            last_sign_in_at=None,
        )
        # Attacker tried setting user_metadata.role = Admin without app_metadata.role
        self.spoofed_user = SimpleNamespace(
            id=self.spoofed_id,
            email="attacker@login.statstrike.local",
            app_metadata={},
            user_metadata={"role": "Admin"},
            created_at="2026-12-01T00:00:00Z",
            last_sign_in_at=None,
        )

        self.users = {
            self.admin_id: self.admin_user,
            self.analyst_id: self.analyst_user,
            self.viewer_id: self.viewer_user,
        }
        self.tokens = {
            "admin-token": self.admin_user,
            "analyst-token": self.analyst_user,
            "viewer-token": self.viewer_user,
            "spoofed-token": self.spoofed_user,
        }
        self.fake_supabase = FakeSupabase(self.tokens, self.users)
        self.client = TestClient(app)

    def test_login_id_normalization(self):
        self.assertEqual(normalize_login_id("  Coach_Rahul.1 "), "coach_rahul.1")
        email, login_id = login_id_to_email("Coach_Rahul")
        self.assertEqual(login_id, "coach_rahul")
        self.assertEqual(email, f"coach_rahul@{settings.login_id_domain}")
        email2, login_id2 = login_id_to_email("Admin@Team.org")
        self.assertEqual(email2, "admin@team.org")
        self.assertEqual(login_id2, "admin@team.org")

    def test_unauthenticated_and_dev_header_are_rejected_by_default(self):
        with patch("app.api.deps.get_supabase_client", return_value=self.fake_supabase), patch.object(
            settings, "allow_dev_role_header", False
        ):
            self.assertEqual(self.client.get("/teams").status_code, 401)
            self.assertEqual(self.client.get("/auth/me").status_code, 401)
            self.assertEqual(
                self.client.get("/admin/users", headers={"X-User-Role": "Admin"}).status_code,
                401,
            )

    def test_user_metadata_role_cannot_escalate_privileges(self):
        with patch("app.api.deps.get_supabase_client", return_value=self.fake_supabase), patch.object(
            settings, "allow_dev_role_header", False
        ):
            response = self.client.get("/auth/me", headers={"Authorization": "Bearer spoofed-token"})
            self.assertEqual(response.status_code, 403)

    def test_role_boundaries_for_viewer_analyst_and_admin(self):
        with patch("app.api.deps.get_supabase_client", return_value=self.fake_supabase), patch(
            "app.api.routes_admin_access.get_supabase_client", return_value=self.fake_supabase
        ), patch.object(store, "_supabase", return_value=None), patch.object(
            settings, "allow_dev_role_header", False
        ):
            # Viewer can read /auth/me and /teams, cannot write or access /admin
            me_res = self.client.get("/auth/me", headers={"Authorization": "Bearer viewer-token"})
            self.assertEqual(me_res.status_code, 200)
            self.assertEqual(me_res.json()["login_id"], "scout_anita")
            self.assertEqual(me_res.json()["role"], "Viewer")

            self.assertEqual(
                self.client.get("/teams", headers={"Authorization": "Bearer viewer-token"}).status_code,
                200,
            )
            self.assertEqual(
                self.client.post(
                    "/teams",
                    json={"team_name": "Test XI", "short_name": "TXI"},
                    headers={"Authorization": "Bearer viewer-token"},
                ).status_code,
                403,
            )
            self.assertEqual(
                self.client.get("/admin/users", headers={"Authorization": "Bearer viewer-token"}).status_code,
                403,
            )

            # Analyst cannot access /admin/users
            self.assertEqual(
                self.client.get("/admin/users", headers={"Authorization": "Bearer analyst-token"}).status_code,
                403,
            )

            # Admin can create, update, and delete Login ID users
            create_res = self.client.post(
                "/admin/users",
                json={
                    "login_id": "new_analyst",
                    "password": "StrongPassword123!",
                    "display_name": "New Analyst",
                    "role": "Analyst",
                },
                headers={"Authorization": "Bearer admin-token"},
            )
            self.assertEqual(create_res.status_code, 201)
            created = create_res.json()
            self.assertEqual(created["login_id"], "new_analyst")
            self.assertEqual(created["role"], "Analyst")

            # Duplicate login_id rejected with 409
            dup_res = self.client.post(
                "/admin/users",
                json={
                    "login_id": "new_analyst",
                    "password": "StrongPassword123!",
                    "role": "Viewer",
                },
                headers={"Authorization": "Bearer admin-token"},
            )
            self.assertEqual(dup_res.status_code, 409)

            # Admin cannot demote or delete themselves
            self.assertEqual(
                self.client.patch(
                    f"/admin/users/{self.admin_id}",
                    json={"role": "Viewer"},
                    headers={"Authorization": "Bearer admin-token"},
                ).status_code,
                400,
            )
            self.assertEqual(
                self.client.delete(
                    f"/admin/users/{self.admin_id}",
                    headers={"Authorization": "Bearer admin-token"},
                ).status_code,
                400,
            )

            # Admin can update and delete the created user
            patch_res = self.client.patch(
                f"/admin/users/{created['id']}",
                json={"role": "Viewer", "display_name": "Updated Scout"},
                headers={"Authorization": "Bearer admin-token"},
            )
            self.assertEqual(patch_res.status_code, 200)
            self.assertEqual(patch_res.json()["role"], "Viewer")

            del_res = self.client.delete(
                f"/admin/users/{created['id']}",
                headers={"Authorization": "Bearer admin-token"},
            )
            self.assertEqual(del_res.status_code, 200)

    def test_tournament_access_enforcement(self):
        t1 = str(uuid4())
        t2 = str(uuid4())
        with patch("app.api.deps.get_supabase_client", return_value=self.fake_supabase), patch.object(
            store, "_supabase", return_value=None
        ), patch.object(settings, "allow_dev_role_header", False):
            store.insert("user_tournament_access", {"user_id": self.viewer_id, "tournament_id": t1, "role": "viewer", "is_active": True})
            allowed = self.client.get(f"/teams?tournament_id={t1}", headers={"Authorization": "Bearer viewer-token"})
            denied = self.client.get(f"/teams?tournament_id={t2}", headers={"Authorization": "Bearer viewer-token"})
            admin_ok = self.client.get(f"/teams?tournament_id={t2}", headers={"Authorization": "Bearer admin-token"})

        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(admin_ok.status_code, 200)

    def test_tournaments_crud_and_lowercase_access_role_storage(self):
        with patch("app.api.deps.get_supabase_client", return_value=self.fake_supabase), patch(
            "app.api.routes_admin_access.get_supabase_client", return_value=self.fake_supabase
        ), patch.object(store, "_supabase", return_value=None), patch.object(
            settings, "allow_dev_role_header", False
        ):
            create_t = self.client.post(
                "/tournaments",
                json={"name": "Assam Premier League", "season": "2026", "slug": "apl-2026"},
                headers={"Authorization": "Bearer admin-token"},
            )
            self.assertEqual(create_t.status_code, 201)
            created_tournament = create_t.json()
            self.assertEqual(created_tournament["slug"], "apl-2026")
            self.assertEqual(created_tournament["name"], "Assam Premier League")

            # Grant access using Title Case from UI -> stored as lowercase for live Supabase CHECK constraint
            grant_res = self.client.post(
                "/admin/access",
                json={"user_id": self.viewer_id, "tournament_id": created_tournament["id"], "role": "Analyst"},
                headers={"Authorization": "Bearer admin-token"},
            )
            self.assertEqual(grant_res.status_code, 200)
            self.assertEqual(grant_res.json()["role"], "analyst")

            list_t = self.client.get("/tournaments", headers={"Authorization": "Bearer viewer-token"})
            self.assertEqual(list_t.status_code, 200)
            self.assertEqual([row["slug"] for row in list_t.json()], ["apl-2026"])

    def test_login_audit_logs_and_bulk_player_import(self):
        with patch("app.api.deps.get_supabase_client", return_value=self.fake_supabase), patch(
            "app.api.routes_admin_access.get_supabase_client", return_value=self.fake_supabase
        ), patch.object(store, "_supabase", return_value=None), patch.object(
            settings, "allow_dev_role_header", False
        ):
            # Analyst logs in -> audit log recorded -> Admin reads analyst's logs
            log_res = self.client.post("/auth/log-login", headers={"Authorization": "Bearer analyst-token"})
            self.assertEqual(log_res.status_code, 200)

            logs_res = self.client.get(
                f"/admin/users/{self.analyst_id}/logs",
                headers={"Authorization": "Bearer admin-token"},
            )
            self.assertEqual(logs_res.status_code, 200)
            actions = [entry["action"] for entry in logs_res.json()["logs"]]
            self.assertIn("login", actions)

            # Create a tournament + team + bulk add players + CSV file upload with deduplication
            tournament = store.insert(
                "tournaments",
                {"id": str(uuid4()), "name": "Assam Premier League", "season": "2026", "slug": "apl-2026", "is_active": True},
            )
            team = store.insert(
                "teams",
                {"id": str(uuid4()), "team_name": "Guwahati Strikers", "tournament_id": tournament["id"]},
            )
            bulk_res = self.client.post(
                "/players/bulk",
                json={
                    "team_id": team["id"],
                    "tournament_id": tournament["id"],
                    "players": [
                        {"player_name": "Riyan Parag", "role": "All-rounder"},
                        {"player_name": "Denish Das", "role": "Batter"},
                        {"player_name": "Riyan Parag", "role": "All-rounder"},
                    ],
                },
                headers={"Authorization": "Bearer admin-token"},
            )
            self.assertEqual(bulk_res.status_code, 201)
            self.assertEqual(bulk_res.json()["created_count"], 2)
            self.assertEqual(bulk_res.json()["skipped_count"], 1)

            csv_bytes = b"player_name,role,batting_style,bowling_style\nRiyan Parag,All-rounder,Right-hand bat,Legbreak\nMukhtar Hussain,Bowler,Right-hand bat,Right-arm fast-medium\n"
            file_res = self.client.post(
                "/players/import-file",
                data={"team_id": team["id"], "tournament_id": tournament["id"]},
                files={"file": ("squad.csv", csv_bytes, "text/csv")},
                headers={"Authorization": "Bearer admin-token"},
            )
            self.assertEqual(file_res.status_code, 201)
            self.assertEqual(file_res.json()["created_count"], 1)
            self.assertEqual(file_res.json()["skipped_count"], 1)


if __name__ == "__main__":
    unittest.main()
