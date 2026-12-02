from __future__ import annotations

import logging

from app.core.config import settings
from app.core.supabase_client import get_supabase_client


logger = logging.getLogger(__name__)


class SchemaValidationService:
    required_tables = (
        "tournaments",
        "teams",
        "venues",
        "players",
        "matches",
        "player_match_stats",
        "reports",
        "match_imports",
        "user_tournament_access",
    )

    def validate(self) -> None:
        client = get_supabase_client()
        if client is None:
            message = "Supabase client is not configured."
            if self._is_production():
                raise RuntimeError(message)
            logger.warning("%s Startup checks are skipped because APP_ENV is not production.", message)
            return

        missing_columns: list[str] = []
        for table in self.required_tables:
            try:
                if table == "tournaments":
                    client.table(table).select("id, name, slug, is_active").limit(1).execute()
                else:
                    client.table(table).select("id, tournament_id").limit(1).execute()
            except Exception as exc:  # pragma: no cover - exercised against live Supabase
                missing_columns.append(f"{table}: {exc}")

        if missing_columns:
            message = (
                "Supabase schema validation failed. "
                "The deployed database is missing expected tournament-scoped columns or the service key cannot read them: "
                + "; ".join(missing_columns)
            )
            if self._is_production():
                raise RuntimeError(message)
            logger.warning("%s", message)
            return

        logger.info("Supabase schema validation passed for tournament-scoped tables.")

    def _is_production(self) -> bool:
        return settings.app_env.lower() == "production"


schema_validation_service = SchemaValidationService()
