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

from app.data.store import store


class FakeResponse:
    def __init__(self, data):
        self.data = data


class FakeSupabaseTable:
    def __init__(self, rows=None):
        self.rows = list(rows or [])
        self._operation = None
        self._payload = None

    def select(self, *_args, **_kwargs):
        self._operation = "select"
        return self

    def insert(self, payload):
        self._operation = "insert"
        self._payload = copy.deepcopy(payload)
        return self

    def execute(self):
        if self._operation == "select":
            return FakeResponse(copy.deepcopy(self.rows))
        if self._operation == "insert":
            if isinstance(self._payload, list):
                for row in self._payload:
                    self.rows.append(copy.deepcopy(row))
                return FakeResponse(copy.deepcopy(self._payload))
            self.rows.append(copy.deepcopy(self._payload))
            return FakeResponse([copy.deepcopy(self._payload)])
        raise AssertionError("Unsupported fake table operation")


class FakeSupabaseClient:
    def __init__(self, tables):
        self.tables = {name: FakeSupabaseTable(rows) for name, rows in tables.items()}

    def table(self, name):
        if name not in self.tables:
            self.tables[name] = FakeSupabaseTable()
        return self.tables[name]


class TournamentScopingTests(unittest.TestCase):
    def setUp(self):
        store.reset()

    def test_match_insert_populates_tournament_id(self):
        fake_client = FakeSupabaseClient(
            {
                "tournaments": [
                    {
                        "id": "tournament-1",
                        "name": "MPT20 2026",
                        "season": "2026",
                        "slug": "mpt20-2026",
                        "is_active": True,
                    }
                ]
            }
        )

        with patch.object(store, "_supabase", return_value=fake_client):
            match = store.insert(
                "matches",
                {
                    "id": "match-1",
                    "match_date": "2026-06-30",
                    "season": "2026",
                    "tournament": "MPt20",
                    "match_number": 99,
                    "team_a_id": "team-a",
                    "team_b_id": "team-b",
                    "venue_id": "venue-1",
                },
            )

        self.assertEqual(match["tournament_id"], "tournament-1")
        self.assertEqual(fake_client.tables["matches"].rows[0]["tournament_id"], "tournament-1")

    def test_player_stats_insert_reuses_match_tournament_id(self):
        fake_client = FakeSupabaseClient(
            {
                "matches": [
                    {
                        "id": "match-1",
                        "match_number": 99,
                        "tournament_id": "tournament-1",
                    }
                ]
            }
        )

        with patch.object(store, "_supabase", return_value=fake_client):
            store.append_player_stats(
                "match-1",
                [
                    {
                        "id": "stat-1",
                        "player_id": "player-1",
                        "team_id": "team-a",
                        "batting_position": 1,
                        "runs": 12,
                        "balls": 10,
                        "fours": 1,
                        "sixes": 0,
                        "strike_rate": 120.0,
                        "overs": 0,
                        "maidens": 0,
                        "runs_conceded": 0,
                        "wickets": 0,
                        "dot_balls": 0,
                        "economy": 0,
                        "catches": 0,
                        "runouts": 0,
                        "stumpings": 0,
                    }
                ],
            )

        self.assertEqual(fake_client.tables["player_match_stats"].rows[0]["tournament_id"], "tournament-1")

    def test_team_insert_uses_active_tournament_fallback(self):
        fake_client = FakeSupabaseClient(
            {
                "tournaments": [
                    {
                        "id": "tournament-1",
                        "name": "MPT20 2026",
                        "season": "2026",
                        "slug": "mpt20-2026",
                        "is_active": True,
                    }
                ]
            }
        )

        with patch.object(store, "_supabase", return_value=fake_client):
            team = store.insert(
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

        self.assertEqual(team["tournament_id"], "tournament-1")
        self.assertEqual(fake_client.tables["teams"].rows[0]["tournament_id"], "tournament-1")


if __name__ == "__main__":
    unittest.main()
