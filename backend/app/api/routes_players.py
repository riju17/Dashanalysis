from __future__ import annotations

import csv
import io
from typing import Any, Optional
from uuid import UUID
import xml.etree.ElementTree as ET
import zipfile

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field

from app.api.deps import require_role
from app.data.store import store
from app.models.schemas import PlayerAnalyticsResponse, PlayerCreate, PlayerResponse
from app.services.analytics_service import analytics_service
from app.services.validation_service import validate_player_payload
from app.utils.text import normalize_name


router = APIRouter()


class BulkPlayerItem(BaseModel):
    player_name: str = Field(..., min_length=1, max_length=120)
    role: Optional[str] = Field(default="All-rounder", max_length=60)
    batting_style: Optional[str] = Field(default="Right-hand bat", max_length=80)
    bowling_style: Optional[str] = Field(default=None, max_length=80)


class BulkPlayersCreate(BaseModel):
    team_id: UUID
    tournament_id: Optional[UUID] = None
    players: list[BulkPlayerItem] = Field(..., min_length=1, max_length=500)


def _insert_bulk_players(team_id: str, tournament_id: Optional[str], items: list[dict[str, Any]]) -> dict[str, Any]:
    team = store.get("teams", team_id)
    if not team:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected team does not exist.")

    resolved_tournament_id = str(tournament_id or team.get("tournament_id") or "") or None
    if resolved_tournament_id and team.get("tournament_id") and str(team["tournament_id"]) != resolved_tournament_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected team belongs to a different tournament.")

    existing_players = store.filter("players", team_id=team_id)
    existing_keys = {normalize_name(str(row.get("player_name") or "")) for row in existing_players}

    created: list[dict[str, Any]] = []
    skipped_names: list[str] = []
    seen_in_batch: set[str] = set()

    for raw in items:
        name = " ".join(str(raw.get("player_name") or "").strip().split())
        if not name:
            continue
        key = normalize_name(name)
        if not key or key in existing_keys or key in seen_in_batch:
            skipped_names.append(name)
            continue
        seen_in_batch.add(key)

        payload: dict[str, Any] = {
            "player_name": name,
            "team_id": team_id,
            "role": (raw.get("role") or "All-rounder").strip() if isinstance(raw.get("role"), str) else "All-rounder",
            "batting_style": (raw.get("batting_style") or "Right-hand bat").strip()
            if isinstance(raw.get("batting_style"), str)
            else "Right-hand bat",
            "bowling_style": (raw.get("bowling_style") or "").strip() or None
            if isinstance(raw.get("bowling_style"), str)
            else None,
        }
        if resolved_tournament_id:
            payload["tournament_id"] = resolved_tournament_id
        validate_player_payload(payload)
        created.append(store.insert("players", payload))

    return {
        "created": created,
        "created_count": len(created),
        "skipped_count": len(skipped_names),
        "skipped_names": skipped_names,
    }


def _parse_rows_to_players(rows: list[list[str]]) -> list[dict[str, Any]]:
    cleaned_rows = [[str(cell or "").strip() for cell in row] for row in rows if any(str(cell or "").strip() for cell in row)]
    if not cleaned_rows:
        return []

    header_tokens = {cell.lower().replace(" ", "_") for cell in cleaned_rows[0]}
    header_aliases = {"player_name", "player", "name", "full_name", "role", "batting_style", "batting", "bowling_style", "bowling"}
    has_header = bool(header_tokens & header_aliases)

    if has_header:
        headers = [cell.lower().replace(" ", "_") for cell in cleaned_rows[0]]
        data_rows = cleaned_rows[1:]
        items: list[dict[str, Any]] = []
        for row in data_rows:
            mapped = {headers[idx]: row[idx] if idx < len(row) else "" for idx in range(len(headers))}
            name = (
                mapped.get("player_name")
                or mapped.get("player")
                or mapped.get("name")
                or mapped.get("full_name")
                or (row[0] if row else "")
            )
            if not name.strip():
                continue
            items.append(
                {
                    "player_name": name.strip(),
                    "role": mapped.get("role") or "All-rounder",
                    "batting_style": mapped.get("batting_style") or mapped.get("batting") or "Right-hand bat",
                    "bowling_style": mapped.get("bowling_style") or mapped.get("bowling") or None,
                }
            )
        return items

    items = []
    for row in cleaned_rows:
        name = row[0].strip()
        if not name:
            continue
        items.append(
            {
                "player_name": name,
                "role": row[1].strip() if len(row) > 1 and row[1].strip() else "All-rounder",
                "batting_style": row[2].strip() if len(row) > 2 and row[2].strip() else "Right-hand bat",
                "bowling_style": row[3].strip() if len(row) > 3 and row[3].strip() else None,
            }
        )
    return items


