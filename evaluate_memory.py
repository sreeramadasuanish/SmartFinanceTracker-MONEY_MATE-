"""Replay per-user payee memory over labeled UPI rows in date order."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd

from features import prepare_features
from preprocess import normalize_payee
from train import build_model
from training_data import load_labeled_upi_csv, load_training_data


AUTO_THRESHOLD = 0.85


def metrics(rows: list[dict], prediction_key: str) -> tuple[float, float, float]:
    if not rows:
        return float("nan"), float("nan"), float("nan")
    correct = np.array([row[prediction_key] == row["category"] for row in rows], dtype=bool)
    automatic = np.array([row["automatic"] for row in rows], dtype=bool) if prediction_key == "memory_prediction" else np.array([row["model_automatic"] for row in rows], dtype=bool)
    accuracy = float(correct.mean())
    share = float(automatic.mean())
    auto_accuracy = float(correct[automatic].mean()) if automatic.any() else float("nan")
    return accuracy, share, auto_accuracy


def print_section(title: str, rows: list[dict]) -> None:
    print(f"\n{title} ({len(rows)} rows)")
    print("Approach       Accuracy  Automatic share  Auto accuracy")
    for name, key in (("Model only", "model_prediction"), ("Payee memory", "memory_prediction")):
        accuracy, share, auto_accuracy = metrics(rows, key)
        auto_text = "n/a" if np.isnan(auto_accuracy) else f"{auto_accuracy:.1%}"
        print(f"{name:<14} {accuracy:>7.1%}  {share:>14.1%}  {auto_text:>13}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public-source", action="append", type=Path,
                        help="Public model training file; repeat for CSV and Parquet")
    parser.add_argument("--upi-train", type=Path, default=Path("upi_train.csv"))
    parser.add_argument("--upi-test", type=Path, default=Path("upi_test.csv"))
    args = parser.parse_args()

    public_paths = args.public_source or [Path("personal_transactions.csv"), Path("0000.parquet")]
    # The model only sees public data. UPI labels enter the simulation one row
    # at a time, after each prediction, as a simulated user correction.
    public = load_training_data(public_paths)
    training_rows = load_labeled_upi_csv(args.upi_train)
    test_rows = load_labeled_upi_csv(args.upi_test)
    print("Rows loaded:")
    print(f"  public model training: {len(public):,}")
    print(f"  UPI replay training file: {len(training_rows):,}")
    print(f"  UPI replay test file: {len(test_rows):,}")
    print("  Model fitting uses public rows only; each UPI label is revealed after its replay prediction.")

    model_features = prepare_features(public)
    model = build_model(random_state=42)
    model.fit(model_features, public["category"].astype(str))

    train_rows = training_rows.assign(replay_split="upi_train")
    held_out_rows = test_rows.assign(replay_split="upi_test")
    stream = pd.concat([train_rows, held_out_rows], ignore_index=True)
    stream["_original_order"] = np.arange(len(stream))
    stream = stream.sort_values(["date", "_original_order"], kind="stable").reset_index(drop=True)

    remembered: dict[str, dict[str, object]] = {}
    replay: list[dict] = []
    for _, transaction in stream.iterrows():
        description = str(transaction["description"])
        category = str(transaction["category"])
        key = normalize_payee(description)
        previous = remembered.get(key) if key else None
        is_repeat = previous is not None

        features = prepare_features(pd.DataFrame([{
            "description": description,
            "amount": transaction["amount"],
            "date": transaction["date"],
        }]))
        probabilities = model.predict_proba(features)[0]
        model_index = int(probabilities.argmax())
        model_prediction = str(model.classes_[model_index])
        model_confidence = float(probabilities[model_index])
        model_auto = model_confidence >= AUTO_THRESHOLD

        if previous and int(previous["count"]) >= 2:
            memory_prediction = str(previous["category"])
            memory_source = "remembered"
            automatic = True
        elif previous:
            memory_prediction = str(previous["category"])
            memory_source = "suggested"
            automatic = False
        else:
            memory_prediction = model_prediction
            memory_source = "model"
            automatic = model_auto

        replay.append({
            "description": description,
            "category": category,
            "payee_key": key,
            "first_or_repeat": "repeat" if is_repeat else "first occurrence",
            "memory_prediction": memory_prediction,
            "memory_source": memory_source,
            "automatic": automatic,
            "model_prediction": model_prediction,
            "model_automatic": model_auto,
        })

        # Reveal the label only after this row's prediction has been recorded.
        if key:
            if key not in remembered or remembered[key]["category"] != category:
                remembered[key] = {"category": category, "count": 1}
            else:
                remembered[key]["count"] = int(remembered[key]["count"]) + 1

    print(f"\nReplay order: {len(replay)} rows sorted by date; confidence >= {AUTO_THRESHOLD:.0%} is automatic for model predictions.")
    print_section("Whole stream", replay)
    print_section("First occurrence of a payee", [row for row in replay if row["first_or_repeat"] == "first occurrence"])
    print_section("Repeated payee", [row for row in replay if row["first_or_repeat"] == "repeat"])
    print("\nMemory source counts:")
    for source in ("model", "suggested", "remembered"):
        print(f"  {source}: {sum(row['memory_source'] == source for row in replay)}")
    print("\nNote: this is a chronological feedback replay. Labels from both UPI files are applied only after their own prediction; later rows can benefit from earlier corrections.")


if __name__ == "__main__":
    main()
