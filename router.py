"""Confidence-based prediction routing and cached transaction classification."""

from __future__ import annotations

import re
from typing import Any

import pandas as pd
from features import prepare_features
from jaccard_cache import JaccardCache

AUTO_CATEGORIZE_THRESHOLD = 0.85
SOFT_SUGGEST_THRESHOLD = 0.70

# The training data is synthetic, so real bank-statement merchant names can
# receive weak model confidence even when the category is obvious. Keep these
# rules conservative and specific; ambiguous payees still go through the model
# and person-to-person transfers remain reviewable.
MERCHANT_RULES = (
    ("Food & Dining", re.compile(r"\b(?:swiggy|zomato|kfc|mcdonald'?s|domino'?s|pizza\s*hut|subway|starbucks|cafe|restaurant|food\s*(?:plaza|court)|bakery|blinkit|zepto|bigbasket)\b", re.I)),
    ("Transport", re.compile(r"\b(?:indian railways?|irctc|uber|ola|rapido|redbus|makemytrip|petrol|fuel|toll|fastag|parking)\b", re.I)),
    ("Shopping", re.compile(r"\b(?:metro\s+mart|dmart|d-mart|jiomart|reliance\s+retail|croma|vijay\s+sales|meesho|ajio|amazon(?!\s*pay)|flipkart|myntra|haier)\b", re.I)),
    ("Health", re.compile(r"\b(?:apollo(?:\s+(?:pharmacy|hospital))?|medplus|pharmeasy|1mg|pharmacy|clinic|hospital|diagnostic|healthcare)\b", re.I)),
    ("Entertainment", re.compile(r"\b(?:netflix|spotify|bookmyshow|jiosaavn|hotstar|disney\s*\+?\s*hotstar|prime\s+video|cinema|pvr|inox)\b", re.I)),
    ("Bills", re.compile(r"\b(?:jio\s*(?:recharge|postpaid|prepaid|fiber)|airtel\s*(?:recharge|postpaid|prepaid|broadband)|vi\s*recharge|bsnl\s*recharge|electricity|water\s+bill|gas\s+bill|broadband|internet\s+bill|mobile\s+recharge|dth\s+recharge)\b", re.I)),
    ("Other", re.compile(r"\b(?:insurance|mutual\s+fund|loan\s+repayment|income\s+tax|government\s+fee)\b", re.I)),
)


def known_merchant_category(description: str) -> str | None:
    """Return a category only for a clearly recognized merchant phrase."""
    for category, pattern in MERCHANT_RULES:
        if pattern.search(description):
            return category
    return None


def route_prediction(category: str, confidence: float) -> dict[str, Any]:
    """Map a classifier confidence to the required user-review action."""
    if not 0.0 <= confidence <= 1.0:
        raise ValueError("confidence must be between 0 and 1")

    if confidence >= AUTO_CATEGORIZE_THRESHOLD:
        action = "auto_categorize"
    elif confidence >= SOFT_SUGGEST_THRESHOLD:
        action = "soft_suggest"
    else:
        action = "unverified"
    return {
        "category": category,
        "confidence": confidence,
        "action": action,
    }


def classify_transaction(
    model: Any,
    transaction: dict[str, Any],
    cache: JaccardCache[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Classify one transaction, reusing sufficiently similar cached results.

    Cache keys include the amount band and day-of-month as well as normalized
    text so a text match cannot silently reuse a prediction made with different
    non-text model features.
    """
    description = str(transaction.get("description", ""))
    known_category = known_merchant_category(description)
    if known_category is not None:
        result = route_prediction(known_category, 0.95)
        result["cache_hit"] = False
        return result

    features = prepare_features([transaction])
    row = features.iloc[0]
    cache_key = (
        f"{row['text']} amount_{row['amount_range']} day_{int(row['day_of_month'])}"
    )
    if cache is not None:
        cached_result = cache.get(cache_key)
        if cached_result is not None:
            return {**cached_result, "cache_hit": True}

    probabilities = model.predict_proba(features)[0]
    best_index = int(probabilities.argmax())
    category = str(model.classes_[best_index])
    result = route_prediction(category, float(probabilities[best_index]))
    if category == "Transfer":
        result["action"] = "unverified"
    result["cache_hit"] = False
    if cache is not None:
        cache.set(cache_key, result)
    return result
