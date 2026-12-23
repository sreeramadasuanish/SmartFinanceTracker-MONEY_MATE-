"""Feature preparation and classifier preprocessing for SmartFinanceTracker."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
import re
from typing import Any

import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from preprocess import clean_narration, normalize_description

REQUIRED_COLUMNS = {"description", "amount", "date"}

AMOUNT_RANGE_LABELS = (
    "under_500",
    "500_to_1999",
    "2000_to_4999",
    "5000_to_9999",
    "10000_plus",
)

MERCHANT_CATEGORY_HINTS = {
    "swiggy": "Food & Dining",
    "zomato": "Food & Dining",
    "cafe": "Food & Dining",
    "restaurant": "Food & Dining",
    "uber": "Transport",
    "ola": "Transport",
    "metro": "Transport",
    "irctc": "Transport",
    "amazon": "Shopping",
    "flipkart": "Shopping",
    "myntra": "Shopping",
    "store": "Shopping",
    "jio": "Bills",
    "airtel": "Bills",
    "electricity": "Bills",
    "gas": "Bills",
    "netflix": "Entertainment",
    "spotify": "Entertainment",
    "bookmyshow": "Entertainment",
    "cinema": "Entertainment",
    "rahul": "Transfer",
    "priya": "Transfer",
    "rent": "Transfer",
    "family": "Transfer",
    "apollo": "Health",
    "pharmacy": "Health",
    "medplus": "Health",
    "hospital": "Health",
}

MERCHANT_HINT_PATTERN = r"\b(" + "|".join(
    sorted(MERCHANT_CATEGORY_HINTS, key=len, reverse=True)
) + r")\b"

INDIAN_MERCHANT_CATEGORY_HINTS = {
    "instamart": "Food & Dining", "blinkit": "Food & Dining", "zepto": "Food & Dining",
    "bigbasket": "Food & Dining", "kfc": "Food & Dining", "mcdonald s": "Food & Dining",
    "domino s": "Food & Dining", "starbucks": "Food & Dining", "rapido": "Transport",
    "indian railways": "Transport", "uts": "Transport", "dmart": "Shopping",
    "metro mart": "Shopping", "vi": "Bills", "bsnl": "Bills",
    "jiosaavn": "Entertainment", "google play": "Entertainment", "1mg": "Health",
    "pharmeasy": "Health",
}
UPI_MERCHANT_CATEGORY_HINTS = {**MERCHANT_CATEGORY_HINTS, **INDIAN_MERCHANT_CATEGORY_HINTS}
UPI_MERCHANT_HINT_PATTERN = r"\b(" + "|".join(
    sorted(UPI_MERCHANT_CATEGORY_HINTS, key=len, reverse=True)
) + r")\b"

UPI_FLAG_COLUMNS = (
    "starts_paid_to",
    "starts_money_sent_to",
    "looks_like_person_name",
    "contains_business_word",
    "bharatpe_merchant_phrase",
)
_BUSINESS_WORD_PATTERN = r"\b(pvt|private|ltd|limited|mart|store|shop|foods?|clinic|studio|hotel|restaurant|cafe|traders?|enterprises?|medical|pharmacy|kfc|mcdonald|domino|starbucks|services|company|co|swiggy|zomato|instamart|blinkit|zepto|bigbasket|uber|ola|rapido|irctc|railways|spotify|netflix|amazon|flipkart|myntra|dmart|airtel|jio|bsnl|apollo|pharmeasy|google|sweets|bakery|kachori|grocery|supermarket|jewellers?|textiles|electronics|mobiles|motors|petrol|fuel|diagnostics|labs)\b"
_PERSON_TOKEN = r"[A-Za-z][A-Za-z'-]*"


def _upi_flags(description: str) -> dict[str, int]:
    raw = description if isinstance(description, str) else ""
    cleaned = clean_narration(raw)
    business = bool(re.search(_BUSINESS_WORD_PATTERN, cleaned, flags=re.IGNORECASE))
    is_paid_to = bool(re.match(r"^\s*paid\s+to\b", raw, flags=re.IGNORECASE))
    is_money_sent = bool(re.match(r"^\s*money\s+sent\s+to\b", raw, flags=re.IGNORECASE))
    is_bharatpe = bool(re.search(r"\bpay\s+to\s+bharatpe\s+merchant\b", raw, flags=re.IGNORECASE))

    name_text = re.sub(r"^\s*(?:paid\s+to|money\s+sent\s+to)\b", "", cleaned, flags=re.IGNORECASE).strip()
    words = re.findall(_PERSON_TOKEN, name_text)
    name_like = (
        not business
        and 2 <= len(words) <= 3
        and all(word.isupper() or word.istitle() for word in words)
    )
    return {
        "starts_paid_to": int(is_paid_to),
        "starts_money_sent_to": int(is_money_sent),
        "looks_like_person_name": int(name_like),
        "contains_business_word": int(business),
        "bharatpe_merchant_phrase": int(is_bharatpe),
    }


def prepare_features(
    transactions: Iterable[Mapping[str, Any]] | pd.DataFrame,
    *,
    include_merchant_hint: bool = True,
    include_upi_features: bool = False,
) -> pd.DataFrame:
    """Build normalized text, amount-band, merchant-hint, and date features."""

    frame = pd.DataFrame(transactions).copy()

    missing_columns = REQUIRED_COLUMNS - set(frame.columns)
    if missing_columns:
        raise ValueError(f"Missing transaction columns: {sorted(missing_columns)}")

    if frame.empty:
        raise ValueError("At least one transaction is required")

    amounts = pd.to_numeric(frame["amount"], errors="raise")

    if (amounts < 0).any():
        raise ValueError("transaction amounts must be non-negative")

    dates = pd.to_datetime(frame["date"], errors="raise")
    feature_text = frame["description"].map(clean_narration) if include_upi_features else frame["description"]
    normalized_text = feature_text.map(normalize_description)

    merchant_mapping = UPI_MERCHANT_CATEGORY_HINTS if include_upi_features else MERCHANT_CATEGORY_HINTS
    merchant_pattern = UPI_MERCHANT_HINT_PATTERN if include_upi_features else MERCHANT_HINT_PATTERN
    merchant_hints = normalized_text.str.extract(
        merchant_pattern,
        expand=False,
    )

    amazon_pay_mask = normalized_text.str.contains(
        r"\bamazon[\s-]*pay\b",
        regex=True,
        na=False,
    )
    merchant_hints = merchant_hints.mask(amazon_pay_mask)

    category_hints = merchant_hints.map(merchant_mapping)
    if not include_merchant_hint:
        category_hints = pd.Series(index=frame.index, dtype=object)

    amount_ranges = pd.cut(
        amounts,
        bins=[0, 500, 2_000, 5_000, 10_000, float("inf")],
        labels=AMOUNT_RANGE_LABELS,
        right=False,
        include_lowest=True,
    )

    result = pd.DataFrame(
        {
            "text": normalized_text,
            "merchant_category_hint": category_hints.fillna("unknown"),
            "amount_range": amount_ranges.astype(str),
            "day_of_month": dates.dt.day.astype(float),
        },
        index=frame.index,
    )
    if include_upi_features:
        flags = pd.DataFrame([_upi_flags(value) for value in frame["description"]], index=frame.index)
        result = pd.concat([result, flags.loc[:, UPI_FLAG_COLUMNS]], axis=1)
    return result


def build_feature_transformer(*, include_upi_features: bool = False) -> ColumnTransformer:
    """Combine text, merchant hints, amount bands, and scaled day features."""

    transformers = [
            (
                "text_word",
                TfidfVectorizer(ngram_range=(1, 2), min_df=1),
                "text",
            ),
            (
                "text_char",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(2, 4),
                    min_df=1,
                    max_features=20_000,
                ),
                "text",
            ),
            (
                "merchant_category_hint",
                OneHotEncoder(handle_unknown="ignore"),
                ["merchant_category_hint"],
            ),
            (
                "amount_range",
                OneHotEncoder(handle_unknown="ignore"),
                ["amount_range"],
            ),
            (
                "day_of_month",
                StandardScaler(),
                ["day_of_month"],
            ),
        ]
    if include_upi_features:
        transformers.append(("upi_flags", "passthrough", list(UPI_FLAG_COLUMNS)))
    return ColumnTransformer(
        transformers=transformers,
        remainder="drop",
    )
