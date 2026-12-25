"""Publish only 8 held-out SYN weeks and previous-week replay baseline. No DB."""
from __future__ import annotations

import argparse
from collections import defaultdict
import json
from pathlib import Path

from evaluate import MODELS, backtest
from publish_synthetic_comparison import load_frozen_export


def publish(panel: Path) -> dict:
    dates, dishes, sales, snapshots = load_frozen_export(panel)
    joined = defaultdict(dict)
    for row in backtest(dates, sales, snapshots.__getitem__, dishes):
        if row["split"] != "test":
            continue
        key = row["origin"], row["date"], row["dish"]
        joined[key]["actual"] = row["actual"]
        joined[key][row["model"]] = round(row["predicted"], 9)

    weeks = defaultdict(list)
    for (origin, date, sku), row in sorted(joined.items()):
        weeks[origin].append([date, sku, row["actual"]] + [row[model] for model in MODELS])

    values = [n for sku in dishes for n in sales[sku]]
    return {
        "version": "syn-history-v1",
        "quality": {
            "historyDays": len(dates), "dishCount": len(dishes),
            "historyFrom": dates[0].isoformat(), "historyThrough": dates[-1].isoformat(),
            "netPortions": sum(values), "observedOpenDays": len(dates), "closedDays": 0, "missingDays": 0,
            "observedZeroDishDays": values.count(0), "observedDishDays": len(values), "foldCount": len(snapshots)
        },
        "weeks": [{"origin": origin, "rows": rows} for origin, rows in sorted(weeks.items())],
        "previousWeekReplay": [[float(n) for n in sales[sku][-7:]] for sku in dishes],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("panel", type=Path)
    print(json.dumps(publish(parser.parse_args().panel), ensure_ascii=False, allow_nan=False, separators=(",", ":")))
