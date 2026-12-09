"""One fixed global ML candidate versus two weekly baselines on external data."""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from typing import Callable

import sklearn
from sklearn.ensemble import RandomForestRegressor

DOI = "10.17632/xv5kp6mxv7.1"
LICENSE = "CC BY 4.0"
SHA256 = "eb7d66f029043e000016015666410ab0b6921d268b20c290a01b1c8949673e8b"
START = date(2015, 1, 1)
END = date(2015, 11, 7)
DISHES = ("CALAMARI", "FISCH", "GARNELEN", "HAEHNCHEN", "KOEFTE", "LAMM", "STEAK")
MODELS = ("previous_week", "four_week_mean", "random_forest_global_v1")
SEED = 20261209


def load_panel(path: Path) -> tuple[list[date], dict[str, list[int]]]:
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA256:
        raise ValueError("Mendeley CSV SHA-256 does not match the pinned version 1 file")
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")), delimiter=";")
    if reader.fieldnames is None:
        raise ValueError("Mendeley CSV is empty")
    for column in ("DEMAND_DATE", *DISHES):
        if reader.fieldnames.count(column) != 1:
            raise ValueError(f"Missing or duplicate Mendeley column: {column}")
    observed: dict[date, dict[str, int]] = {}
    for row in reader:
        if None in row or any(value is None for value in row.values()):
            raise ValueError("Malformed Mendeley CSV row")
        try:
            month, day, year = map(int, row["DEMAND_DATE"].split("."))
            current = date(year, month, day)
        except (TypeError, ValueError) as exc:
            raise ValueError("Invalid Mendeley DEMAND_DATE") from exc
        if current in observed:
            raise ValueError(f"Duplicate Mendeley date: {current}")
        amounts: dict[str, int] = {}
        for dish in DISHES:
            value = row[dish]
            if not value.isdecimal():
                raise ValueError(f"Invalid {dish} demand on {current}")
            amounts[dish] = int(value)
        observed[current] = amounts
    dates = [START + timedelta(days=offset) for offset in range((END - START).days + 1)]
    if any(day not in observed for day in dates):
        raise ValueError("Selected Mendeley window has missing calendar dates")
    return dates, {dish: [observed[day][dish] for day in dates] for dish in DISHES}


def features(dish: str, day_index: int, dates: list[date], sales: dict[str, list[int]], dishes: tuple[str, ...] = DISHES) -> list[float]:
    if day_index < 7:
        raise ValueError("Seven past days are required for ML features")
    weekday = dates[day_index].weekday()
    return [
        *[float(dish == candidate) for candidate in dishes],
        *[float(weekday == index) for index in range(7)],
        day_index / 365.0,
        float(sales[dish][day_index - 7]),
    ]


def ml_forecast(origin_index: int, dates: list[date], sales: dict[str, list[int]], dishes: tuple[str, ...] = DISHES) -> dict[tuple[str, int], float]:
    """Fit on labels before origin; future features use only the previous week."""
    if origin_index < 28 or origin_index + 7 > len(dates):
        raise ValueError("A complete 7-day fold with 28 past days is required")
    train_x = [features(dish, index, dates, sales, dishes) for index in range(7, origin_index) for dish in dishes]
    train_y = [sales[dish][index] for index in range(7, origin_index) for dish in dishes]
    model = RandomForestRegressor(
        n_estimators=100, max_depth=8, min_samples_leaf=4, random_state=SEED, n_jobs=1
    )
    model.fit(train_x, train_y)
    targets = [(dish, index) for index in range(origin_index, origin_index + 7) for dish in dishes]
    if any(index - 7 >= origin_index for _, index in targets):
        raise AssertionError("ML feature would read a target-day actual")
    predicted = model.predict([features(dish, index, dates, sales, dishes) for dish, index in targets])
    return {key: max(0.0, float(value)) for key, value in zip(targets, predicted)}


def backtest(
    dates: list[date], sales: dict[str, list[int]],
    history_at_origin: Callable[[int], dict[str, list[int]]] | None = None,
    dishes: tuple[str, ...] = DISHES,
) -> list[dict]:
    test_start = len(dates) - 56
    if test_start < 35:
        raise ValueError("At least 35 development days and 56 test days are required")
    development = range(28, test_start - 6, 7)
    test = range(test_start, len(dates), 7)
    results: list[dict] = []
    for split, origins in (("development", development), ("test", test)):
        for origin in origins:
            history = history_at_origin(origin) if history_at_origin else {dish: sales[dish][:origin] for dish in dishes}
            if any(len(history[dish]) != origin for dish in dishes):
                raise ValueError("Fold history must end exactly at its origin")
            ml = ml_forecast(origin, dates, history, dishes)
            for index in range(origin, origin + 7):
                for dish in dishes:
                    actual = sales[dish][index]
                    predictions = {
                        "previous_week": float(history[dish][index - 7]),
                        "four_week_mean": sum(history[dish][index - offset] for offset in (7, 14, 21, 28)) / 4.0,
                        "random_forest_global_v1": ml[(dish, index)],
                    }
                    for model, predicted in predictions.items():
                        results.append({
                            "split": split, "model": model, "origin": dates[origin - 1].isoformat(),
                            "date": dates[index].isoformat(), "horizon": index - origin + 1,
                            "dish": dish, "actual": actual, "predicted": predicted,
                            "lower80": None, "upper80": None,
                        })
    return results


