from __future__ import annotations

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

from fastapi.testclient import TestClient

from backend.main import app
from app.api.deps import AuthUser, require_authenticated
from app.api.routes_dashboard import analytics_service
from app.data.store import store


class FakeSupabaseTable:
    def __init__(self, rows):
        self.rows = rows
        self.execute_calls = 0

    def select(self, *_args, **_kwargs):
        return self

    def execute(self):
        self.execute_calls += 1

        class Response:
            def __init__(self, data):
                self.data = data

        return Response(self.rows)


class FakeSupabaseClient:
    def __init__(self, rows):
        self.table_calls = 0
        self._table = FakeSupabaseTable(rows)

    def table(self, _name):
        self.table_calls += 1
        return self._table


class AnalyticsResilienceTests(unittest.TestCase):
    def setUp(self):
        store.reset()

    def test_dashboard_route_returns_partial_payload_when_service_fails(self):
        client = TestClient(app)
        app.dependency_overrides[require_authenticated] = lambda: AuthUser(
            id="test-viewer",
            login_id="viewer_test",
            email="viewer_test@login.statstrike.local",
            display_name="Viewer Test",
            role="Viewer",
        )
        try:
            with patch.object(analytics_service, "dashboard_summary", side_effect=RuntimeError("boom")):
                response = client.get("/analytics/dashboard")
        finally:
            app.dependency_overrides.pop(require_authenticated, None)

        self.assertEqual(response.status_code, 503)
        payload = response.json()
        self.assertIn("Dashboard data could not be loaded.", payload["detail"])
        self.assertIn("Request ID:", payload["detail"])

    def test_store_list_uses_cached_remote_snapshot(self):
        fake_client = FakeSupabaseClient([{"id": "1", "team_name": "Alpha"}])

        with patch.object(store, "_supabase", return_value=fake_client):
            first = store.list("teams")
            second = store.list("teams")

        self.assertEqual(first, second)
        self.assertEqual(fake_client.table_calls, 1)
        self.assertEqual(fake_client._table.execute_calls, 1)

    def test_dashboard_summary_includes_dismissal_breakdown(self):
        alpha = store.insert(
            "teams",
            {
                "team_name": "Alpha",
                "short_name": "ALP",
                "primary_color": "#111111",
                "secondary_color": "#222222",
                "accent_color": "#333333",
                "logo_url": None,
            },
        )
        beta = store.insert(
            "teams",
            {
                "team_name": "Beta",
                "short_name": "BET",
                "primary_color": "#444444",
                "secondary_color": "#555555",
                "accent_color": "#666666",
                "logo_url": None,
            },
        )
        venue = store.insert(
            "venues",
            {
                "venue_name": "Holkar Stadium",
                "city": "Indore",
                "country": "India",
            },
        )
        batter_one = store.insert(
            "players",
            {
                "player_name": "Dismissal Tester One",
                "team_id": alpha["id"],
                "role": "Batter",
                "batting_style": "Right-hand bat",
                "bowling_style": "Right-arm medium",
            },
        )
        batter_two = store.insert(
            "players",
            {
                "player_name": "Dismissal Tester Two",
                "team_id": alpha["id"],
                "role": "Batter",
                "batting_style": "Right-hand bat",
                "bowling_style": "Right-arm medium",
            },
        )
        player = batter_one
        store.insert(
            "matches",
            {
                "id": "match-dashboard-1",
                "match_date": "2026-06-14",
                "season": "2026",
                "tournament": "MPt20",
                "match_number": 23,
                "team_a_id": alpha["id"],
                "team_b_id": beta["id"],
                "venue_id": venue["id"],
            },
        )
        for index, dismissal in enumerate(
            [
                "b Spinner",
                "c Keeper b Spinner",
                "lbw b Spinner",
                "run out (direct hit)",
                "stumped b Spinner",
                "hit wicket",
                "not out",
            ],
            start=1,
        ):
            store.insert(
                "player_match_stats",
                {
                    "id": f"stat-dashboard-{index}",
                    "match_id": "match-dashboard-1",
                    "player_id": player["id"],
                    "team_id": alpha["id"],
                    "batting_position": 3,
                    "dismissal": dismissal,
                    "runs": 10,
                    "balls": 8,
                    "fours": 1,
                    "sixes": 0,
                    "strike_rate": 125.0,
                    "overs": 0.0,
                    "maidens": 0,
                    "runs_conceded": 0,
                    "wickets": 0,
                    "dot_balls": 0,
                    "economy": 0.0,
                    "catches": 0,
                    "runouts": 0,
                    "stumpings": 0,
                },
            )

        payload = analytics_service.dashboard_summary()
        dismissal_totals = payload["dismissal_totals"]

        self.assertEqual(dismissal_totals["total"], 6)
        self.assertEqual(dismissal_totals["bowled"], 1)
        self.assertEqual(dismissal_totals["caught"], 1)
        self.assertEqual(dismissal_totals["lbw"], 1)
        self.assertEqual(dismissal_totals["run_out"], 1)
        self.assertEqual(dismissal_totals["stumping"], 1)
        self.assertEqual(dismissal_totals["hit_wicket"], 1)
        self.assertEqual(dismissal_totals["other"], 0)

    def test_dashboard_summary_falls_back_to_import_dismissals(self):
        alpha = store.insert(
            "teams",
            {
                "team_name": "Alpha",
                "short_name": "ALP",
                "primary_color": "#111111",
                "secondary_color": "#222222",
                "accent_color": "#333333",
                "logo_url": None,
            },
        )
        beta = store.insert(
            "teams",
            {
                "team_name": "Beta",
                "short_name": "BET",
                "primary_color": "#444444",
                "secondary_color": "#555555",
                "accent_color": "#666666",
                "logo_url": None,
            },
        )
        venue = store.insert(
            "venues",
            {
                "venue_name": "Holkar Stadium",
                "city": "Indore",
                "country": "India",
            },
        )
        batter_one = store.insert(
            "players",
            {
                "player_name": "Dismissal Tester One",
                "team_id": alpha["id"],
                "role": "Batter",
                "batting_style": "Right-hand bat",
                "bowling_style": "Right-arm medium",
            },
        )
        batter_two = store.insert(
            "players",
            {
                "player_name": "Dismissal Tester Two",
                "team_id": alpha["id"],
                "role": "Batter",
                "batting_style": "Right-hand bat",
                "bowling_style": "Right-arm medium",
            },
        )
        match = store.insert(
            "matches",
            {
                "id": "match-dashboard-2",
                "match_date": "2026-06-15",
                "season": "2026",
                "tournament": "MPt20",
                "match_number": 24,
                "team_a_id": alpha["id"],
                "team_b_id": beta["id"],
                "venue_id": venue["id"],
            },
        )
        store.insert(
            "match_imports",
            {
                "id": "import-dashboard-2",
                "match_id": match["id"],
                "import_type": "screenshot",
                "raw_text": "scorecard",
                "confidence_score": 0.91,
                "status": "confirmed",
                "parsed_json": {
                    "match_details": {
                        "match_number": 24,
                    },
                    "innings": [
                        {
                            "team_name": "Alpha",
                            "batting": [
                                {"player_name": "Dismissal Tester One", "dismissal": "b Spinner"},
                                {"player_name": "Dismissal Tester Two", "dismissal": "c Keeper b Spinner"},
                            ],
                        }
                    ],
                },
            },
        )
        for index, player in enumerate((batter_one, batter_two)):
            store.insert(
                "player_match_stats",
                {
                    "id": f"stat-dashboard-fallback-{index}",
                    "match_id": match["id"],
                    "player_id": player["id"],
                    "team_id": alpha["id"],
                    "batting_position": 3,
                    "dismissal": None,
                    "runs": 10,
                    "balls": 8,
                    "fours": 1,
                    "sixes": 0,
                    "strike_rate": 125.0,
                    "overs": 0.0,
                    "maidens": 0,
                    "runs_conceded": 0,
                    "wickets": 0,
                    "dot_balls": 0,
                    "economy": 0.0,
                    "catches": 0,
                    "runouts": 0,
                    "stumpings": 0,
                },
            )

        payload = analytics_service.dashboard_summary()
        dismissal_totals = payload["dismissal_totals"]

        self.assertEqual(dismissal_totals["total"], 2)
        self.assertEqual(dismissal_totals["bowled"], 1)
        self.assertEqual(dismissal_totals["caught"], 1)
        self.assertEqual(dismissal_totals["other"], 0)


if __name__ == "__main__":
    unittest.main()
