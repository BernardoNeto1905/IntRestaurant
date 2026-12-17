"""Limpeza conservadora e união de séries diárias sintéticas."""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

from .audit import CAFE_COLUMNS
from .common import file_hash, is_missing, parse_date, parse_positive_int, read_csv, write_csv


DAILY_FIELDS = (
    "dataset_id", "source_file", "source_entity_id", "series_id", "entity_name",
    "entity_type", "sales_date", "quantity_sold", "transaction_count",
    "quality_flag", "data_origin",
)
CLEAN_FIELDS = (
    "transaction_id", "sales_date", "item", "quantity", "price_per_unit",
    "total_spent", "payment_method", "location", "data_origin",
)
REJECTED_FIELDS = ("transaction_id", "reasons")


def all_days(start: date, end: date):
    day = start
    while day <= end:
        yield day
        day += timedelta(days=1)


def prepare_cafe(rows: list[dict[str, str]]) -> tuple[list[dict], list[dict], list[dict], dict]:
    clean: list[dict] = []
    rejected: list[dict] = []
    quantities: defaultdict[tuple[date, str], int] = defaultdict(int)
    counts: Counter[tuple[date, str]] = Counter()
    unknown_item_days: set[date] = set()
    unknown_quantity_pairs: set[tuple[date, str]] = set()
    seen_ids: set[str] = set()
    valid_dates: set[date] = set()
    known_items: set[str] = set()
    rejected_reasons: Counter[str] = Counter()

    for row in rows:
        transaction_id = row["Transaction ID"].strip()
        day = parse_date(row["Transaction Date"])
        item = row["Item"].strip()
        quantity = parse_positive_int(row["Quantity"])
        duplicate = transaction_id in seen_ids
        seen_ids.add(transaction_id)
        if day is not None:
            valid_dates.add(day)
            if is_missing(item):
                unknown_item_days.add(day)
            elif quantity is None or duplicate:
                unknown_quantity_pairs.add((day, item))
        if not is_missing(item):
            known_items.add(item)
        reasons = []
        if duplicate or not transaction_id:
            reasons.append("duplicate_or_missing_transaction_id")
        if day is None:
            reasons.append("invalid_date")
        if is_missing(item):
            reasons.append("invalid_item")
        if quantity is None:
            reasons.append("invalid_quantity")
        if reasons:
            rejected.append({"transaction_id": transaction_id, "reasons": ";".join(reasons)})
            rejected_reasons.update(reasons)
            continue
        quantities[(day, item)] += quantity
        counts[(day, item)] += 1
        clean.append({
            "transaction_id": transaction_id,
            "sales_date": day.isoformat(),
            "item": item,
            "quantity": quantity,
            "price_per_unit": "" if is_missing(row["Price Per Unit"]) else row["Price Per Unit"].strip(),
            "total_spent": "" if is_missing(row["Total Spent"]) else row["Total Spent"].strip(),
            "payment_method": "" if is_missing(row["Payment Method"]) else row["Payment Method"].strip(),
            "location": "" if is_missing(row["Location"]) else row["Location"].strip(),
            "data_origin": "synthetic_kaggle_cleaning",
        })

    if not valid_dates or not known_items:
        raise ValueError("Café: sem datas ou produtos válidos para preparar séries")
    daily = []
    for item in sorted(known_items):
        for day in all_days(min(valid_dates), max(valid_dates)):
            key = (day, item)
            count = counts[key]
            if day in unknown_item_days or key in unknown_quantity_pairs:
                quality = "partial"
            elif count == 0:
                quality = "zero_assumed"
            else:
                quality = "complete"
            daily.append({
                "dataset_id": "cafe_dirty_synthetic",
                "source_file": "dirty_cafe_sales.csv",
                "source_entity_id": item,
                "series_id": f"CAFE:{item}",
                "entity_name": item,
                "entity_type": "cafe_item",
                "sales_date": day.isoformat(),
                "quantity_sold": quantities[key],
                "transaction_count": count,
                "quality_flag": quality,
                "data_origin": "synthetic_kaggle_cleaning",
            })
    return clean, rejected, daily, {
        "input_rows": len(rows),
        "clean_transactions": len(clean),
        "rejected_transactions": len(rejected),
        "rejection_reasons": dict(sorted(rejected_reasons.items())),
        "item_count": len(known_items),
        "daily_rows": len(daily),
        "quality_flags": dict(sorted(Counter(row["quality_flag"] for row in daily).items())),
    }


