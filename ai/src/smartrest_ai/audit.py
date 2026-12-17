"""Auditoria superficial, sem imputar informação ausente."""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path

from .common import file_hash, is_missing, parse_date, parse_positive_int, read_csv


CAFE_COLUMNS = (
    "Transaction ID", "Item", "Quantity", "Price Per Unit", "Total Spent",
    "Payment Method", "Location", "Transaction Date",
)
SMARTREST_FILES = (
    "dishes.csv", "ingredients.csv", "dish_ingredients.csv", "inventory.csv",
    "ingredient_batches.csv", "sales_history.csv", "dish_assets.csv",
    "nutrition_usda.csv", "data_dictionary.csv",
)


def audit_cafe(path: Path) -> dict:
    rows = read_csv(path, CAFE_COLUMNS)
    invalid = {
        column: sum(is_missing(row[column]) for row in rows)
        for column in CAFE_COLUMNS[1:]
    }
    seen: set[str] = set()
    duplicates = 0
    usable = 0
    dates: set[date] = set()
    item_counts: Counter[str] = Counter()
    financial_checked = 0
    financial_mismatch = 0
    for row in rows:
        transaction_id = row["Transaction ID"].strip()
        duplicate = transaction_id in seen
        if duplicate:
            duplicates += 1
        seen.add(transaction_id)
        day = parse_date(row["Transaction Date"])
        if day is not None:
            dates.add(day)
        quantity = parse_positive_int(row["Quantity"])
        if day is not None and not is_missing(row["Item"]) and quantity is not None and not duplicate and transaction_id:
            usable += 1
            item_counts[row["Item"].strip()] += 1
        if quantity is None or is_missing(row["Price Per Unit"]) or is_missing(row["Total Spent"]):
            continue
        try:
            price = Decimal(row["Price Per Unit"].strip())
            total = Decimal(row["Total Spent"].strip())
        except InvalidOperation:
            continue
        if price.is_finite() and total.is_finite():
            financial_checked += 1
            if price * quantity != total:
                financial_mismatch += 1
    return {
        "source": "cafe_dirty_synthetic",
        "path": str(path),
        "sha256": file_hash(path),
        "rows": len(rows),
        "columns": list(CAFE_COLUMNS),
        "invalid_or_missing_by_column": invalid,
        "duplicate_transaction_ids": duplicates,
        "usable_for_quantity_series": usable,
        "excluded_from_quantity_series": len(rows) - usable,
        "valid_date_min": min(dates).isoformat() if dates else None,
        "valid_date_max": max(dates).isoformat() if dates else None,
        "days_with_valid_date": len(dates),
        "usable_items": dict(sorted(item_counts.items())),
        "financial_rows_checked": financial_checked,
        "financial_mismatches": financial_mismatch,
        "limitations": [
            "Conjunto sintético, concebido para limpeza; não constitui vendas reais.",
            "Registos sem data válida não podem ser atribuídos a um dia.",
            "Registos sem produto ou quantidade válidos não entram nas séries de quantidades.",
            "Preço, pagamento e localização não são necessários para prever quantidade nesta etapa.",
        ],
    }


def audit_smartrest(raw_dir: Path, as_of: date) -> dict:
    paths = {name: raw_dir / name for name in SMARTREST_FILES}
    rows = {name: read_csv(path, ()) for name, path in paths.items()}
    dishes = {row["dish_id"]: row for row in rows["dishes.csv"]}
    ingredients = {row["ingredient_id"]: row for row in rows["ingredients.csv"]}
    stock = {row["ingredient_id"]: row for row in rows["inventory.csv"]}
    sales = rows["sales_history.csv"]
    batches = rows["ingredient_batches.csv"]
    recipe = rows["dish_ingredients.csv"]
    stock_by_ingredient: defaultdict[str, Decimal] = defaultdict(Decimal)
    for batch in batches:
        stock_by_ingredient[batch["ingredient_id"]] += Decimal(batch["quantity_remaining"])
    stock_mismatches = sum(
        Decimal(row["current_stock_quantity"]) != stock_by_ingredient[row["ingredient_id"]]
        for row in rows["inventory.csv"]
    )
    unit_mismatches = sum(
        row["ingredient_id"] in ingredients
        and row["ingredient_id"] in stock
        and (row["unit"] != ingredients[row["ingredient_id"]]["base_unit"]
             or row["unit"] != stock[row["ingredient_id"]]["unit"])
        for row in recipe
    )
    sales_dates = sorted({row["sales_date"] for row in sales})
    snapshot_dates = sorted({row["last_updated_date"] for row in rows["inventory.csv"]})
    expired = [row for row in batches if parse_date(row["expiry_date"]) < as_of]
    return {
        "source": "smartrest_synthetic_demo",
        "as_of": as_of.isoformat(),
        "files": {name: {"rows": len(rows[name]), "sha256": file_hash(path)} for name, path in paths.items()},
        "dish_count": len(dishes),
        "ingredient_count": len(ingredients),
        "sales_date_min": sales_dates[0] if sales_dates else None,
        "sales_date_max": sales_dates[-1] if sales_dates else None,
        "sales_days": len(sales_dates),
        "inventory_snapshot_dates": snapshot_dates,
        "orphan_sales": sum(row["dish_id"] not in dishes for row in sales),
        "orphan_recipe_dishes": sum(row["dish_id"] not in dishes for row in recipe),
        "orphan_recipe_ingredients": sum(row["ingredient_id"] not in ingredients for row in recipe),
        "recipe_unit_mismatches": unit_mismatches,
        "inventory_batch_quantity_mismatches": stock_mismatches,
        "expired_batches_as_of": len(expired),
        "limitations": [
            "Todos os registos de vendas e de catálogo são de demonstração sintética.",
            "O inventário é uma fotografia datada; a validade atual requer um estado operacional atualizado.",
            "O CSV de inventário soma os lotes, inclusive os que já expiraram após a fotografia.",
        ],
    }


def audit_all(cafe_path: Path, smartrest_dir: Path, as_of: date) -> dict:
    return {
        "schema_version": 1,
        "as_of": as_of.isoformat(),
        "cafe": audit_cafe(cafe_path),
        "smartrest": audit_smartrest(smartrest_dir, as_of),
        "integration_decision": (
            "Unir por esquema e proveniência; não concatenar produtos do café com pratos "
            "SmartRest como se fossem a mesma série ou o mesmo estabelecimento."
        ),
    }
