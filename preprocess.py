"""Preprocessing helpers for noisy UPI and bank transaction descriptions."""

from __future__ import annotations

import re
from collections.abc import Iterable

_HANDLE_PATTERN = re.compile(r"\b[a-z0-9._]+@[a-z0-9.-]+\b", re.IGNORECASE)
_INDIAN_PHONE_PATTERN = re.compile(r"(?<!\d)(?:\+?91[-\s]?)?[6-9]\d{9}(?!\d)")
_LONG_NUMBER_PATTERN = re.compile(r"(?<![a-z0-9])\d{5,}(?![a-z0-9])")
_PUNCTUATION_PATTERN = re.compile(r"[^a-z0-9<>\s]", re.IGNORECASE)
_WHITESPACE_PATTERN = re.compile(r"\s+")
_PAYEE_BOILERPLATE = (
    re.compile(r"\bpaid\s+via\s+navi\s+upi\b", re.IGNORECASE),
    re.compile(r"\bupi\s+txn\s+id\b\s*[:#-]?\s*[a-z0-9-]*", re.IGNORECASE),
    re.compile(r"\bsent\s+using\b.*?\bupi\b", re.IGNORECASE),
)
_PAYEE_PREFIX = re.compile(r"^\s*(?:paid\s+to|money\s+sent\s+to|received\s+from)\b", re.IGNORECASE)
_PAYEE_NON_ALNUM = re.compile(r"[^a-z\s]")

_BOILERPLATE_PATTERNS = (
    re.compile(r"\bpaid\s+via\s+navi\s+upi\b", re.IGNORECASE),
    re.compile(r"\bsent\s+using\s+paytm\s+upi\b", re.IGNORECASE),
    re.compile(r"\bupi\s+txn\s+id\b\s*[:#-]?\s*[a-z0-9-]*", re.IGNORECASE),
    re.compile(r"\bpay\s+to\s+bharatpe\s+merchant\b", re.IGNORECASE),
)


def clean_narration(description: str) -> str:
    """Remove statement boilerplate while retaining the payee narration."""
    if not isinstance(description, str):
        raise TypeError("description must be a string")
    text = description
    for pattern in _BOILERPLATE_PATTERNS:
        text = pattern.sub(" ", text)
    return _WHITESPACE_PATTERN.sub(" ", text).strip()


def normalize_payee(description: str) -> str:
    """Return a stable payee key, matching the Spring API normalization."""
    if not isinstance(description, str):
        raise TypeError("description must be a string")
    text = description.lower()
    for pattern in _PAYEE_BOILERPLATE:
        text = pattern.sub(" ", text)
    text = _PAYEE_PREFIX.sub(" ", text)
    text = _PAYEE_NON_ALNUM.sub(" ", text)
    return _WHITESPACE_PATTERN.sub(" ", text).strip()


def normalize_description(
    description: str,
    known_names: Iterable[str] = (),
) -> str:
    """Normalize a description and mask handles, Indian phone numbers, and IDs.

    Personal names cannot be identified reliably from arbitrary bank text
    without an entity-recognition model or a known-name list. Names supplied
    through ``known_names`` are therefore masked explicitly; merchant names
    are retained because they are useful classification signals.
    """
    if not isinstance(description, str):
        raise TypeError("description must be a string")

    text = description.lower()
    names = sorted(
        {name.strip().lower() for name in known_names if name.strip()},
        key=len,
        reverse=True,
    )
    for name in names:
        text = re.sub(
            rf"(?<![a-z0-9]){re.escape(name)}(?![a-z0-9])",
            "<NAME>",
            text,
        )

    text = _HANDLE_PATTERN.sub("<HANDLE>", text)
    text = _INDIAN_PHONE_PATTERN.sub("<NUM>", text)
    text = _LONG_NUMBER_PATTERN.sub("<NUM>", text)
    text = _PUNCTUATION_PATTERN.sub(" ", text)
    return _WHITESPACE_PATTERN.sub(" ", text).strip()
