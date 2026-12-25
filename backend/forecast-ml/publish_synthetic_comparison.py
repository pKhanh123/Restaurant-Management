"""Publish the bounded SYN v1 replay to stdout. No database, network or purchases."""
from __future__ import annotations

import argparse
import hashlib
import json
from datetime import timedelta

from pathlib import Path

from evaluate import MODELS, backtest, ml_forecast
from evaluate_synthetic import load_export

PANEL_SHA = "f227eabc547826b3a172a1072858a8d3ef8445f7f023a52c32211c5fd683b211"
SNAPSHOTS_SHA = "e6743579f0165368ea7f0de7dbe23c549a44cd3cace6a9f8c5355f22c26b31b0"
NAMES = ("Gà giòn", "Gà cay", "Burger bò", "Khoai chiên", "Cơm gà", "Salad", "Combo trưa")


def digest(value):
    return hashlib.sha256(json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


def load_frozen_export(path: Path):
    dates, dishes, _, sales, snapshots, _ = load_export(path)
    def normalized(history, count):
        return [[dates[i].isoformat(), sku, history[sku][i]] for i in range(count) for sku in dishes]
    if (len(dates) != 224 or dates[-1].isoformat() != "2026-11-30" or
            dishes != tuple(f"SYN-MENU-{i}" for i in range(1, 8)) or
            digest(normalized(sales, 224)) != PANEL_SHA or
            digest([[dates[i-1].isoformat(), normalized(snapshots[i], i)] for i in sorted(snapshots)]) != SNAPSHOTS_SHA):
        raise ValueError("Not the frozen SYN v1 replay; refusing to publish")
    return dates, dishes, sales, snapshots


def export(path: Path):
    dates, dishes, sales, snapshots = load_frozen_export(path)
    n = len(dates)
    future = dates + [dates[-1] + timedelta(days=i) for i in range(1, 8)]
    baseline, rf = MODELS[1:]
    ml = ml_forecast(n, future, sales, dishes)
    rows = [r for r in backtest(dates, sales, snapshots.__getitem__, dishes)
            if r["split"] == "test" and r["model"] in (baseline, rf)]
    def wape(subset):
        return sum(abs(r["actual"] - r["predicted"]) for r in subset) / sum(r["actual"] for r in subset)
    by_model = {m: [r for r in rows if r["model"] == m] for m in (baseline, rf)}
    scores = {m: wape(rs) for m, rs in by_model.items()}
    weeks = sorted({r["origin"] for r in by_model[rf]})
    wins = sum(wape([r for r in by_model[rf] if r["origin"] == w]) <
               wape([r for r in by_model[baseline] if r["origin"] == w]) for w in weeks)
    gain = 1 - scores[rf] / scores[baseline]
    if gain >= .05:
        raise ValueError("The published v1 demonstration no longer matches the evaluated baseline decision")
    return {
        "version": "syn-shadow-v1", "source": "synthetic", "readOnly": True,
        "model": rf, "defaultModel": baseline, "historyThrough": dates[-1].isoformat(),
        "days": [d.isoformat() for d in future[n:]],
        "holdout": {"sampleCount": len(by_model[rf]), "weekCount": len(weeks),
                    "baselineWape": round(scores[baseline], 9), "randomForestWape": round(scores[rf], 9),
                    "rfWinWeeks": wins, "relativeGain": round(gain, 9), "requiredGain": .05},
        "dishes": [{"sku": sku, "name": name,
                    "baseline": [sum(sales[sku][n+h-lag] for lag in (7, 14, 21, 28))/4 for h in range(7)],
                    "randomForest": [round(ml[sku, n+h], 9) for h in range(7)]}
                   for name, sku in zip(NAMES, dishes)]
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("panel", type=Path)
    print(json.dumps(export(parser.parse_args().panel), ensure_ascii=False, indent=2, allow_nan=False))
