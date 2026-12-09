"""Evaluate one ML candidate on SYN- orders with as-of snapshots per origin."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from datetime import date, timedelta
from pathlib import Path

import sklearn

from evaluate import MODELS, SEED, backtest, conformal_intervals, ml_forecast, summarize


def load_export(path: Path):
    raw = path.read_bytes()
    payload = json.loads(raw)
    if payload.get("source") != "synthetic_demo_database" or payload.get("marker") != "SYNTHETIC_FORECAST_DEMO_v1":
        raise ValueError("Only the labeled synthetic forecast export is accepted")
    dates = [date.fromisoformat(value) for value in payload["dates"]]
    if len(dates) < 91 or any(next_day - day != timedelta(days=1) for day, next_day in zip(dates, dates[1:])):
        raise ValueError("Synthetic calendar must be complete and consecutive")
    menu_ids = {menu["id"]: menu["sku"] for menu in payload["dishes"]}
    dishes = tuple(menu_ids.values())
    if len(dishes) != 7 or len(set(dishes)) != 7 or any(not sku.startswith("SYN-MENU-") for sku in dishes):
        raise ValueError("Expected seven labeled synthetic dishes")

    def panel(rows: list[dict], allowed_dates: list[date]) -> dict[str, list[int]]:
        allowed = {value.isoformat(): index for index, value in enumerate(allowed_dates)}
        result = {sku: [None] * len(allowed_dates) for sku in dishes}
        for row in rows:
            day = row["date"]
            sku = menu_ids.get(row["menuItemId"])
            amount = row["quantity"]
            if day not in allowed or sku is None or type(amount) is not int or amount < 0:
                raise ValueError("Invalid synthetic panel row")
            index = allowed[day]
            if result[sku][index] is not None:
                raise ValueError("Duplicate synthetic panel row")
            result[sku][index] = amount
        if any(value is None for values in result.values() for value in values):
            raise ValueError("Incomplete synthetic panel")
        return result

    sales = panel(payload["finalPanel"], dates)
    snapshots = {}
    for snapshot in payload["snapshots"]:
        origin = date.fromisoformat(snapshot["origin"])
        if origin not in dates:
            raise ValueError("Snapshot origin is outside the calendar")
        index = dates.index(origin) + 1
        if index in snapshots:
            raise ValueError("Duplicate synthetic snapshot origin")
        snapshots[index] = panel(snapshot["rows"], dates[:index])
    test_start = len(dates) - 56
    expected = set(range(28, test_start - 6, 7)) | set(range(test_start, len(dates), 7))
    if set(snapshots) != expected:
        raise ValueError("Synthetic export is missing one or more fold snapshots")
    return dates, dishes, menu_ids, sales, snapshots, hashlib.sha256(raw).hexdigest()


def evaluate_synthetic(path: Path, predictions_out: Path | None = None) -> dict:
    dates, dishes, menu_ids, sales, snapshots, sha256 = load_export(path)
    rows = backtest(dates, sales, snapshots.__getitem__, dishes)
    conformal_intervals(rows)
    reports = {model: {
        split: summarize([row for row in rows if row["model"] == model and row["split"] == split], dishes)
        for split in ("development", "test")
    } for model in MODELS}
    best_baseline = min(MODELS[:2], key=lambda model: reports[model]["test"]["wape"])
    ml_passes = reports[MODELS[2]]["test"]["wape"] < reports[best_baseline]["test"]["wape"]
    selected = MODELS[2] if ml_passes else min(MODELS[:2], key=lambda model: reports[model]["development"]["wape"])
    future_dates = dates + [dates[-1] + timedelta(days=offset) for offset in range(1, 8)]
    future_ml = ml_forecast(len(dates), future_dates, sales, dishes)
    id_by_sku = {sku: item_id for item_id, sku in menu_ids.items()}
    forecast = []
    for index in range(len(dates), len(dates) + 7):
        for dish in dishes:
            baseline = {
                "previous_week": float(sales[dish][index - 7]),
                "four_week_mean": sum(sales[dish][index - offset] for offset in (7, 14, 21, 28)) / 4.0,
            }
            forecast.append({"date": future_dates[index].isoformat(), "menuItemId": id_by_sku[dish],
                             "sku": dish, "portions": future_ml[(dish, index)] if selected == MODELS[2] else baseline[selected]})
    if predictions_out is not None:
        predictions_out.parent.mkdir(parents=True, exist_ok=True)
        with predictions_out.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=rows[0].keys())
            writer.writeheader()
            writer.writerows(rows)
    return {
        "source": "synthetic_demo_database", "marker": "SYNTHETIC_FORECAST_DEMO_v1",
        "exportSha256": sha256, "datasetDays": len(dates), "dishes": dishes,
        "developmentFolds": len({row["origin"] for row in rows if row["split"] == "development"}),
        "testFolds": len({row["origin"] for row in rows if row["split"] == "test"}),
        "mlCandidate": {"name": MODELS[2], "scikitLearn": sklearn.__version__, "randomState": SEED},
        "reports": reports, "bestBaselineOnTest": best_baseline, "mlPassesSyntheticTestGate": ml_passes,
        "selectedForDemo": selected, "forecast": forecast,
        "limitation": "Only simulated SYN- orders. This cannot validate real restaurant accuracy or activate ML in production.",
        "predictionsFile": str(predictions_out) if predictions_out else None,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    parser.add_argument("--predictions-out", type=Path)
    args = parser.parse_args()
    print(json.dumps(evaluate_synthetic(args.export, args.predictions_out), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