def conformal_intervals(results: list[dict]) -> None:
    """Calibrate per model/dish/horizon on development residuals only."""
    residuals: dict[tuple[str, str, int], list[float]] = defaultdict(list)
    for row in results:
        if row["split"] == "development":
            residuals[(row["model"], row["dish"], row["horizon"])].append(abs(row["predicted"] - row["actual"]))
    for row in results:
        if row["split"] != "test":
            continue
        values = sorted(residuals[(row["model"], row["dish"], row["horizon"])])
        if not values:
            raise ValueError("No out-of-sample development residuals for interval calibration")
        rank = min(len(values), math.ceil((len(values) + 1) * 0.8)) - 1
        radius = values[rank]
        row["lower80"] = max(0.0, row["predicted"] - radius)
        row["upper80"] = row["predicted"] + radius


def summarize(rows: list[dict], dishes: tuple[str, ...] = DISHES) -> dict:
    total = sum(row["actual"] for row in rows)
    error = sum(abs(row["predicted"] - row["actual"]) for row in rows)
    under = sum(max(0.0, row["actual"] - row["predicted"]) for row in rows)
    over = sum(max(0.0, row["predicted"] - row["actual"]) for row in rows)
    covered = [row for row in rows if row["lower80"] is not None]
    return {
        "observations": len(rows), "actualPortions": total, "wape": error / total if total else None,
        "bias": over - under, "underForecast": under, "overForecast": over,
        "maeByDish": {dish: sum(abs(row["predicted"] - row["actual"]) for row in rows if row["dish"] == dish) / sum(row["dish"] == dish for row in rows) for dish in dishes},
        "maeByHorizon": {str(step): sum(abs(row["predicted"] - row["actual"]) for row in rows if row["horizon"] == step) / sum(row["horizon"] == step for row in rows) for step in range(1, 8)},
        "interval80Coverage": sum(row["lower80"] <= row["actual"] <= row["upper80"] for row in covered) / len(covered) if covered else None,
    }


def evaluate(path: Path, predictions_out: Path | None = None) -> dict:
    dates, sales = load_panel(path)
    results = backtest(dates, sales)
    conformal_intervals(results)
    reports = {model: {
        split: summarize([row for row in results if row["model"] == model and row["split"] == split])
        for split in ("development", "test")
    } for model in MODELS}
    best_baseline = min(MODELS[:2], key=lambda model: reports[model]["test"]["wape"])
    ml_passes_gate = reports[MODELS[2]]["test"]["wape"] < reports[best_baseline]["test"]["wape"]
    if predictions_out is not None:
        predictions_out.parent.mkdir(parents=True, exist_ok=True)
        with predictions_out.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=results[0].keys())
            writer.writeheader()
            writer.writerows(results)
    return {
        "source": "external_mendeley", "doi": DOI, "license": LICENSE, "sha256": SHA256,
        "datasetDays": len(dates), "dishes": DISHES, "testDays": 56,
        "developmentFolds": len({row["origin"] for row in results if row["split"] == "development"}),
        "testFolds": len({row["origin"] for row in results if row["split"] == "test"}),
        "mlCandidate": {"name": MODELS[2], "scikitLearn": sklearn.__version__, "randomState": SEED,
                        "features": "dish one-hot, weekday one-hot, day index, same weekday previous week",
                        "training": "expanding past-only window, refit at each 7-day origin"},
        "intervalCalibration": "80% symmetric finite-sample quantile of out-of-sample development residuals per model/dish/horizon; test never calibrates",
        "reports": reports, "bestBaselineOnTest": best_baseline,
        "mlPassesExternalTestGate": ml_passes_gate,
        "runtimeDecision": "Do not enable ML for Crispy Bite from external data; real sales audit and validation are required.",
        "predictionsFile": str(predictions_out) if predictions_out else None,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--predictions-out", type=Path)
    args = parser.parse_args()
    print(json.dumps(evaluate(args.csv, args.predictions_out), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
