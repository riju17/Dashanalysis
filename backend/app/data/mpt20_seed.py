from __future__ import annotations

import logging
import re
from pathlib import Path
from typing import Any


logger = logging.getLogger(__name__)


INSERT_RE = re.compile(r"^insert\s+into\s+([a-z_]+)\s*\((.*?)\)\s*values\s*(.*)$", re.IGNORECASE | re.DOTALL)
UPDATE_RE = re.compile(r"^update\s+([a-z_]+)\s+set\s+(.*?)\s+where\s+id\s*=\s*'([^']+)'\s*$", re.IGNORECASE | re.DOTALL)


def _seed_file() -> Path:
    return Path(__file__).resolve().parents[3] / "supabase" / "seed.sql"


def _seed_files() -> list[Path]:
    root = _seed_file().parent
    match_files = sorted(
        root.glob("seed_match_*.sql"),
        key=lambda path: int(re.search(r"seed_match_(\d+)\.sql$", path.name).group(1)),
    )
    files = [_seed_file()]
    manual_updates = root / "manual_player_style_updates.sql"
    if manual_updates.exists():
        files.append(manual_updates)
    files.extend(match_files)
    return files


def _strip_comments(sql: str) -> str:
    lines: list[str] = []
    for raw_line in sql.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("--"):
            continue
        lines.append(raw_line)
    return "\n".join(lines)


def _split_statements(sql: str) -> list[str]:
    statements: list[str] = []
    current: list[str] = []
    in_string = False
    index = 0

    while index < len(sql):
        char = sql[index]
        if char == "'":
            if in_string and index + 1 < len(sql) and sql[index + 1] == "'":
                current.append("'")
                index += 2
                continue
            in_string = not in_string
            current.append(char)
            index += 1
            continue
        if char == ";" and not in_string:
            statement = "".join(current).strip()
            if statement:
                statements.append(statement)
            current = []
            index += 1
            continue
        current.append(char)
        index += 1

    tail = "".join(current).strip()
    if tail:
        statements.append(tail)
    return statements


def _convert_literal(value: str) -> Any:
    normalized = value.strip()
    if not normalized or normalized.lower() == "null":
        return None
    if normalized.lower() == "true":
        return True
    if normalized.lower() == "false":
        return False
    if re.fullmatch(r"-?\d+", normalized):
        return int(normalized)
    if re.fullmatch(r"-?\d+\.\d+", normalized):
        return float(normalized)
    return normalized


def _split_assignments(set_clause: str) -> list[tuple[str, Any]]:
    assignments: list[tuple[str, Any]] = []
    current: list[str] = []
    in_string = False
    index = 0

    while index < len(set_clause):
        char = set_clause[index]
        if char == "'":
            if in_string and index + 1 < len(set_clause) and set_clause[index + 1] == "'":
                current.append("'")
                index += 2
                continue
            in_string = not in_string
            current.append(char)
            index += 1
            continue
        if char == "," and not in_string:
            assignment = "".join(current).strip()
            if assignment:
                field, value = assignment.split("=", 1)
                assignments.append((field.strip(), _convert_literal(value)))
            current = []
            index += 1
            continue
        current.append(char)
        index += 1

    assignment = "".join(current).strip()
    if assignment:
        field, value = assignment.split("=", 1)
        assignments.append((field.strip(), _convert_literal(value)))
    return assignments


def _parse_values(values_clause: str) -> list[list[Any]]:
    rows: list[list[Any]] = []
    current_row: list[Any] = []
    current_field: list[str] = []
    depth = 0
    in_string = False
    index = 0

    while index < len(values_clause):
        char = values_clause[index]
        if in_string:
            if char == "'" and index + 1 < len(values_clause) and values_clause[index + 1] == "'":
                current_field.append("'")
                index += 2
                continue
            if char == "'":
                in_string = False
                index += 1
                continue
            current_field.append(char)
            index += 1
            continue

        if char == "'":
            in_string = True
            index += 1
            continue

        if char == "(":
            depth += 1
            if depth == 1:
                current_row = []
                current_field = []
            else:
                current_field.append(char)
            index += 1
            continue

        if char == ")" and depth > 0:
            if depth == 1:
                current_row.append(_convert_literal("".join(current_field)))
                rows.append(current_row)
                current_row = []
                current_field = []
            else:
                current_field.append(char)
            depth -= 1
            index += 1
            continue

        if char == "," and depth == 1:
            current_row.append(_convert_literal("".join(current_field)))
            current_field = []
            index += 1
            continue

        if depth >= 1:
            current_field.append(char)
        index += 1

    return rows


def _upsert_row(store, table: str, payload: dict[str, Any]) -> None:
    record_id = payload.get("id")
    if record_id and store.get(table, str(record_id)):
        store.update(table, str(record_id), payload)
        return
    store.insert(table, payload)


def seed_mpt20_local_data(store, *, force: bool = False) -> bool:
    if store.list("teams") and not force:
        return False

    inserts: list[tuple[str, dict[str, Any]]] = []
    updates: list[tuple[str, str, dict[str, Any]]] = []

    for seed_path in _seed_files():
        sql = _strip_comments(seed_path.read_text(encoding="utf-8"))
        for statement in _split_statements(sql):
            normalized = statement.strip()
            if not normalized or normalized.lower() in {"begin", "commit"}:
                continue
            if normalized.lower().startswith("delete "):
                continue

            insert_match = INSERT_RE.match(normalized)
            if insert_match:
                table = insert_match.group(1).lower()
                columns = [column.strip() for column in insert_match.group(2).split(",")]
                values_clause = re.split(r"\bon\s+conflict\b", insert_match.group(3), maxsplit=1, flags=re.IGNORECASE)[0].strip()
                for row_values in _parse_values(values_clause):
                    payload = {column: value for column, value in zip(columns, row_values)}
                    inserts.append((table, payload))
                continue

            update_match = UPDATE_RE.match(normalized)
            if update_match:
                table = update_match.group(1).lower()
                record_id = update_match.group(3)
                updates.append((table, record_id, dict(_split_assignments(update_match.group(2)))))
                continue

    store.reset()
    for table, payload in inserts:
        _upsert_row(store, table, payload)

    for table, record_id, payload in updates:
        if store.get(table, record_id):
            store.update(table, record_id, payload)

    logger.info(
        "Seeded local MP T20 demo data: %s teams, %s players, %s matches, %s player stat rows.",
        len(store.list("teams")),
        len(store.list("players")),
        len(store.list("matches")),
        len(store.list("player_match_stats")),
    )
    return True
