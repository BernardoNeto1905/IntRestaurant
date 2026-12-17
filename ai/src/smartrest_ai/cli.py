"""Comandos para auditar e preparar os dados copiados para ai/."""

from __future__ import annotations

import argparse
from datetime import date
import json
from pathlib import Path

from .audit import audit_all
from .prepare import prepare_all


AI_ROOT = Path(__file__).resolve().parents[2]


def write_json(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Auditoria e preparação de dados SmartRest-AR")
    subcommands = parser.add_subparsers(dest="command", required=True)
    audit_parser = subcommands.add_parser("audit", help="Auditoria superficial das fontes")
    audit_parser.add_argument("--as-of", type=date.fromisoformat, default=date.today(),
                              help="Data de referência para validades (YYYY-MM-DD)")
    subcommands.add_parser("prepare", help="Preparar e unir séries diárias com proveniência")
    args = parser.parse_args()
    cafe = AI_ROOT / "data" / "raw" / "cafe" / "dirty_cafe_sales.csv"
    smartrest = AI_ROOT / "data" / "raw" / "smartrest"
    if args.command == "audit":
        result = audit_all(cafe, smartrest, args.as_of)
        path = AI_ROOT / "reports" / "audit.json"
        write_json(path, result)
        print(f"Auditoria escrita em {path}")
        print(f"Café: {result['cafe']['rows']} linhas; "
              f"{result['cafe']['usable_for_quantity_series']} utilizáveis para quantidades")
        print(f"SmartRest: {result['smartrest']['dish_count']} pratos; "
              f"{result['smartrest']['files']['sales_history.csv']['rows']} linhas de vendas")
    else:
        output = AI_ROOT / "data" / "processed"
        result = prepare_all(cafe, smartrest, output)
        path = output / "manifest.json"
        write_json(path, result)
        print(f"Preparação escrita em {output}")
        print(f"Café: {result['cafe']['clean_transactions']} transações válidas; "
              f"{result['cafe']['daily_rows']} linhas diárias")
        print(f"SmartRest: {result['smartrest']['daily_rows']} linhas diárias")
        print(f"União: {result['combined_daily_rows']} linhas diárias")
