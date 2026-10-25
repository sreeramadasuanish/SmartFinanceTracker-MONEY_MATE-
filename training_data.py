"""Load and normalize the project's external transaction training datasets."""

from __future__ import annotations

from pathlib import Path
import re

import pandas as pd


def _column(frame: pd.DataFrame, *names: str) -> str | None:
    lookup = {re.sub(r"[^a-z0-9]", "", str(name).lower()): name for name in frame.columns}
    for name in names:
        match = lookup.get(re.sub(r"[^a-z0-9]", "", name.lower()))
        if match is not None:
            return str(match)
    return None


def _category(value: object) -> str | None:
    key = re.sub(r"[^a-z]", "", str(value).lower())
    mapping = {
        "transfer": "Transfer", "persontoperson": "Transfer", "person2person": "Transfer", "p2p": "Transfer", "p2ptransfer": "Transfer",
        "fooddining": "Food & Dining", "food": "Food & Dining", "dining": "Food & Dining",
        "fooddrink": "Food & Dining", "groceries": "Food & Dining", "grocery": "Food & Dining",
        "transportation": "Transport", "transport": "Transport", "travel": "Transport", "fuel": "Transport",
        "shoppingretail": "Shopping", "shoppingpersonalcare": "Shopping", "shopping": "Shopping",
        "personalcare": "Shopping", "home": "Shopping",
        "entertainmentrecreation": "Entertainment", "entertainment": "Entertainment",
        "healthcaremedical": "Health", "healthcare": "Health", "healthfitness": "Health", "medical": "Health", "health": "Health",
        "utilitiesservices": "Bills", "billsutilities": "Bills", "utilities": "Bills", "bills": "Bills",
        "financialservices": "Other", "governmentlegal": "Other", "charitydonations": "Other",
        "other": "Other", "miscellaneous": "Other",
    }
    return mapping.get(key)


def load_huggingface_india(path: str | Path, max_per_category: int = 10_000) -> pd.DataFrame:
    """Read India/INR rows and cap each category for practical model training."""
    frame = pd.read_parquet(
        path,
        columns=["transaction_description", "category", "country", "currency"],
    )
    description = _column(frame, "transaction_description", "description")
    category = _column(frame, "category")
    country = _column(frame, "country")
    currency = _column(frame, "currency")
    if not all((description, category, country, currency)):
        raise ValueError("Hugging Face dataset must include description, category, country, and currency columns")
    frame = frame[
        frame[country].astype(str).str.strip().str.casefold().eq("india")
        & frame[currency].astype(str).str.strip().str.upper().eq("INR")
    ].copy()
    frame["category"] = frame[category].map(_category)
    frame["description"] = frame[description].astype(str).str.strip()
    frame = _finalize(frame)
    if len(frame) > max_per_category:
        samples = [
            group.sample(n=min(len(group), max_per_category), random_state=42)
            for _, group in frame.groupby("category", sort=False)
        ]
        frame = pd.concat(samples, ignore_index=True)
    return frame


def load_kaggle_personal_finance(path: str | Path) -> pd.DataFrame:
    """Normalize the Kaggle personal_transactions CSV into model columns."""
    frame = pd.read_csv(path)
    description = _column(frame, "description", "transaction description")
    note = _column(frame, "note")
    subcategory = _column(frame, "subcategory")
    category = _column(frame, "category", "subcategory")
    date = _column(frame, "date", "transaction date")
    amount = _column(frame, "amount", "transaction amount")
    if not all((description, category, date, amount)):
        raise ValueError("Kaggle CSV must include date, description/note, category, and amount columns")
    if description is not None:
        description_text = frame[description].astype(str).str.strip()
    else:
        pieces = [frame[name].fillna("").astype(str).str.strip() for name in (subcategory, note) if name]
        if not pieces:
            raise ValueError("Kaggle CSV must include a description, note, or subcategory column")
        description_text = pieces[0]
        for piece in pieces[1:]:
            description_text = description_text.str.cat(piece, sep=" ")
    output = pd.DataFrame({
        "description": description_text,
        "category": frame[category].map(_category),
        "date": pd.to_datetime(frame[date], errors="coerce", dayfirst=False),
        "amount": pd.to_numeric(frame[amount].astype(str).str.replace(r"[^0-9.\-]", "", regex=True), errors="coerce").abs(),
    })
    return _finalize(output)


def _finalize(frame: pd.DataFrame) -> pd.DataFrame:
    frame = frame.copy()
    if "date" not in frame:
        frame["date"] = pd.Timestamp("2025-01-15")
    if "amount" not in frame:
        frame["amount"] = 1000.0
    frame["date"] = pd.to_datetime(frame["date"], errors="coerce").fillna(pd.Timestamp("2025-01-15"))
    frame["amount"] = pd.to_numeric(frame["amount"], errors="coerce").fillna(1000.0).abs()
    frame = frame.dropna(subset=["category"])
    frame = frame[frame["description"].str.len().between(1, 500)]
    frame = frame[frame["category"].isin({"Food & Dining", "Transport", "Shopping", "Entertainment", "Bills", "Health", "Other", "Transfer"})]
    return frame[["description", "amount", "date", "category"]].reset_index(drop=True)


def load_labeled_upi_csv(path: str | Path) -> pd.DataFrame:
    """Load labeled UPI rows without remapping or dropping the Transfer class."""
    frame = pd.read_csv(path)
    description = _column(frame, "description", "narration", "transaction description")
    category = _column(frame, "category", "label")
    amount = _column(frame, "amount", "transaction amount")
    date = _column(frame, "date", "transaction date")
    source_app = _column(frame, "source_app", "source app", "app", "provider")
    missing = [label for label, column in (("description", description), ("category", category), ("amount", amount), ("date", date)) if column is None]
    if missing:
        raise ValueError(f"Labeled UPI CSV is missing required columns: {missing}")
    output = pd.DataFrame({
        "description": frame[description].fillna("").astype(str).str.strip(),
        "category": frame[category].fillna("").astype(str).str.strip(),
        "amount": pd.to_numeric(frame[amount], errors="coerce").abs(),
        "date": pd.to_datetime(frame[date], errors="coerce", dayfirst=True),
    })
    if source_app is not None:
        output["source_app"] = frame[source_app].fillna("").astype(str).str.strip()
    allowed = {"Food & Dining", "Transport", "Shopping", "Entertainment", "Bills", "Health", "Other", "Transfer"}
    unexpected = sorted(set(output["category"]) - allowed - {""})
    if unexpected:
        raise ValueError(f"UPI labels must already use the app's categories; found: {unexpected}")
    if output[["description", "category", "amount", "date"]].isna().any().any() or (output["description"] == "").any() or (output["category"] == "").any():
        raise ValueError("UPI CSV contains blank or invalid description, category, amount, or date values")
    return output.reset_index(drop=True)


def load_training_data(paths: list[str | Path]) -> pd.DataFrame:
    """Combine configured source files, filtering the HF source to India/INR."""
    frames = []
    for path in paths:
        source = Path(path)
        if not source.is_file():
            raise FileNotFoundError(f"Training dataset not found: {source}")
        if source.suffix.lower() in {".parquet", ".pq"}:
            frames.append(load_huggingface_india(source))
        elif source.suffix.lower() == ".csv":
            frames.append(load_kaggle_personal_finance(source))
        else:
            raise ValueError(f"Unsupported training dataset format: {source.suffix}")
    combined = pd.concat(frames, ignore_index=True)
    if combined.empty:
        raise ValueError("No supported labeled transactions found in the selected datasets")
    return combined