def _read_xlsx_rows(content: bytes) -> list[list[str]]:
    """Lightweight stdlib XLSX reader (first worksheet) with zero external deps."""
    ns = {"main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in archive.namelist():
            ss_root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
            for si in ss_root.findall("main:si", ns):
                text = "".join(t.text or "" for t in si.findall(".//main:t", ns))
                shared_strings.append(text)

        sheet_names = sorted(
            name for name in archive.namelist() if name.startswith("xl/worksheets/sheet") and name.endswith(".xml")
        )
        if not sheet_names:
            return []
        sheet_root = ET.fromstring(archive.read(sheet_names[0]))
        rows: list[list[str]] = []

        def col_index(cell_ref: str) -> int:
            letters = "".join(ch for ch in cell_ref if ch.isalpha()).upper()
            idx = 0
            for ch in letters:
                idx = idx * 26 + (ord(ch) - ord("A") + 1)
            return max(0, idx - 1)

        for row_el in sheet_root.findall(".//main:sheetData/main:row", ns):
            values: list[str] = []
            for cell in row_el.findall("main:c", ns):
                ref = cell.attrib.get("r", "")
                idx = col_index(ref) if ref else len(values)
                while len(values) <= idx:
                    values.append("")
                cell_type = cell.attrib.get("t", "")
                val_el = cell.find("main:v", ns)
                inline_el = cell.find("main:is", ns)
                if cell_type == "s" and val_el is not None and val_el.text is not None:
                    ss_idx = int(val_el.text)
                    values[idx] = shared_strings[ss_idx] if 0 <= ss_idx < len(shared_strings) else ""
                elif cell_type == "inlineStr" and inline_el is not None:
                    values[idx] = "".join(t.text or "" for t in inline_el.findall(".//main:t", ns))
                elif val_el is not None and val_el.text is not None:
                    values[idx] = val_el.text
            if any(v.strip() for v in values):
                rows.append(values)
        return rows


def _read_text_or_csv_rows(content: bytes) -> list[list[str]]:
    text = content.decode("utf-8-sig", errors="replace").strip()
    if not text:
        return []
    first_line = text.splitlines()[0]
    delimiter = "\t" if "\t" in first_line else (";" if ";" in first_line and "," not in first_line else ",")
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    return [row for row in reader]


@router.get("", response_model=list[PlayerResponse])
def list_players(limit: int = Query(default=500, ge=1, le=2000), offset: int = Query(default=0, ge=0), tournament_id: str | None = None):
    return store.list("players", limit=limit, offset=offset, tournament_id=tournament_id)


@router.post("", response_model=PlayerResponse, status_code=status.HTTP_201_CREATED)
def create_player(payload: PlayerCreate, x_user_role: str = Depends(require_role)):
    validate_player_payload(payload.model_dump())
    return store.insert("players", payload.model_dump())


@router.post("/bulk", status_code=status.HTTP_201_CREATED)
def create_players_bulk(payload: BulkPlayersCreate, x_user_role: str = Depends(require_role)):
    return _insert_bulk_players(
        team_id=str(payload.team_id),
        tournament_id=str(payload.tournament_id) if payload.tournament_id else None,
        items=[item.model_dump() for item in payload.players],
    )


@router.post("/import-file", status_code=status.HTTP_201_CREATED)
async def import_players_file(
    team_id: str = Form(...),
    tournament_id: Optional[str] = Form(default=None),
    file: UploadFile = File(...),
    x_user_role: str = Depends(require_role),
):
    filename = (file.filename or "").lower()
    content = await file.read(5 * 1024 * 1024 + 1)
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Player file must be smaller than 5 MB.")
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    try:
        if filename.endswith(".xlsx"):
            rows = _read_xlsx_rows(content)
        elif filename.endswith((".csv", ".tsv", ".txt")):
            rows = _read_text_or_csv_rows(content)
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported file format. Upload a .csv, .txt, .tsv, or .xlsx Excel file.",
            )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not read player file: {exc}",
        ) from exc

    parsed_players = _parse_rows_to_players(rows)
    if not parsed_players:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No player rows found in the uploaded file.")

    return _insert_bulk_players(team_id=team_id, tournament_id=tournament_id, items=parsed_players)


@router.get("/team/{team_id}", response_model=list[PlayerResponse])
def list_players_by_team(team_id: str, tournament_id: str | None = None):
    return [row for row in store.filter("players", team_id=team_id) if not tournament_id or str(row.get("tournament_id")) == str(tournament_id)]


@router.get("/{player_id}")
def get_player(player_id: str):
    player = store.get("players", player_id)
    if not player:
        raise HTTPException(status_code=404, detail="Player not found")
    return player


@router.delete("/{player_id}")
def delete_player(player_id: str, x_user_role: str = Depends(require_role)):
    if not store.get("players", player_id):
        raise HTTPException(status_code=404, detail="Player not found")
    # Clear references that are not configured with ON DELETE CASCADE.
    for match in store.filter("matches", player_of_match_id=player_id):
        store.update("matches", str(match["id"]), {"player_of_match_id": None})
    for stat in store.filter("player_match_stats", player_id=player_id):
        store.delete("player_match_stats", str(stat["id"]))
    store.delete("players", player_id)
    return {"success": True}


@router.get("/{player_id}/analytics", response_model=PlayerAnalyticsResponse)
def player_analytics(player_id: str):
    return analytics_service.player_summary(player_id)
