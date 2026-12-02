from __future__ import annotations


def normalize_name(value: str | None) -> str:
    return " ".join((value or "").strip().casefold().split())
