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

from app.core.config import settings
from app.services.schema_validation_service import schema_validation_service


class FakeQuery:
    def __init__(self, table_name: str):
        self.table_name = table_name
        self.select_args = None

    def select(self, *args, **_kwargs):
        self.select_args = args
        return self

    def limit(self, *_args, **_kwargs):
        return self

    def execute(self):
        class Response:
            data = []

        return Response()


class FakeSupabaseClient:
    def __init__(self, failing_table: str | None = None):
        self.failing_table = failing_table
        self.tables: list[str] = []

    def table(self, name: str):
        self.tables.append(name)
        if self.failing_table and name == self.failing_table:
            return FailingQuery()
        return FakeQuery(name)


class FailingQuery:
    def select(self, *_args, **_kwargs):
        return self

    def limit(self, *_args, **_kwargs):
        return self

    def execute(self):
        raise RuntimeError("missing column")


class SchemaValidationServiceTests(unittest.TestCase):
    def test_validate_passes_when_all_tables_are_readable(self):
        fake_client = FakeSupabaseClient()

        with patch("app.services.schema_validation_service.get_supabase_client", return_value=fake_client), patch.object(
            settings, "app_env", "production"
        ):
            schema_validation_service.validate()

        self.assertEqual(
            fake_client.tables,
            [
                "tournaments",
                "teams",
                "venues",
                "players",
                "matches",
                "player_match_stats",
                "reports",
                "match_imports",
                "user_tournament_access",
            ],
        )

    def test_validate_raises_in_production_when_schema_read_fails(self):
        fake_client = FakeSupabaseClient(failing_table="matches")

        with patch("app.services.schema_validation_service.get_supabase_client", return_value=fake_client), patch.object(
            settings, "app_env", "production"
        ):
            with self.assertRaises(RuntimeError):
                schema_validation_service.validate()


if __name__ == "__main__":
    unittest.main()