def prepare_smartrest(dishes: list[dict[str, str]], sales: list[dict[str, str]]) -> tuple[list[dict], dict]:
    names = {row["dish_id"]: row["dish_name"] for row in dishes}
    quantities: defaultdict[tuple[date, str], int] = defaultdict(int)
    counts: Counter[tuple[date, str]] = Counter()
    dates: set[date] = set()
    for row in sales:
        dish_id = row["dish_id"]
        day = parse_date(row["sales_date"])
        quantity = parse_positive_int(row["quantity_sold"])
        if dish_id not in names or day is None or quantity is None:
            raise ValueError(f"Venda SmartRest inválida: {row}")
        dates.add(day)
        quantities[(day, dish_id)] += quantity
        counts[(day, dish_id)] += 1
    if not names or not dates:
        raise ValueError("SmartRest: sem pratos ou vendas")
    daily = []
    for dish_id, name in sorted(names.items()):
        for day in all_days(min(dates), max(dates)):
            key = (day, dish_id)
            daily.append({
                "dataset_id": "smartrest_synthetic_demo",
                "source_file": "sales_history.csv",
                "source_entity_id": dish_id,
                "series_id": f"SMARTREST:{dish_id}",
                "entity_name": name,
                "entity_type": "smartrest_dish",
                "sales_date": day.isoformat(),
                "quantity_sold": quantities[key],
                "transaction_count": counts[key],
                "quality_flag": "complete" if counts[key] else "zero_assumed",
                "data_origin": "synthetic_demo",
            })
    return daily, {
        "input_rows": len(sales),
        "dish_count": len(names),
        "daily_rows": len(daily),
        "quality_flags": dict(sorted(Counter(row["quality_flag"] for row in daily).items())),
    }


def prepare_all(cafe_path: Path, smartrest_dir: Path, output_dir: Path) -> dict:
    cafe_rows = read_csv(cafe_path, CAFE_COLUMNS)
    dishes = read_csv(smartrest_dir / "dishes.csv", ("dish_id", "dish_name"))
    sales = read_csv(smartrest_dir / "sales_history.csv", ("sales_date", "dish_id", "quantity_sold"))
    clean, rejected, cafe_daily, cafe_report = prepare_cafe(cafe_rows)
    smartrest_daily, smartrest_report = prepare_smartrest(dishes, sales)
    combined = sorted(cafe_daily + smartrest_daily,
                      key=lambda row: (row["dataset_id"], row["series_id"], row["sales_date"]))
    write_csv(output_dir / "cafe_transactions_clean.csv", CLEAN_FIELDS, clean)
    write_csv(output_dir / "cafe_rejected.csv", REJECTED_FIELDS, rejected)
    write_csv(output_dir / "cafe_daily.csv", DAILY_FIELDS, cafe_daily)
    write_csv(output_dir / "smartrest_daily.csv", DAILY_FIELDS, smartrest_daily)
    write_csv(output_dir / "sales_daily_combined.csv", DAILY_FIELDS, combined)
    return {
        "schema_version": 1,
        "input_sha256": {
            "dirty_cafe_sales.csv": file_hash(cafe_path),
            "dishes.csv": file_hash(smartrest_dir / "dishes.csv"),
            "sales_history.csv": file_hash(smartrest_dir / "sales_history.csv"),
        },
        "cafe": cafe_report,
        "smartrest": smartrest_report,
        "combined_daily_rows": len(combined),
        "assumptions": [
            "As fontes são sintéticas e têm identificadores e períodos separados.",
            "Não foi criada equivalência entre produtos do café e pratos SmartRest.",
            "Linhas do café sem produto, quantidade ou data válidos são excluídas, sem imputação.",
            "Dias sem linha válida são preenchidos com zero e assinalados como zero_assumed.",
            "Dias afetados por transações sujas são assinalados como partial.",
            "Preço, método de pagamento e localização não determinam a quantidade vendida.",
        ],
    }
