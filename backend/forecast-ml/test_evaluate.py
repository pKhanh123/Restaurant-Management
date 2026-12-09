import unittest
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from evaluate import DISHES, backtest, conformal_intervals, features, load_panel, ml_forecast
from evaluate_synthetic import load_export


class ForecastIntegrityTests(unittest.TestCase):
    def test_rejects_unlabeled_demo_export(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "panel.json"
            path.write_text('{"source":"local_database"}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "labeled synthetic"):
                load_export(path)

    def test_rejects_unpinned_external_csv(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "data_preprocessed.csv"
            path.write_bytes(b"changed source data")
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                load_panel(path)

    def test_future_actuals_cannot_change_a_fold_prediction(self):
        dates = [date(2026, 1, 1) + timedelta(days=index) for index in range(42)]
        sales = {dish: [5 + (index % 7) + dish_index for index in range(42)] for dish_index, dish in enumerate(DISHES)}
        original = ml_forecast(35, dates, sales)
        changed = {dish: values[:35] + [1000] * 7 for dish, values in sales.items()}
        self.assertEqual(original, ml_forecast(35, dates, changed))
        self.assertEqual(features(DISHES[0], 35, dates, sales), features(DISHES[0], 35, dates, changed))

    def test_interval_calibration_ignores_test_errors(self):
        rows = [
            {"split": "development", "model": "candidate", "dish": "CALAMARI", "horizon": 1, "actual": 10, "predicted": 9, "lower80": None, "upper80": None},
            {"split": "test", "model": "candidate", "dish": "CALAMARI", "horizon": 1, "actual": 1000, "predicted": 10, "lower80": None, "upper80": None},
        ]
        conformal_intervals(rows)
        self.assertEqual((rows[1]["lower80"], rows[1]["upper80"]), (9.0, 11.0))

    def test_backtest_uses_origin_snapshot_for_baselines(self):
        dates = [date(2026, 1, 1) + timedelta(days=index) for index in range(91)]
        sales = {dish: [10] * 91 for dish in DISHES}

        def snapshot(origin):
            history = {dish: values[:origin] for dish, values in sales.items()}
            if origin == 35:
                history[DISHES[0]][28] = 2
            return history

        rows = backtest(dates, sales, snapshot)
        row = next(row for row in rows if row["split"] == "test" and row["model"] == "previous_week"
                   and row["origin"] == dates[34].isoformat() and row["dish"] == DISHES[0] and row["horizon"] == 1)
        self.assertEqual((row["predicted"], row["actual"]), (2.0, 10))


if __name__ == "__main__":
    unittest.main()
