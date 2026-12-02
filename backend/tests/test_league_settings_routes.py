from __future__ import annotations

import copy
import sys
import unittest
from pathlib import Path
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.api import routes_league_settings as league_routes
from app.models.schemas import LeagueSettingUpdate


class LeagueSettingsRouteTests(unittest.TestCase):
    def setUp(self):
        self.rows: list[dict[str, object]] = []

    def test_list_league_settings_seeds_defaults(self):
        def list_side_effect(_table: str):
            return copy.deepcopy(self.rows)

        def insert_side_effect(_table: str, payload: dict[str, object]):
            row = {
                "id": f"league-{payload['league_id']}",
                **copy.deepcopy(payload),
                "created_at": "2026-01-01T00:00:00",
            }
            self.rows.append(row)
            return row

        with patch.object(league_routes.store, "list", side_effect=list_side_effect), patch.object(
            league_routes.store, "insert", side_effect=insert_side_effect
        ):
            settings = league_routes.list_league_settings()

        self.assertEqual(len(settings), 2)
        self.assertEqual({row["league_id"] for row in settings}, {"mpt20-2026", "apl-2026"})
        self.assertTrue(all(row["is_active"] for row in settings))

    def test_update_league_setting_toggles_visibility(self):
        existing = {
            "id": "league-1",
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
            "created_at": "2026-01-01T00:00:00",
        }

        with patch.object(league_routes.store, "get", return_value=copy.deepcopy(existing)), patch.object(
            league_routes.store,
            "update",
            return_value={**existing, "is_active": False},
        ) as update_mock:
            updated = league_routes.update_league_setting("league-1", LeagueSettingUpdate(is_active=False), x_user_role="Admin")

        update_mock.assert_called_once_with("league_settings", "league-1", {"is_active": False})
        self.assertFalse(updated["is_active"])
        self.assertEqual(updated["league_id"], "mpt20-2026")


if __name__ == "__main__":
    unittest.main()
