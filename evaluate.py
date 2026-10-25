"""Evaluate transaction classification and confidence calibration on grouped data."""

from __future__ import annotations

import argparse
from collections import Counter
import inspect
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import GroupKFold, StratifiedGroupKFold

from features import MERCHANT_HINT_PATTERN, prepare_features
from preprocess import normalize_description, normalize_payee
from router import known_merchant_category
from train import build_model, build_upi_model
from training_data import load_labeled_upi_csv, load_training_data

APP_CATEGORIES = np.array([
    "Bills", "Entertainment", "Food & Dining", "Health", "Other",
    "Shopping", "Transfer", "Transport",
])


def grouped_train_calibration_test_indices(
    transactions: pd.DataFrame,
    labels: pd.Series,
    random_state: int = 42,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Return disjoint train, calibration, and test rows grouped by description."""
    groups = transactions["description"].astype(str).map(normalize_description)
    outer = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=random_state)
    development, test = next(outer.split(transactions, labels, groups))

    development_rows = transactions.iloc[development]
    development_labels = labels.iloc[development]
    development_groups = groups.iloc[development]
    inner = StratifiedGroupKFold(n_splits=4, shuffle=True, random_state=random_state + 1)
    train_local, calibration_local = next(
        inner.split(development_rows, development_labels, development_groups)
    )
    return development[train_local], development[calibration_local], test


def expected_calibration_error(
    probabilities: np.ndarray,
    correct: np.ndarray,
    n_bins: int = 15,
) -> float:
    """Compute top-label expected calibration error with equal-width bins."""
    confidence = probabilities.max(axis=1)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    error = 0.0
    for index in range(n_bins):
        in_bin = (confidence >= edges[index]) & (
            confidence <= edges[index + 1]
            if index == n_bins - 1
            else confidence < edges[index + 1]
        )
        if in_bin.any():
            error += float(in_bin.mean()) * abs(
                float(confidence[in_bin].mean()) - float(correct[in_bin].mean())
            )
    return error


def summarize(
    probabilities: np.ndarray,
    labels: pd.Series,
    classes: np.ndarray,
    metric_classes: np.ndarray | None = None,
) -> dict[str, Any]:
    """Summarize classification, calibration, and confidence-routing results."""
    predicted_indices = probabilities.argmax(axis=1)
    predictions = classes[predicted_indices]
    actual = labels.astype(str).to_numpy()
    correct = predictions == actual
    confidence = probabilities.max(axis=1)
    routing = {
        "auto (>=0.85)": confidence >= 0.85,
        "soft (0.70-0.85)": (confidence >= 0.70) & (confidence < 0.85),
        "unverified (<0.70)": confidence < 0.70,
    }
    return {
        "accuracy": float(accuracy_score(actual, predictions)),
        "macro_f1": float(f1_score(actual, predictions, labels=metric_classes if metric_classes is not None else classes, average="macro", zero_division=0)),
        "ece": expected_calibration_error(probabilities, correct),
        "routing": {
            name: {
                "share": float(mask.mean()),
                "accuracy": float(correct[mask].mean()) if mask.any() else float("nan"),
            }
            for name, mask in routing.items()
        },
    }


def print_results(before: dict[str, Any], after: dict[str, Any], test_count: int) -> None:
    print(f"Held-out rows: {test_count:,} (normalized descriptions grouped; 15 ECE bins)")
    print("\nOverall metrics")
    print("Stage       Accuracy    Macro F1    ECE")
    for name, result in (("Before", before), ("After", after)):
        print(
            f"{name:<11} {result['accuracy']:.4f}      "
            f"{result['macro_f1']:.4f}      {result['ece']:.4f}"
        )

    print("\nRouting tier       Before share  Before accuracy  After share  After accuracy")
    for tier in before["routing"]:
        prior = before["routing"][tier]
        calibrated = after["routing"][tier]
        print(
            f"{tier:<19} {prior['share'] * 100:>6.2f}%       "
            f"{prior['accuracy'] * 100:>6.2f}%          "
            f"{calibrated['share'] * 100:>6.2f}%       "
            f"{calibrated['accuracy'] * 100:>6.2f}%"
        )


def evaluate(transactions: pd.DataFrame) -> tuple[dict[str, Any], dict[str, Any], int]:
    labels = transactions["category"].astype(str)
    train_indices, calibration_indices, test_indices = grouped_train_calibration_test_indices(
        transactions, labels
    )
    features = prepare_features(transactions)
    model = build_model(random_state=42)
    model.fit(features.iloc[train_indices], labels.iloc[train_indices])

    test_features = features.iloc[test_indices]
    test_labels = labels.iloc[test_indices]
    before_probabilities = model.predict_proba(test_features)

    # Calibrate only on a separate group-disjoint calibration set. Compatibility
    # covers sklearn versions before FrozenEstimator was introduced.
    try:
        from sklearn.frozen import FrozenEstimator
    except ImportError:
        calibrated_model = CalibratedClassifierCV(
            estimator=model,
            method="sigmoid",
            cv="prefit",
        )
    else:
        calibrated_model = CalibratedClassifierCV(
            estimator=FrozenEstimator(model),
            method="sigmoid",
        )
    calibrated_model.fit(features.iloc[calibration_indices], labels.iloc[calibration_indices])
    after_probabilities = calibrated_model.predict_proba(test_features)

    before = summarize(before_probabilities, test_labels, model.classes_)
    after = summarize(after_probabilities, test_labels, model.classes_)
    return before, after, len(test_indices)


def ablation(transactions: pd.DataFrame) -> tuple[dict[str, Any], dict[str, Any]]:
    """Compare paired grouped holdout results with and without merchant hints."""
    labels = transactions["category"].astype(str)
    train_indices, _, test_indices = grouped_train_calibration_test_indices(transactions, labels)
    results = []
    for include_hint in (True, False):
        features = prepare_features(transactions, include_merchant_hint=include_hint)
        model = build_model(random_state=42)
        model.fit(features.iloc[train_indices], labels.iloc[train_indices])
        probabilities = model.predict_proba(features.iloc[test_indices])
        results.append(summarize(probabilities, labels.iloc[test_indices], model.classes_))
    return results[0], results[1]


def unseen_merchant_evaluation(transactions: pd.DataFrame) -> tuple[dict[str, Any] | None, int, list[str]]:
    """Hold out recognized merchant names entirely and mask their category hints."""
    normalized = transactions["description"].astype(str).map(normalize_description)
    merchants = normalized.str.extract(MERCHANT_HINT_PATTERN, expand=False)
    # Only hold out distinct merchant names represented in the source. Generic
    # tokens (e.g. "store", "cafe") are omitted because they are not merchant IDs.
    generic = {"store", "cafe", "restaurant", "family", "rent", "pharmacy", "hospital", "electricity", "gas", "cinema"}
    counts = merchants.dropna().value_counts()
    candidates = [name for name, count in counts.items() if name not in generic and count >= 10]
    if len(candidates) < 2:
        return None, 0, []
    held_out = sorted(candidates, key=lambda name: (sum(map(ord, name)) * 7919) % 104729)[: max(1, round(len(candidates) * 0.25))]
    test_mask = merchants.isin(held_out)
    train_mask = ~test_mask
    if test_mask.sum() == 0 or transactions.loc[train_mask, "category"].nunique() < 2:
        return None, int(test_mask.sum()), held_out
    # Avoid the hint lookup leaking the answer for deliberately held-out names.
    features = prepare_features(transactions, include_merchant_hint=False)
    model = build_model(random_state=42)
    labels = transactions["category"].astype(str)
    model.fit(features.loc[train_mask], labels.loc[train_mask])
    probabilities = model.predict_proba(features.loc[test_mask])
    return summarize(probabilities, labels.loc[test_mask], model.classes_), int(test_mask.sum()), held_out


def load_handwritten_csv(path: Path) -> pd.DataFrame:
    """Load an independently labeled narration CSV (description/category required)."""
    frame = pd.read_csv(path)
    lookup = {str(column).strip().casefold(): column for column in frame.columns}
    description_column = next((lookup[key] for key in ("description", "narration", "transaction description") if key in lookup), None)
    category_column = next((lookup[key] for key in ("category", "label") if key in lookup), None)
    if description_column is None or category_column is None:
        raise ValueError("Handwritten CSV needs description (or narration) and category columns")
    output = pd.DataFrame({"description": frame[description_column].astype(str).str.strip(), "category": frame[category_column].astype(str).str.strip()})
    output["amount"] = pd.to_numeric(frame[lookup["amount"]], errors="coerce").abs() if "amount" in lookup else 1000.0
    output["date"] = pd.to_datetime(frame[lookup["date"]], errors="coerce") if "date" in lookup else pd.Timestamp("2025-01-15")
    output = output.dropna(subset=["category"])
    output = output[output["description"].str.len().between(1, 500)].reset_index(drop=True)
    return output


def handwritten_evaluation(training: pd.DataFrame, labeled: pd.DataFrame) -> tuple[dict[str, Any], dict[str, Any]]:
    """Evaluate paired models on an independent manually labeled set."""
    results = []
    labels = training["category"].astype(str)
    target = labeled["category"].astype(str)
    for include_hint in (True, False):
        train_features = prepare_features(training, include_merchant_hint=include_hint)
        test_features = prepare_features(labeled, include_merchant_hint=include_hint)
        model = build_model(random_state=42)
        model.fit(train_features, labels)
        results.append(summarize(model.predict_proba(test_features), target, model.classes_))
    return results[0], results[1]


def print_ablation(title: str, with_hint: dict[str, Any], without_hint: dict[str, Any], count: int) -> None:
    print(f"\n{title} ({count:,} rows)")
    print("Model          Accuracy    Macro F1    ECE")
    for name, result in (("With hint", with_hint), ("No hint", without_hint)):
        print(f"{name:<14} {result['accuracy']:.4f}      {result['macro_f1']:.4f}      {result['ece']:.4f}")


def split_upi_training_rows(training: pd.DataFrame, seed: int = 42) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Make disjoint partitions from upi_train, retaining sparse classes in fit."""
    rng = np.random.default_rng(seed)
    fit_indices: list[int] = []
    validation_indices: list[int] = []
    calibration_indices: list[int] = []
    counts = training["category"].value_counts()
    for _, category_rows in training.groupby("category", sort=True):
        indices = category_rows.index.to_numpy().copy()
        rng.shuffle(indices)
        if len(indices) >= 3:
            n_validation = max(1, int(round(len(indices) * 0.20)))
            n_calibration = max(1, int(round(len(indices) * 0.20)))
            while n_validation + n_calibration >= len(indices):
                if n_validation >= n_calibration and n_validation > 1:
                    n_validation -= 1
                elif n_calibration > 1:
                    n_calibration -= 1
                else:
                    break
        elif len(indices) == 2:
            # Keep one example in model fitting and use the other for validation.
            # Calibration will skip this class because it has no held-out example.
            n_validation, n_calibration = 1, 0
        else:
            # One-row classes remain in fitting; do not pretend they support a
            # separate validation or calibration estimate.
            n_validation, n_calibration = 0, 0
        validation_indices.extend(indices[:n_validation])
        calibration_indices.extend(indices[n_validation:n_validation + n_calibration])
        fit_indices.extend(indices[n_validation + n_calibration:])
    return (
        np.asarray(sorted(fit_indices), dtype=int),
        np.asarray(sorted(validation_indices), dtype=int),
        np.asarray(sorted(calibration_indices), dtype=int),
    )


def repeated_upi_rows(training: pd.DataFrame, indices: np.ndarray, repetitions: int) -> pd.DataFrame:
    selected = training.iloc[indices].drop(columns=["source_app"], errors="ignore")
    return pd.concat([selected] * repetitions, ignore_index=True)


def fit_experiment_model(
    public: pd.DataFrame,
    upi_training: pd.DataFrame,
    indices: np.ndarray,
    repetitions: int,
    model_name: str,
    *,
    enhanced_features: bool,
    calibrated_svc: bool = True,
):
    real_rows = repeated_upi_rows(upi_training, indices, repetitions)
    combined = pd.concat([public, real_rows], ignore_index=True)
    features = prepare_features(combined, include_upi_features=enhanced_features)
    model = build_upi_model(
        model_name,
        calibrated_svc=calibrated_svc,
        include_upi_features=enhanced_features,
    )
    model.fit(features, combined["category"].astype(str))
    return model


def predict_experiment(model, rows: pd.DataFrame, *, enhanced_features: bool) -> tuple[np.ndarray, np.ndarray]:
    features = prepare_features(rows, include_upi_features=enhanced_features)
    if hasattr(model, "predict_proba"):
        probabilities = model.predict_proba(features)
    else:
        # LinearSVC has margins rather than probabilities. Softmax margins are
        # used only for its explicitly labeled pre-calibration ECE report.
        scores = np.asarray(model.decision_function(features))
        if scores.ndim == 1:
            scores = np.column_stack([-scores, scores])
        scores = scores - scores.max(axis=1, keepdims=True)
        probabilities = np.exp(scores)
        probabilities /= probabilities.sum(axis=1, keepdims=True)
    return probabilities, model.classes_


def upi_metrics(probabilities: np.ndarray, classes: np.ndarray, rows: pd.DataFrame) -> dict[str, Any]:
    return summarize(probabilities, rows["category"].astype(str), classes, metric_classes=APP_CATEGORIES)


def validation_report(model, rows: pd.DataFrame, *, enhanced_features: bool) -> dict[str, Any]:
    probabilities, classes = predict_experiment(model, rows, enhanced_features=enhanced_features)
    return upi_metrics(probabilities, classes, rows)


def print_upi_metrics(
    title: str,
    result: dict[str, Any],
    actual: np.ndarray,
    predictions: np.ndarray,
    previous_predictions: np.ndarray | None,
) -> None:
    print(f"\n{title}")
    print(f"Accuracy={result['accuracy']:.4f}  Macro-F1={result['macro_f1']:.4f}  ECE={result['ece']:.4f}")
    print("Routing tier       Share     Accuracy")
    for tier, values in result["routing"].items():
        print(f"{tier:<19} {values['share'] * 100:>6.2f}%    {values['accuracy'] * 100:>6.2f}%")
    if previous_predictions is None:
        print("Wrong-to-right: n/a (first test-only baseline); right-to-wrong: n/a")
    else:
        was_wrong = previous_predictions != actual
        now_right = predictions == actual
        was_right = previous_predictions == actual
        now_wrong = predictions != actual
        print(f"Wrong-to-right: {int((was_wrong & now_right).sum())}; right-to-wrong: {int((was_right & now_wrong).sum())}")


def payee_keys(rows: pd.DataFrame) -> np.ndarray:
    """Normalize payees; empty narrations get unique keys and never match memory."""
    keys = []
    for index, description in enumerate(rows["description"].astype(str)):
        key = normalize_payee(description)
        keys.append(key if key else f"__empty_payee_row_{index}")
    return np.asarray(keys, dtype=object)


def most_common_payee_labels(rows: pd.DataFrame) -> dict[str, str]:
    """Map normalized non-empty payees to their most common observed label."""
    labels: dict[str, Counter[str]] = {}
    for description, category in zip(rows["description"].astype(str), rows["category"].astype(str)):
        key = normalize_payee(description)
        if key:
            labels.setdefault(key, Counter())[category] += 1
    # Resolve ties consistently without consulting any evaluation labels.
    return {key: sorted(counts.items(), key=lambda item: (-item[1], item[0]))[0][0]
            for key, counts in labels.items()}


def print_count_accuracy(title: str, predictions: np.ndarray, actual: np.ndarray, mask: np.ndarray) -> None:
    total = int(mask.sum())
    correct = int(((predictions == actual) & mask).sum())
    accuracy = correct / total if total else float("nan")
    print(f"  {title}: {correct}/{total} ({accuracy:.1%})" if total else f"  {title}: no rows")


def evaluate_payee_memory_baseline(
    training: pd.DataFrame,
    test: pd.DataFrame,
    model,
    *,
    enhanced_features: bool,
) -> None:
    """Append seen-payee/memory counts against the fixed selected model."""
    memory = most_common_payee_labels(training)
    probabilities, classes = predict_experiment(model, test, enhanced_features=enhanced_features)
    model_predictions = classes[probabilities.argmax(axis=1)]
    keys = payee_keys(test)
    seen = np.asarray([key in memory for key in keys], dtype=bool)
    memory_predictions = np.asarray([
        memory[key] if key in memory else model_predictions[index]
        for index, key in enumerate(keys)
    ], dtype=object)
    actual = test["category"].astype(str).to_numpy()

    print("\nPayee-memory baseline on upi_test (mode of upi_train labels; otherwise selected model)")
    print_count_accuracy("Model only, seen payee", model_predictions, actual, seen)
    print_count_accuracy("Model only, new payee", model_predictions, actual, ~seen)
    print_count_accuracy("Memory + model, seen payee", memory_predictions, actual, seen)
    print_count_accuracy("Memory + model, new payee", memory_predictions, actual, ~seen)


def wilson_interval(successes: float, n: int, z: float = 1.959963984540054) -> tuple[float, float]:
    if n <= 0:
        return float("nan"), float("nan")
    proportion = successes / n
    denominator = 1 + z * z / n
    center = (proportion + z * z / (2 * n)) / denominator
    radius = z * np.sqrt((proportion * (1 - proportion) / n) + z * z / (4 * n * n)) / denominator
    return max(0.0, float(center - radius)), min(1.0, float(center + radius))


def payee_bootstrap_interval(
    row_scores: np.ndarray,
    keys: np.ndarray,
    active: np.ndarray,
    *,
    seed: int = 2026,
    resamples: int = 1_000,
) -> tuple[float, float]:
    """Cluster-bootstrap row-averaged correctness by normalized payee."""
    active_indices = np.flatnonzero(active)
    if not len(active_indices):
        return float("nan"), float("nan")
    clusters: dict[str, list[int]] = {}
    for index in active_indices:
        clusters.setdefault(str(keys[index]), []).append(int(index))
    cluster_indices = list(clusters.values())
    rng = np.random.default_rng(seed)
    estimates = np.empty(resamples, dtype=float)
    for sample_index in range(resamples):
        selected = rng.integers(0, len(cluster_indices), size=len(cluster_indices))
        rows = [row_index for cluster_index in selected for row_index in cluster_indices[cluster_index]]
        estimates[sample_index] = float(row_scores[rows].mean())
    return tuple(np.quantile(estimates, [0.025, 0.975]).astype(float))


def print_cross_validation_summary(
    title: str,
    rows: pd.DataFrame,
    model_hits: np.ndarray,
    memory_hits: np.ndarray,
    exposures: np.ndarray,
    seen_hits_model: np.ndarray,
    seen_total: np.ndarray,
    new_hits_model: np.ndarray,
    new_total: np.ndarray,
    seen_hits_memory: np.ndarray,
    new_hits_memory: np.ndarray,
    *,
    seed: int,
) -> None:
    actual = rows["category"].astype(str).to_numpy()
    active = exposures > 0
    row_model = np.divide(model_hits, exposures, out=np.zeros_like(model_hits, dtype=float), where=active)
    row_memory = np.divide(memory_hits, exposures, out=np.zeros_like(memory_hits, dtype=float), where=active)
    row_count = int(active.sum())
    keys = payee_keys(rows)
    print(f"\n{title} — aggregate across {int(exposures[active].sum())} test predictions")
    for name, row_scores, pooled_hits in (
        ("Model only", row_model, model_hits),
        ("Memory + model", row_memory, memory_hits),
    ):
        total_predictions = int(exposures.sum())
        correct_predictions = int(pooled_hits.sum())
        low, high = wilson_interval(float(row_scores[active].sum()), row_count)
        boot_low, boot_high = payee_bootstrap_interval(
            row_scores, keys, active, seed=seed + (0 if name == "Model only" else 1)
        )
        print(f"  {name}: {correct_predictions}/{total_predictions} ({correct_predictions / total_predictions:.1%})")
        print(f"    Row-averaged 95% Wilson CI (n={row_count}): {low:.1%}–{high:.1%}")
        print(f"    Payee-bootstrap 95% CI (1,000 resamples): {boot_low:.1%}–{boot_high:.1%}")
    for group_name, group_total, group_model_hits, group_memory_hits, group_seed in (
        ("Seen payees", seen_total, seen_hits_model, seen_hits_memory, seed + 10),
        ("New payees", new_total, new_hits_model, new_hits_memory, seed + 20),
    ):
        active_group = group_total > 0
        n_group_rows = int(active_group.sum())
        pooled_total = int(group_total.sum())
        print(f"  {group_name}:")
        if not pooled_total:
            print("    no rows")
            continue
        for model_name, hits in (("Model only", group_model_hits), ("Memory + model", group_memory_hits)):
            pooled_hits = int(hits.sum())
            row_group_scores = np.divide(
                hits, group_total, out=np.zeros_like(hits, dtype=float), where=active_group
            )
            low, high = wilson_interval(float(row_group_scores[active_group].sum()), n_group_rows)
            boot_low, boot_high = payee_bootstrap_interval(
                row_group_scores, keys, active_group,
                seed=group_seed + (0 if model_name == "Model only" else 1),
            )
            print(f"    {model_name}: {pooled_hits}/{pooled_total} ({pooled_hits / pooled_total:.1%}); "
                  f"Wilson 95% CI n={n_group_rows}: {low:.1%}–{high:.1%}; "
                  f"payee-bootstrap 95% CI: {boot_low:.1%}–{boot_high:.1%}")


def fold_class_counts(rows: pd.DataFrame, indices: np.ndarray) -> str:
    return str(rows.iloc[indices]["category"].value_counts().sort_index().to_dict())


def print_fold_details(
    rows: pd.DataFrame,
    keys: np.ndarray,
    train_indices: np.ndarray,
    test_indices: np.ndarray,
    *,
    fold_label: str,
) -> None:
    train_payees = len({key for key in keys[train_indices] if not str(key).startswith("__empty_payee_row_")})
    test_payees = len({key for key in keys[test_indices] if not str(key).startswith("__empty_payee_row_")})
    print(f"  {fold_label}: train rows={len(train_indices)}, payees={train_payees}, classes={fold_class_counts(rows, train_indices)}")
    print(f"             test rows={len(test_indices)}, payees={test_payees}, classes={fold_class_counts(rows, test_indices)}")


def grouped_payee_splits(rows: pd.DataFrame, keys: np.ndarray, *, repeats: int = 5, folds: int = 5):
    """Use stratified grouped folds where class support allows; otherwise GroupKFold."""
    labels = rows["category"].astype(str).to_numpy()
    group_counts = pd.DataFrame({"category": labels, "payee": keys}).groupby("category")["payee"].nunique()
    row_counts = pd.Series(labels).value_counts()
    too_small = {
        category: {"rows": int(row_counts.get(category, 0)), "payees": int(group_counts.get(category, 0))}
        for category in row_counts.index
        if row_counts[category] < folds or group_counts.get(category, 0) < folds
    }
    stratified = not too_small
    if stratified:
        print("Protocol A splitter: StratifiedGroupKFold (class support is sufficient).")
    else:
        print(f"Protocol A splitter: GroupKFold fallback (class support below {folds} rows/payees: {too_small}).")

    for repeat in range(repeats):
        if stratified:
            splitter = StratifiedGroupKFold(n_splits=folds, shuffle=True, random_state=42 + repeat)
            split_iterator = splitter.split(np.zeros(len(rows)), labels, keys)
        elif "shuffle" in inspect.signature(GroupKFold).parameters:
            splitter = GroupKFold(n_splits=folds, shuffle=True, random_state=42 + repeat)
            split_iterator = splitter.split(np.zeros(len(rows)), labels, keys)
        else:
            # Compatibility with older sklearn: randomize group names so ties
            # in GroupKFold assignment differ across repeats without splitting a payee.
            unique_keys = np.unique(keys)
            shuffled = np.random.default_rng(42 + repeat).permutation(unique_keys)
            mapping = {key: f"group-{index:08d}" for index, key in enumerate(shuffled)}
            randomized_keys = np.asarray([mapping[key] for key in keys], dtype=object)
            splitter = GroupKFold(n_splits=folds)
            split_iterator = splitter.split(np.zeros(len(rows)), labels, randomized_keys)
        for fold, (train_indices, test_indices) in enumerate(split_iterator, start=1):
            yield repeat + 1, fold, train_indices, test_indices


def fit_fixed_cv_model(public: pd.DataFrame, training_rows: pd.DataFrame):
    """Fit the already-selected LR + enhanced UPI features, with fold-local N=20 repeats."""
    return fit_experiment_model(
        public,
        training_rows,
        np.arange(len(training_rows), dtype=int),
        repetitions=20,
        model_name="logistic_regression",
        enhanced_features=True,
    )


def evaluate_repeated_payee_cv(public: pd.DataFrame, upi_training: pd.DataFrame, upi_test: pd.DataFrame) -> None:
    """Run grouped 5x5 CV and one chronological 70/30 train/test evaluation."""
    rows = pd.concat([upi_training, upi_test], ignore_index=True).reset_index(drop=True)
    keys = payee_keys(rows)
    print("\nRepeated cross-validation on all real UPI rows")
    print(f"Rows={len(rows)}, normalized payees={len({key for key in keys if not str(key).startswith('__empty_payee_row_')})}; fixed model=Logistic Regression, enhanced UPI features, N=20.")

    # Protocol A: payees stay entirely on one side of each fold.
    model_hits = np.zeros(len(rows), dtype=int)
    memory_hits = np.zeros(len(rows), dtype=int)
    exposures = np.zeros(len(rows), dtype=int)
    seen_hits_model = np.zeros(len(rows), dtype=int)
    seen_total = np.zeros(len(rows), dtype=int)
    new_hits_model = np.zeros(len(rows), dtype=int)
    new_total = np.zeros(len(rows), dtype=int)
    seen_hits_memory = np.zeros(len(rows), dtype=int)
    new_hits_memory = np.zeros(len(rows), dtype=int)
    grouped_keys = keys.copy()
    for repeat, fold, train_idx, test_idx in grouped_payee_splits(rows, keys, repeats=5, folds=5):
        fold_label = f"Repeat {repeat}/5 fold {fold}/5"
        print_fold_details(rows, grouped_keys, train_idx, test_idx, fold_label=fold_label)
        train_rows = rows.iloc[train_idx].reset_index(drop=True)
        test_rows = rows.iloc[test_idx].reset_index(drop=True)
        model = fit_fixed_cv_model(public, train_rows)
        probabilities, classes = predict_experiment(model, test_rows, enhanced_features=True)
        model_predictions = classes[probabilities.argmax(axis=1)]
        memory = most_common_payee_labels(train_rows)
        test_keys = payee_keys(test_rows)
        memory_predictions = np.asarray([
            memory[key] if key in memory else model_predictions[index]
            for index, key in enumerate(test_keys)
        ], dtype=object)
        actual = test_rows["category"].astype(str).to_numpy()
        seen = np.asarray([key in memory for key in test_keys], dtype=bool)
        for local, global_index in enumerate(test_idx):
            exposures[global_index] += 1
            model_ok = int(model_predictions[local] == actual[local])
            memory_ok = int(memory_predictions[local] == actual[local])
            model_hits[global_index] += model_ok
            memory_hits[global_index] += memory_ok
            if seen[local]:
                seen_total[global_index] += 1
                seen_hits_model[global_index] += model_ok
                seen_hits_memory[global_index] += memory_ok
            else:
                new_total[global_index] += 1
                new_hits_model[global_index] += model_ok
                new_hits_memory[global_index] += memory_ok
    print_cross_validation_summary(
        "Protocol A — payee-grouped repeated CV (new payees)", rows,
        model_hits, memory_hits, exposures,
        seen_hits_model, seen_total, new_hits_model, new_total,
        seen_hits_memory, new_hits_memory, seed=5100,
    )

    # Protocol B: one fixed chronological split, with no tuning on its later rows.
    ordered = rows.assign(_row_id=np.arange(len(rows))).sort_values(
        ["date", "_row_id"], kind="stable"
    ).reset_index(drop=True)
    split = int(np.floor(len(ordered) * 0.70))
    train_rows = ordered.iloc[:split].drop(columns=["_row_id"]).reset_index(drop=True)
    test_ordered = ordered.iloc[split:].reset_index(drop=True)
    test_rows = test_ordered.drop(columns=["_row_id"])
    train_keys = payee_keys(train_rows)
    test_keys = payee_keys(test_rows)
    memory = most_common_payee_labels(train_rows)
    print("\nProtocol B splitter: one time-ordered 70/30 split.")
    print(f"  Train rows={len(train_rows)}, payees={len({key for key in train_keys if not str(key).startswith('__empty_payee_row_')})}, classes={train_rows['category'].value_counts().sort_index().to_dict()}")
    print(f"  Test rows={len(test_rows)}, payees={len({key for key in test_keys if not str(key).startswith('__empty_payee_row_')})}, classes={test_rows['category'].value_counts().sort_index().to_dict()}")
    model = fit_fixed_cv_model(public, train_rows)
    probabilities, classes = predict_experiment(model, test_rows, enhanced_features=True)
    model_predictions = classes[probabilities.argmax(axis=1)]
    memory_predictions = np.asarray([
        memory[key] if key in memory else model_predictions[index]
        for index, key in enumerate(test_keys)
    ], dtype=object)
    actual = test_rows["category"].astype(str).to_numpy()
    seen = np.asarray([key in memory for key in test_keys], dtype=bool)
    model_hits = np.zeros(len(test_rows), dtype=int)
    memory_hits = np.zeros(len(test_rows), dtype=int)
    model_hits[:] = model_predictions == actual
    memory_hits[:] = memory_predictions == actual
    exposures = np.ones(len(test_rows), dtype=int)
    seen_total = seen.astype(int)
    new_total = (~seen).astype(int)
    seen_hits_model = model_hits * seen
    new_hits_model = model_hits * (~seen)
    seen_hits_memory = memory_hits * seen
    new_hits_memory = memory_hits * (~seen)
    time_rows = test_rows.reset_index(drop=True)
    print_cross_validation_summary(
        "Protocol B — chronological holdout (repeat-payee estimate)", time_rows,
        model_hits, memory_hits, exposures,
        seen_hits_model, seen_total, new_hits_model, new_total,
        seen_hits_memory, new_hits_memory, seed=6200,
    )


def choose_validation_result(results: list[tuple[str, dict[str, Any], Any]]) -> tuple[str, dict[str, Any], Any]:
    """Select by validation macro-F1, then accuracy, then lower ECE only."""
    return max(results, key=lambda item: (item[1]["macro_f1"], item[1]["accuracy"], -item[1]["ece"]))


class PartialSigmoidCalibrator:
    """Sigmoid-calibrate supported classes and preserve raw scores for sparse ones."""

    def __init__(self, estimator):
        self.estimator = estimator
        self.classes_ = estimator.classes_
        self.calibrators: dict[int, LogisticRegression] = {}

    def _scores(self, features: pd.DataFrame) -> np.ndarray:
        if hasattr(self.estimator, "predict_proba"):
            return self.estimator.predict_proba(features)
        margins = np.asarray(self.estimator.decision_function(features))
        if margins.ndim == 1:
            margins = np.column_stack([-margins, margins])
        margins -= margins.max(axis=1, keepdims=True)
        scores = np.exp(margins)
        return scores / scores.sum(axis=1, keepdims=True)

    def fit(self, features: pd.DataFrame, labels: pd.Series):
        raw = self._scores(features)
        actual = labels.astype(str).to_numpy()
        for index, category in enumerate(self.classes_):
            binary = (actual == category).astype(int)
            # Two positive and two negative held-out examples avoid fitting a
            # sigmoid from a single anecdotal row or a one-sided label set.
            if int(binary.sum()) < 2 or int((binary == 0).sum()) < 2:
                continue
            clipped = np.clip(raw[:, index], 1e-6, 1 - 1e-6)
            log_odds = np.log(clipped / (1 - clipped)).reshape(-1, 1)
            sigmoid = LogisticRegression(C=1.0, max_iter=500)
            sigmoid.fit(log_odds, binary)
            self.calibrators[index] = sigmoid
        return self

    def predict_proba(self, features: pd.DataFrame) -> np.ndarray:
        raw = self._scores(features)
        calibrated = raw.copy()
        for index, sigmoid in self.calibrators.items():
            clipped = np.clip(raw[:, index], 1e-6, 1 - 1e-6)
            log_odds = np.log(clipped / (1 - clipped)).reshape(-1, 1)
            calibrated[:, index] = sigmoid.predict_proba(log_odds)[:, 1]
        totals = calibrated.sum(axis=1, keepdims=True)
        return calibrated / np.where(totals > 0, totals, 1)


def calibrate_on_real_rows(model, calibration_rows: pd.DataFrame, *, enhanced_features: bool):
    calibration_features = prepare_features(calibration_rows, include_upi_features=enhanced_features)
    calibrator = PartialSigmoidCalibrator(model).fit(
        calibration_features, calibration_rows["category"].astype(str)
    )
    skipped = [str(category) for index, category in enumerate(model.classes_) if index not in calibrator.calibrators]
    if skipped:
        print("Sigmoid calibration left classes without enough real calibration examples unchanged: "
              + ", ".join(skipped))
    return calibrator


def load_person_disjoint_csv(path: Path) -> pd.DataFrame:
    """Load labeled UPI rows with the person identifier required for holdout."""
    source = pd.read_csv(path)
    required = {
        "row_id", "description", "category", "amount", "date",
        "source_app", "person_id", "label_source",
    }
    missing = sorted(required - {str(column).strip() for column in source.columns})
    if missing:
        raise ValueError(f"Person-disjoint CSV is missing required columns: {missing}")
    person_column = next(column for column in source.columns if str(column).strip() == "person_id")
    people = source[person_column].fillna("").astype(str).str.strip()
    if set(people) != {"P1", "P2"}:
        raise ValueError("Person-disjoint CSV must contain exactly the two people P1 and P2")
    rows = load_labeled_upi_csv(path)
    if len(rows) != len(source):
        raise ValueError("Person-disjoint CSV rows were unexpectedly dropped while loading")
    rows["person_id"] = people.to_numpy()
    return rows


def app_prediction(
    model,
    rows: pd.DataFrame,
    *,
    enhanced_features: bool,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Predict with the app's known-merchant rules before its model fallback."""
    probabilities, classes = predict_experiment(model, rows, enhanced_features=enhanced_features)
    predicted = classes[probabilities.argmax(axis=1)].astype(object)
    confidence = probabilities.max(axis=1).astype(float)
    for index, description in enumerate(rows["description"].astype(str)):
        rule_category = known_merchant_category(description)
        if rule_category is not None:
            predicted[index] = rule_category
            confidence[index] = 0.95
    return predicted, confidence, classes


def confidence_tiers(
    predicted: np.ndarray,
    confidence: np.ndarray,
    *,
    force_transfer_review: bool = True,
) -> np.ndarray:
    """Apply app routing thresholds, including its Transfer review rule."""
    tiers = np.where(
        confidence >= 0.85, "auto",
        np.where(confidence >= 0.70, "soft", "unverified"),
    )
    if force_transfer_review:
        return np.where(predicted == "Transfer", "unverified", tiers)
    return tiers


def report_count_accuracy(
    name: str,
    predictions: np.ndarray,
    actual: np.ndarray,
    seen: np.ndarray,
) -> None:
    correct = predictions == actual
    print(f"  {name}: {int(correct.sum())}/{len(actual)}")
    for label, mask in (("seen payee", seen), ("new payee", ~seen)):
        count = int(mask.sum())
        hits = int((correct & mask).sum())
        print(f"    {label}: {hits}/{count}")


def report_routing_tiers(
    name: str,
    predictions: np.ndarray,
    confidence: np.ndarray,
    actual: np.ndarray,
    tiers: np.ndarray | None = None,
) -> None:
    if tiers is None:
        tiers = confidence_tiers(predictions, confidence)
    correct = predictions == actual
    print(f"  {name}")
    print("    Tier          Rows  Correct")
    for tier in ("auto", "soft", "unverified"):
        mask = tiers == tier
        print(f"    {tier:<13} {int(mask.sum()):>4}  {int((mask & correct).sum()):>7}")


def person_disjoint_evaluation(public: pd.DataFrame, path: Path) -> None:
    """Run fixed-setting, person-held-out tests without tuning on either person."""
    all_rows = load_person_disjoint_csv(path)
    print("\nPerson-disjoint evaluation")
    print("Fixed settings: Logistic Regression (C=4, max_iter=500, balanced classes); N=20; enhanced UPI features; app merchant rules enabled.")
    print("Per-person calibration uses only a held-out calibration partition from the other person's UPI rows.")
    print(f"Loaded {len(all_rows):,} labeled rows; person counts: {all_rows['person_id'].value_counts().sort_index().to_dict()}")

    for held_person in ("P1", "P2"):
        test_rows = all_rows.loc[all_rows["person_id"] == held_person].drop(
            columns=["person_id"], errors="ignore"
        ).reset_index(drop=True)
        other_person_rows = all_rows.loc[all_rows["person_id"] != held_person].drop(
            columns=["person_id"], errors="ignore"
        ).reset_index(drop=True)
        fit_indices, validation_indices, calibration_indices = split_upi_training_rows(other_person_rows)
        model_indices = np.concatenate([fit_indices, validation_indices])
        calibration_rows = other_person_rows.iloc[calibration_indices].drop(
            columns=["source_app"], errors="ignore"
        ).reset_index(drop=True)

        # Split on real source rows first; only model-fit UPI rows are repeated.
        repeated_rows = repeated_upi_rows(other_person_rows, model_indices, 20)
        model_training_rows = pd.concat([public, repeated_rows], ignore_index=True)
        model_features = prepare_features(model_training_rows, include_upi_features=True)
        model = build_upi_model(
            "logistic_regression", include_upi_features=True, random_state=42
        )
        model.fit(model_features, model_training_rows["category"].astype(str))
        if len(calibration_rows):
            calibrated_model = calibrate_on_real_rows(
                model, calibration_rows, enhanced_features=True
            )
        else:
            calibrated_model = PartialSigmoidCalibrator(model)
            print(f"P{3 - int(held_person[1])}: no other-person calibration rows; raw model confidence retained.")

        # Memory is built only from the same non-calibration rows used to fit
        # the classifier, so neither held-out-person labels nor calibration
        # labels can enter its payee lookup.
        memory_training_rows = model_training_rows
        memory = most_common_payee_labels(memory_training_rows)
        model_predictions, model_confidence, _ = app_prediction(
            calibrated_model, test_rows, enhanced_features=True
        )
        keys = payee_keys(test_rows)
        seen = np.asarray([key in memory for key in keys], dtype=bool)
        actual = test_rows["category"].astype(str).to_numpy()
        memory_predictions = np.asarray([
            memory[key] if key in memory else model_predictions[index]
            for index, key in enumerate(keys)
        ], dtype=object)
        memory_confidence = np.where(seen, 1.0, model_confidence)
        model_tiers = confidence_tiers(model_predictions, model_confidence)
        memory_tiers = model_tiers.copy()
        memory_tiers[seen] = "auto"

        print(f"\nHeld-out person {held_person}")
        print(
            f"Training rows used to fit model: {len(model_training_rows):,} "
            f"(public={len(public):,}; other-person UPI source={len(other_person_rows):,}; "
            f"model-fit UPI source={len(model_indices):,}; repeated UPI={len(repeated_rows):,}; "
            f"calibration-only UPI={len(calibration_rows):,})"
        )
        print(f"Test rows: {len(test_rows):,}")
        print("Test rows per category:")
        print(test_rows["category"].value_counts().sort_index().to_string())
        print("Accuracy counts (correct/total):")
        report_count_accuracy("Model only", model_predictions, actual, seen)
        report_count_accuracy("Payee memory + model", memory_predictions, actual, seen)
        print("Routing tiers (rows and correct):")
        report_routing_tiers("Model only", model_predictions, model_confidence, actual, model_tiers)
        report_routing_tiers("Payee memory + model", memory_predictions, memory_confidence, actual, memory_tiers)
        for name, predictions in (
            ("Model only", model_predictions),
            ("Payee memory + model", memory_predictions),
        ):
            transfer_mask = predictions == "Transfer"
            true_transfer = actual == "Transfer"
            print(
                f"{name} predicted Transfer: {int(transfer_mask.sum())}; "
                f"true Transfer rows correct: {int((transfer_mask & true_transfer).sum())}/{int(true_transfer.sum())}"
            )

        prediction_path = Path(f"predictions_person_{held_person}.csv")
        pd.DataFrame({
            "description": test_rows["description"],
            "category": test_rows["category"],
            "predicted": memory_predictions,
            "confidence": memory_confidence,
            "tier": memory_tiers,
            "correct": memory_predictions == actual,
            "payee_seen": seen,
        }).to_csv(prediction_path, index=False)
        print(f"Saved payee-memory predictions: {prediction_path}")


def run_real_upi_workflow(
    public: pd.DataFrame,
    upi_training: pd.DataFrame,
    upi_test_path: Path,
    *,
    default_repetitions: int,
    extra_repetitions: list[int],
    predictions_path: Path,
) -> None:
    print(f"\nUPI training source rows: {len(upi_training):,}")
    print("UPI training class counts (labels read as supplied):")
    print(upi_training["category"].value_counts().sort_index().to_string())
    if "source_app" in upi_training.columns:
        print("UPI training rows by source app:")
        print(upi_training["source_app"].value_counts(dropna=False).sort_index().to_string())
    if "Transfer" not in set(upi_training["category"]):
        raise ValueError("upi_train.csv has no Transfer examples, so it cannot train the requested eighth class")

    fit_indices, validation_indices, calibration_indices = split_upi_training_rows(upi_training)
    fit_rows = upi_training.iloc[fit_indices]
    validation_rows = upi_training.iloc[validation_indices]
    calibration_rows = upi_training.iloc[calibration_indices].drop(columns=["source_app"], errors="ignore")
    print(
        f"UPI train-only partitions: model fit={len(fit_rows)}, validation={len(validation_rows)}, "
        f"calibration={len(calibration_rows)} rows"
    )

    # Step 1 baseline: public-only model; the new Transfer label is present in
    # the UPI taxonomy, but this baseline has never seen a Transfer example.
    public_features = prepare_features(public)
    public_model = build_model(random_state=42)
    public_model.fit(public_features, public["category"].astype(str))
    validation_public_features = prepare_features(validation_rows)
    public_validation_probs = public_model.predict_proba(validation_public_features)
    public_validation = summarize(
        public_validation_probs, validation_rows["category"].astype(str),
        public_model.classes_, metric_classes=APP_CATEGORIES,
    )

    # Step 2: choose the real-row repeat count on validation rows only.
    repeat_candidates = sorted(set([1, 5, 10, 40, default_repetitions, *extra_repetitions]))
    repeat_results: list[tuple[int, dict[str, Any]]] = []
    print("\nStep 2: repetition candidates (validation rows only)")
    for repetitions in repeat_candidates:
        model = fit_experiment_model(
            public, upi_training, fit_indices, repetitions, "logistic_regression",
            enhanced_features=False,
        )
        result = validation_report(model, validation_rows, enhanced_features=False)
        repeat_results.append((repetitions, result))
        print(f"N={repetitions:<3} validation accuracy={result['accuracy']:.4f} macro-F1={result['macro_f1']:.4f} ECE={result['ece']:.4f}")
    selected_repetitions, selected_repeat_result = max(
        repeat_results,
        key=lambda item: (item[1]["macro_f1"], item[1]["accuracy"], -item[1]["ece"], -abs(item[0] - default_repetitions)),
    )
    print(f"Selected N={selected_repetitions} using validation macro-F1/accuracy/ECE; default was {default_repetitions}.")

    # Step 3: compare the requested new narration features on the same split.
    step2_model = fit_experiment_model(
        public, upi_training, fit_indices, selected_repetitions, "logistic_regression",
        enhanced_features=False,
    )
    step2_validation = validation_report(step2_model, validation_rows, enhanced_features=False)
    step3_model = fit_experiment_model(
        public, upi_training, fit_indices, selected_repetitions, "logistic_regression",
        enhanced_features=True,
    )
    step3_validation = validation_report(step3_model, validation_rows, enhanced_features=True)
    print("\nStep 3: narration feature comparison (validation rows only)")
    print(f"Existing features: accuracy={step2_validation['accuracy']:.4f} macro-F1={step2_validation['macro_f1']:.4f} ECE={step2_validation['ece']:.4f}")
    print(f"UPI cleaning + flags + merchant hints: accuracy={step3_validation['accuracy']:.4f} macro-F1={step3_validation['macro_f1']:.4f} ECE={step3_validation['ece']:.4f}")
    enhanced_features = step3_validation["macro_f1"] >= step2_validation["macro_f1"]
    print(f"Feature set for model comparison selected on validation: {'enhanced UPI' if enhanced_features else 'existing'}")

    # Step 4: compare all classifiers on that same validation split/features.
    model_validation: list[tuple[str, dict[str, Any], Any]] = []
    print("\nStep 4: classifier comparison (validation rows only)")
    for model_name in ("decision_tree", "logistic_regression", "linear_svc"):
        model = fit_experiment_model(
            public, upi_training, fit_indices, selected_repetitions, model_name,
            enhanced_features=enhanced_features,
            calibrated_svc=(model_name != "linear_svc"),
        )
        validation_model = model
        if model_name == "linear_svc":
            validation_model = calibrate_on_real_rows(model, calibration_rows, enhanced_features=enhanced_features)
        result = validation_report(validation_model, validation_rows, enhanced_features=enhanced_features)
        model_validation.append((model_name, result, model))
        print(f"{model_name}: accuracy={result['accuracy']:.4f} macro-F1={result['macro_f1']:.4f} ECE={result['ece']:.4f}")
    selected_model_name, selected_model_validation, _ = choose_validation_result(model_validation)
    print(f"Selected classifier on validation only: {selected_model_name}")

    # Refit the selected model on all non-calibration UPI training rows.
    development_indices = np.concatenate([fit_indices, validation_indices])
    selected_model = fit_experiment_model(
        public, upi_training, development_indices, selected_repetitions,
        selected_model_name, enhanced_features=enhanced_features,
        calibrated_svc=(selected_model_name != "linear_svc"),
    )

    # The test file is first opened here, after N/features/model selection and
    # calibration are fixed. It is never passed into fit or calibration calls.
    calibrated_model = calibrate_on_real_rows(
        selected_model, calibration_rows, enhanced_features=enhanced_features,
    )
    upi_test = load_labeled_upi_csv(upi_test_path)
    print(f"UPI test source rows loaded for final scoring only: {len(upi_test):,}")
    print("UPI test class counts:")
    print(upi_test["category"].value_counts().sort_index().to_string())
    if "source_app" in upi_test.columns:
        print("UPI test rows by source app:")
        print(upi_test["source_app"].value_counts(dropna=False).sort_index().to_string())
    actual = upi_test["category"].astype(str).to_numpy()

    scored_steps: list[tuple[str, dict[str, Any], np.ndarray, float]] = []
    previous: np.ndarray | None = None

    # Step 1 public-only test baseline.
    baseline_probs = public_model.predict_proba(prepare_features(upi_test))
    baseline_preds = public_model.classes_[baseline_probs.argmax(axis=1)]
    baseline_metrics = summarize(baseline_probs, upi_test["category"], public_model.classes_, metric_classes=APP_CATEGORIES)
    print_upi_metrics("Step 1 - public-only baseline (no real Transfer training)", baseline_metrics, actual, baseline_preds, previous)
    scored_steps.append(("Step 1 public-only", baseline_metrics, baseline_preds, public_validation["accuracy"]))
    previous = baseline_preds

    # Step 2 legacy feature set with validation-selected N.
    step2_final = fit_experiment_model(public, upi_training, development_indices, selected_repetitions, "logistic_regression", enhanced_features=False)
    step2_probs, step2_classes = predict_experiment(step2_final, upi_test, enhanced_features=False)
    step2_preds = step2_classes[step2_probs.argmax(axis=1)]
    step2_metrics = upi_metrics(step2_probs, step2_classes, upi_test)
    print_upi_metrics(f"Step 2 - public + UPI train, N={selected_repetitions}", step2_metrics, actual, step2_preds, previous)
    scored_steps.append((f"Step 2 N={selected_repetitions}", step2_metrics, step2_preds, selected_repeat_result["accuracy"]))
    previous = step2_preds

    # Step 3 always reports enhanced features, even if validation says to keep
    # the existing feature set for the next step.
    step3_test_model = fit_experiment_model(
        public, upi_training, development_indices, selected_repetitions,
        "logistic_regression", enhanced_features=True,
    )
    step3_probs, step3_classes = predict_experiment(step3_test_model, upi_test, enhanced_features=True)
    step3_preds = step3_classes[step3_probs.argmax(axis=1)]
    step3_metrics = upi_metrics(step3_probs, step3_classes, upi_test)
    print_upi_metrics("Step 3 - enhanced UPI features", step3_metrics, actual, step3_preds, previous)
    scored_steps.append(("Step 3 enhanced features", step3_metrics, step3_preds, step3_validation["accuracy"]))
    step3_selected_preds = step3_preds if enhanced_features else step2_preds

    # Step 4 score every classifier on test, but keep selection based on validation.
    selected_validation_accuracy = selected_model_validation["accuracy"]
    selected_test_metrics: dict[str, Any] | None = None
    selected_test_preds: np.ndarray | None = None
    for model_name, validation_result, _ in model_validation:
        candidate = fit_experiment_model(
            public, upi_training, development_indices, selected_repetitions, model_name,
            enhanced_features=enhanced_features, calibrated_svc=(model_name != "linear_svc"),
        )
        if model_name == "linear_svc":
            candidate = calibrate_on_real_rows(candidate, calibration_rows, enhanced_features=enhanced_features)
        probabilities, classes = predict_experiment(candidate, upi_test, enhanced_features=enhanced_features)
        predictions = classes[probabilities.argmax(axis=1)]
        metrics = upi_metrics(probabilities, classes, upi_test)
        print_upi_metrics(f"Step 4 candidate - {model_name} (selected by validation: {model_name == selected_model_name})", metrics, actual, predictions, step3_selected_preds)
        scored_steps.append((f"Step 4 {model_name}", metrics, predictions, validation_result["accuracy"]))
        if model_name == selected_model_name:
            selected_test_metrics, selected_test_preds = metrics, predictions
    assert selected_test_metrics is not None and selected_test_preds is not None
    previous = selected_test_preds

    # Step 5 compare selected model probabilities before/after calibration.
    before_cal_probs, before_cal_classes = predict_experiment(selected_model, upi_test, enhanced_features=enhanced_features)
    before_cal_preds = before_cal_classes[before_cal_probs.argmax(axis=1)]
    before_cal_metrics = upi_metrics(before_cal_probs, before_cal_classes, upi_test)
    print_upi_metrics("Step 5 - selected model before real-row calibration", before_cal_metrics, actual, before_cal_preds, selected_test_preds)
    after_cal_probs, after_cal_classes = predict_experiment(calibrated_model, upi_test, enhanced_features=enhanced_features)
    after_cal_preds = after_cal_classes[after_cal_probs.argmax(axis=1)]
    after_cal_metrics = upi_metrics(after_cal_probs, after_cal_classes, upi_test)
    print_upi_metrics("Step 5 - after sigmoid calibration fitted on held-out upi_train rows", after_cal_metrics, actual, after_cal_preds, before_cal_preds)
    scored_steps.append(("Step 5 calibrated", after_cal_metrics, after_cal_preds, selected_validation_accuracy))

    confidence = after_cal_probs.max(axis=1)
    tiers = np.where(confidence >= 0.85, "auto", np.where(confidence >= 0.70, "soft", "unverified"))
    pd.DataFrame({
        "description": upi_test["description"],
        "category": upi_test["category"],
        "predicted": after_cal_preds,
        "confidence": confidence,
        "tier": tiers,
        "correct": after_cal_preds == actual,
    }).to_csv(predictions_path, index=False)
    print(f"Saved final hand-labeled test predictions: {predictions_path}")

    print("\nSummary (classifier/repetition/feature selection used validation only)")
    print("Step                         Validation accuracy    UPI test accuracy")
    for name, metrics, _, validation_accuracy in scored_steps:
        print(f"{name:<28} {validation_accuracy:>8.4f}               {metrics['accuracy']:.4f}")

    # Additional payee reports are appended so all prior output stays intact.
    evaluate_payee_memory_baseline(
        upi_training, upi_test, calibrated_model, enhanced_features=enhanced_features
    )
    evaluate_repeated_payee_cv(public, upi_training, upi_test)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source",
        type=Path,
        action="append",
        required=True,
        help="Kaggle CSV or India-filtered Hugging Face Parquet; repeat to combine sources",
    )
    parser.add_argument("--upi-train", type=Path, default=Path("upi_train.csv"), help="Labeled UPI rows used only for training/validation/calibration")
    parser.add_argument("--upi-test", type=Path, default=Path("upi_test.csv"), help="Labeled UPI rows opened only after training and selection are fixed")
    parser.add_argument("--upi-all", type=Path, help="Optional person-labeled UPI CSV for fixed-setting P1/P2 holdout evaluation")
    parser.add_argument("--repeat-count", type=int, default=20, help="Default UPI repetition candidate; selected using UPI validation rows only")
    parser.add_argument("--repeat-candidates", default="1,5,10,40", help="Additional comma-separated repetition candidates for validation selection")
    parser.add_argument("--predictions-output", type=Path, default=Path("handwritten_predictions.csv"))
    parser.add_argument("--handwritten-csv", type=Path, help="Independent manually labeled narration CSV with description/category columns")
    args = parser.parse_args()
    test_path = args.upi_test.resolve()
    train_path = args.upi_train.resolve()
    person_path = args.upi_all.resolve() if args.upi_all is not None else None
    if any(path.resolve() == test_path for path in args.source):
        parser.error("upi_test.csv must not be passed as a public --source")
    if any(path.resolve() == train_path for path in args.source):
        parser.error("upi_train.csv must be passed with --upi-train, not as a public --source")
    if train_path == test_path:
        parser.error("--upi-train and --upi-test must be different files")
    if person_path is not None and person_path in (
        {train_path, test_path} | {path.resolve() for path in args.source}
    ):
        parser.error("--upi-all must be a separate file, not a public source, --upi-train, or --upi-test")
    if args.handwritten_csv is not None and args.handwritten_csv.resolve() == test_path:
        parser.error("upi_test.csv must not be passed as --handwritten-csv")
    if args.repeat_count < 1:
        parser.error("--repeat-count must be at least 1")
    try:
        extra_repetitions = [int(value.strip()) for value in args.repeat_candidates.split(",") if value.strip()]
    except ValueError:
        parser.error("--repeat-candidates must be comma-separated positive integers")
    if any(value < 1 for value in extra_repetitions):
        parser.error("--repeat-candidates must contain positive integers")

    public_sources = []
    for source in args.source:
        loaded = load_training_data([source])
        print(f"Public source loaded: {source} — {len(loaded):,} labeled rows")
        public_sources.append(loaded)
    transactions = pd.concat(public_sources, ignore_index=True)
    print(f"Loaded {len(transactions):,} labeled rows")
    before, after, test_count = evaluate(transactions)
    print_results(before, after, test_count)
    # Preserve the existing public-data generalization reports verbatim.
    with_hint, without_hint = ablation(transactions)
    print_ablation("Merchant-hint ablation on grouped holdout", with_hint, without_hint, test_count)
    unseen, unseen_count, held_out = unseen_merchant_evaluation(transactions)
    if unseen is None:
        print("\nUnseen-merchant evaluation: not enough recognized merchant names in the source data")
    else:
        print(f"\nUnseen merchants ({', '.join(held_out)}; {unseen_count:,} rows; merchant hints disabled)")
        print(f"Accuracy: {unseen['accuracy']:.4f}; macro F1: {unseen['macro_f1']:.4f}; ECE: {unseen['ece']:.4f}")
    if args.handwritten_csv:
        handwritten = load_handwritten_csv(args.handwritten_csv)
        manual_with_hint, manual_without_hint = handwritten_evaluation(transactions, handwritten)
        print_ablation("Independent hand-labeled narration set", manual_with_hint, manual_without_hint, len(handwritten))
    else:
        print("\nHandwritten-set evaluation: not run; pass --handwritten-csv <labeled narrations CSV>")
    # Keep the prior public grouped evaluation above intact. If the real UPI
    # split files are absent, stop here rather than substitute another file.
    if not args.upi_train.is_file() or not args.upi_test.is_file():
        missing = [str(path) for path in (args.upi_train, args.upi_test) if not path.is_file()]
        print(f"\nReal-UPI experiment skipped; missing required file(s): {', '.join(missing)}")
        if args.upi_all is not None:
            person_disjoint_evaluation(transactions, args.upi_all)
        return
    upi_training = load_labeled_upi_csv(args.upi_train)
    run_real_upi_workflow(
        transactions,
        upi_training,
        args.upi_test,
        default_repetitions=args.repeat_count,
        extra_repetitions=extra_repetitions,
        predictions_path=args.predictions_output,
    )
    if args.upi_all is not None:
        person_disjoint_evaluation(transactions, args.upi_all)


if __name__ == "__main__":
    main()
