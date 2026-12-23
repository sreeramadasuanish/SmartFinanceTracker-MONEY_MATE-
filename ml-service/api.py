"""FastAPI application for SmartFinanceTracker transaction predictions."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from datetime import date as Date
from pathlib import Path
from threading import RLock
from typing import AsyncIterator, Literal

from fastapi import FastAPI, HTTPException
import pandas as pd
from pydantic import BaseModel, Field
from sklearn.pipeline import Pipeline

from generate_data import generate_synthetic_transactions
from jaccard_cache import JaccardCache
from preprocess import normalize_description
from router import classify_transaction
from train import train_model
from training_data import load_training_data

MODEL_PATH = Path(os.getenv(
    "MODEL_PATH",
    Path(__file__).resolve().parents[1] / "models" / "moneymate_decision_tree.joblib",
    ))
TRAIN_SAMPLES = int(os.getenv("TRAIN_SAMPLES", "1200"))
TRAINING_DATA_PATH = os.getenv("TRAINING_DATA_PATH", "").strip()
_lock = RLock()
_model: Pipeline | None = None
_cache: JaccardCache[dict] = JaccardCache(threshold=0.85)


class TransactionInput(BaseModel):
    description: str = Field(min_length=1, max_length=500)
    amount: float = Field(default=1000, ge=0)
    date: Date = Field(default_factory=Date.today)


class PredictRequest(BaseModel):
    transactions: list[TransactionInput] | None = None
    descriptions: list[str] | None = None


class TrainingTransaction(TransactionInput):
    category: str = Field(min_length=1, max_length=80)


class RetrainRequest(BaseModel):
    transactions: list[TrainingTransaction] | None = None


def _train(transactions: list[dict] | None = None) -> Pipeline:
    if transactions is not None:
        training_data = pd.DataFrame(transactions)
    elif TRAINING_DATA_PATH:
        paths = [path.strip() for path in TRAINING_DATA_PATH.split(",") if path.strip()]
        training_data = load_training_data(paths)
    else:
        training_data = generate_synthetic_transactions(n_samples=max(TRAIN_SAMPLES, 12))
    model, _ = train_model(training_data, model_path=MODEL_PATH)
    return model


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    global _model
    with _lock:
        _model = _train()
    yield


app = FastAPI(
    title="SmartFinanceTracker ML Service",
    description="Transaction categorization and confidence routing for SmartFinanceTracker.",
    version="1.0.0",
    lifespan=lifespan,
)


@app.get("/health")
def health() -> dict[str, str]:
    if _model is None:
        raise HTTPException(status_code=503, detail="Model is not ready")
    return {"status": "ok"}


@app.post("/predict")
def predict(request: PredictRequest) -> dict[str, list[dict]]:
    if request.transactions is not None and request.descriptions is not None:
        raise HTTPException(
            status_code=422,
            detail="Provide either transactions or descriptions, not both",
        )

    if request.transactions is not None:
        transactions = [item.model_dump() for item in request.transactions]
    elif request.descriptions is not None:
        transactions = [
            {"description": description, "amount": 1000, "date": Date.today()}
            for description in request.descriptions
        ]
    else:
        raise HTTPException(
            status_code=422,
            detail="Provide a transactions or descriptions array",
        )

    if not transactions:
        raise HTTPException(status_code=422, detail="At least one transaction is required")

    with _lock:
        if _model is None:
            raise HTTPException(status_code=503, detail="Model is not ready")
        predictions = []
        for transaction in transactions:
            result = classify_transaction(_model, transaction, _cache)
            status: Literal["auto", "soft", "unverified"] = {
                "auto_categorize": "auto",
                "soft_suggest": "soft",
                "unverified": "unverified",
            }[result["action"]]
            predictions.append(
                {
                    "category": result["category"],
                    "confidence": result["confidence"],
                    "status": status,
                    "cleaned_description": normalize_description(
                        transaction["description"]
                    ),
                }
            )
        return {"predictions": predictions}


@app.post("/retrain")
def retrain(request: RetrainRequest | None = None) -> dict[str, object]:
    global _model, _cache
    training_data = (
        [item.model_dump() for item in request.transactions]
        if request is not None and request.transactions is not None
        else None
    )
    try:
        with _lock:
            _model = _train(training_data)
            _cache = JaccardCache(threshold=0.85)
            categories = list(_model.classes_)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"status": "retrained", "categories": categories}

"""
"""

from fastapi import FastAPI
from pydantic import BaseModel, Field

# Define input structure
class AdvisorRequest(BaseModel):
    monthly_income: float = Field(ge=0)
    savings_goal: float = Field(ge=0)
    total_budget: float = Field(ge=0)
    current_spent: float = Field(ge=0)
    category_spendings: dict[str, float] = Field(default_factory=dict)
    category_budgets: dict[str, float] = Field(default_factory=dict)

@app.post("/friendly-advice")
def friendly_advice(request: AdvisorRequest) -> dict[str, object]:
    remaining_budget = request.total_budget - request.current_spent
    projected_savings = request.monthly_income - request.current_spent

    if not any((request.monthly_income, request.savings_goal, request.total_budget,
                request.current_spent, request.category_spendings)):
        return {
            "remainingBudget": 0,
            "projectedSavings": 0,
            "adviceList": [],
        }

    advice = []

    # Check 1: Budget Alert
    if request.total_budget > 0 and request.current_spent > request.total_budget:
        over_budget = request.current_spent - request.total_budget
        advice.append(f"Alert: You are ₹{over_budget:,.2f} over your overall monthly budget limit.")

    for category, limit in request.category_budgets.items():
        spent = request.category_spendings.get(category, 0)
        if spent > limit:
            advice.append(
                f"{category} spending is ₹{spent - limit:,.2f} over its monthly budget."
            )

    # Check 2: Savings Goal Advice
    if request.savings_goal > 0 and projected_savings < request.savings_goal:
        deficit = request.savings_goal - projected_savings
        advice.append(f"You are ₹{deficit:,.2f} short of your saved goals. Review non-essential expenses to get back on track.")
    elif request.savings_goal > 0:
        advice.append("Your recorded income and spending are on track with your saved goals.")

    # Check 3: Category Spending Analysis
    if request.category_spendings:
        highest_cat = max(request.category_spendings, key=request.category_spendings.get)
        highest_amt = request.category_spendings[highest_cat]
        advice.append(f"Your highest recorded expense category is {highest_cat} at ₹{highest_amt:,.2f}.")

    return {
        "remainingBudget": round(remaining_budget, 2),
        "projectedSavings": round(projected_savings, 2),
        "adviceList": advice
    }
