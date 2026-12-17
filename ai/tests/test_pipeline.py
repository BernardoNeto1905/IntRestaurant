"""Verificações dos riscos principais: exclusões, zeros e proveniência."""

from datetime import date
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from smartrest_ai.prepare import prepare_cafe, prepare_smartrest  # noqa: E402


def cafe_row(transaction_id, item, quantity, day):
    return {
        "Transaction ID": transaction_id,
        "Item": item,
        "Quantity": quantity,
        "Price Per Unit": "2.0",
        "Total Spent": "2.0",
        "Payment Method": "Cash",
        "Location": "In-store",
        "Transaction Date": day,
    }


class PreparationTests(unittest.TestCase):
    def test_bad_rows_do_not_become_sales_and_mark_affected_day(self):
        rows = [
            cafe_row("1", "Coffee", "2", "2023-01-01"),
            cafe_row("2", "Coffee", "ERROR", "2023-01-01"),
            cafe_row("3", "ERROR", "1", "2023-01-02"),
            cafe_row("4", "Tea", "1", "2023-01-03"),
            cafe_row("5", "Coffee", "3", "UNKNOWN"),
        ]
        clean, rejected, daily, report = prepare_cafe(rows)
        self.assertEqual(len(clean), 2)
        self.assertEqual(len(rejected), 3)
        self.assertEqual(report["clean_transactions"], 2)
        index = {(r["source_entity_id"], r["sales_date"]): r for r in daily}
        self.assertEqual(index[("Coffee", "2023-01-01")]["quantity_sold"], 2)
        self.assertEqual(index[("Coffee", "2023-01-01")]["quality_flag"], "partial")
        self.assertEqual(index[("Tea", "2023-01-02")]["quality_flag"], "partial")
        self.assertEqual(index[("Tea", "2023-01-01")]["quality_flag"], "zero_assumed")
        self.assertEqual(index[("Coffee", "2023-01-03")]["series_id"], "CAFE:Coffee")

    def test_smartrest_gap_is_explicit_and_has_separate_identity(self):
        dishes = [{"dish_id": "DISH070", "dish_name": "Café Expresso"}]
        sales = [
            {"sales_date": "2026-01-01", "dish_id": "DISH070", "quantity_sold": "2"},
            {"sales_date": "2026-01-03", "dish_id": "DISH070", "quantity_sold": "4"},
        ]
        daily, report = prepare_smartrest(dishes, sales)
        self.assertEqual(report["daily_rows"], 3)
        self.assertEqual(daily[1]["sales_date"], date(2026, 1, 2).isoformat())
        self.assertEqual(daily[1]["quantity_sold"], 0)
        self.assertEqual(daily[1]["quality_flag"], "zero_assumed")
        self.assertEqual(daily[1]["series_id"], "SMARTREST:DISH070")


if __name__ == "__main__":
    unittest.main()
