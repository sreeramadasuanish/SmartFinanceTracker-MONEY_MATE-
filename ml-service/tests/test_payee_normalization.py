"""Python parity checks for payee keys persisted by the Spring API."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from preprocess import normalize_payee


def test_paid_to_and_plain_merchant_have_same_payee_key():
    assert normalize_payee("Paid to METRO MART") == "metro mart"
    assert normalize_payee("Metro Mart") == "metro mart"


def test_removes_statement_prefixes_boilerplate_numbers_and_punctuation():
    assert normalize_payee("Paid via Navi UPI Paid to METRO MART UPI txn ID: 123456") == "metro mart"
    assert normalize_payee("Money sent to Arun Kumar #998877") == "arun kumar"
    assert normalize_payee("Sent using Paytm UPI Metro Mart") == "metro mart"
