"""Funções partilhadas para CSV e validação conservadora."""

from __future__ import annotations

import csv
from datetime import date
from decimal import Decimal, InvalidOperation
from hashlib import sha256
from pathlib import Path


MISSING = {"", "ERROR", "UNKNOWN", "NULL", "N/A"}


def is_missing(value: str | None) -> bool:
    return value is None or value.strip().upper() in MISSING


def parse_date(value: str | None) -> date | None:
    if is_missing(value):
        return None
    try:
        return date.fromisoformat(value.strip())
    except ValueError:
        return None


def parse_positive_int(value: str | None) -> int | None:
    if is_missing(value):
        return None
    try:
        number = Decimal(value.strip())
    except InvalidOperation:
        return None
    if not number.is_finite() or number <= 0 or number != number.to_integral_value():
        return None
    return int(number)


def read_csv(path: Path, required: tuple[str, ...]) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            raise ValueError(f"CSV sem cabeçalho: {path}")
        absent = set(required) - set(reader.fieldnames)
        if absent:
            raise ValueError(f"Colunas em falta em {path}: {sorted(absent)}")
        return list(reader)


def write_csv(path: Path, fields: tuple[str, ...], rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def file_hash(path: Path) -> str:
    digest = sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()
