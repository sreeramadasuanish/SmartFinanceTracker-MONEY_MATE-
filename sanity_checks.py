"""Sanity checks for the SmartFinanceTracker classifier evaluation.

Run from the same folder as evaluate.py, with the same --source files:

    python sanity_checks.py --source data/personal_transactions.csv --source data/0000.parquet

It answers: what is in each source, what happened to amount/date, is the
score inflated by near-duplicate descriptions, and does the score collapse
when the labels are shuffled (it must).
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import sparse
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedGroupKFold

from features import prepare_features
from preprocess import normalize_description
from train import build_model
from training_data import load_training_data


def load_sources(paths: list[Path]) -> pd.DataFrame:
    frames = []
    for path in paths:
        frame = load_training_data([path]).copy()
        frame["source"] = path.name
        frames.append(frame)
    return pd.concat(frames, ignore_index=True)


def describe_sources(data: pd.DataFrame) -> None:
    print("=== 1. What is in each source ===")
    for name, part in data.groupby("source"):
        amount = pd.to_numeric(part["amount"], errors="coerce")
        dates = pd.to_datetime(part["date"], errors="coerce")
        print(f"\n[{name}] rows={len(part):,}")
        print(
            f"  amount: unique={amount.nunique():,}  min={amount.min():.2f}  "
            f"median={amount.median():.2f}  max={amount.max():.2f}"
        )
        print(f"  date:   unique={dates.nunique():,}  range={dates.min()} -> {dates.max()}")
        if amount.nunique() <= 3 or dates.nunique() <= 3:
            print("  NOTE: amount or date is (almost) constant here, so it was filled in,"
                  " not real. Say so in the paper.")
        print("  categories:")
        print(part["category"].value_counts().to_string())


def split(data: pd.DataFrame, seed: int = 42):
    labels = data["category"].astype(str)
    groups = data["description"].astype(str).map(normalize_description)
    outer = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=seed)
    train, test = next(outer.split(data, labels, groups))
    return train, test, groups


def near_duplicate_rate(train_text: pd.Series, test_text: pd.Series, thresholds=(0.85, 0.95)):
    """Best token-set Jaccard of every test description against all train descriptions."""
    train_unique = pd.Series(train_text.unique())
    vectorizer = CountVectorizer(binary=True, token_pattern=r"<[^>]+>|[a-z0-9]+")
    train_matrix = vectorizer.fit_transform(train_unique).astype(np.float32).tocsr()
    test_matrix = vectorizer.transform(test_text).astype(np.float32).tocsr()
    train_sizes = np.asarray(train_matrix.sum(axis=1)).ravel()
    test_sizes = np.asarray(test_matrix.sum(axis=1)).ravel()
    best = np.zeros(test_matrix.shape[0], dtype=np.float32)
    for start in range(0, test_matrix.shape[0], 500):
        stop = min(start + 500, test_matrix.shape[0])
        inter = (test_matrix[start:stop] @ train_matrix.T).toarray()
        union = test_sizes[start:stop, None] + train_sizes[None, :] - inter
        union[union == 0] = 1
        best[start:stop] = (inter / union).max(axis=1)
    return best


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, action="append", required=True)
    args = parser.parse_args()

    data = load_sources(args.source)
    describe_sources(data)

    train, test, groups = split(data)
    labels = data["category"].astype(str)
    features = prepare_features(data)
    model = build_model(random_state=42)
    model.fit(features.iloc[train], labels.iloc[train])
    predictions = model.predict(features.iloc[test])
    actual = labels.iloc[test].to_numpy()
    correct = predictions == actual

    print("\n=== 2. Accuracy per source (same grouped held-out split) ===")
    test_sources = data["source"].iloc[test].to_numpy()
    for name in sorted(set(test_sources)):
        mask = test_sources == name
        print(f"{name}: rows={mask.sum():,}  accuracy={correct[mask].mean():.4f}  "
              f"macro_f1={f1_score(actual[mask], predictions[mask], average='macro', zero_division=0):.4f}")
    print(f"ALL: accuracy={correct.mean():.4f}")

    majority = labels.iloc[train].value_counts().idxmax()
    print(f"\n=== 3. Baseline: always predict '{majority}' ===")
    print(f"accuracy={np.mean(actual == majority):.4f}")

    print("\n=== 4. Shuffled-label control (must be near chance) ===")
    rng = np.random.default_rng(0)
    shuffled = labels.iloc[train].to_numpy().copy()
    rng.shuffle(shuffled)
    control = build_model(random_state=42)
    control.fit(features.iloc[train], shuffled)
    control_accuracy = accuracy_score(actual, control.predict(features.iloc[test]))
    chance = 1.0 / labels.nunique()
    print(f"accuracy with shuffled training labels={control_accuracy:.4f} "
          f"(chance about {chance:.3f}, majority baseline {np.mean(actual == majority):.3f})")
    if control_accuracy > np.mean(actual == majority) + 0.05:
        print("WARNING: shuffled labels still score well. Something leaks. Investigate.")

    print("\n=== 5. Near-duplicate leakage (test text vs train text) ===")
    best = near_duplicate_rate(groups.iloc[train], groups.iloc[test])
    for threshold in (0.85, 0.95):
        mask = best >= threshold
        other = ~mask
        print(f"Jaccard >= {threshold}: {mask.mean() * 100:.1f}% of test rows have a near-copy in train; "
              f"accuracy there={correct[mask].mean() if mask.any() else float('nan'):.4f}, "
              f"elsewhere={correct[other].mean() if other.any() else float('nan'):.4f}")
    print("If most test rows have a near-copy in train, the high score mostly measures "
          "memorising templates. Say so in the paper.")

    print("\n=== 6. Weakest categories ===")
    per_category = (
        pd.DataFrame({"category": actual, "correct": correct})
        .groupby("category")["correct"].agg(["mean", "size"])
        .sort_values("mean")
    )
    print(per_category.head(5).to_string())


if __name__ == "__main__":
    main()