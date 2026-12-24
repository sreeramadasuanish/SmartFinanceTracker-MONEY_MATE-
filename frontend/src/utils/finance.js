import { t, locale } from "./i18n.js";
export { locale, localizedCategoryName } from "./i18n.js";

function money(value) {
  return new Intl.NumberFormat(locale(), {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2
  }).format(Number(value || 0));
}

function readableDate(value) {
  if (!value) return "—";

  const parts = String(value).split("-");

  if (parts.length === 3) {
    return new Date(
      Number(parts[0]),
      Number(parts[1]) - 1,
      Number(parts[2])
    ).toLocaleDateString(locale(), {
      day: "numeric",
      month: "short",
      year: "numeric"
    });
  }

  return String(value);
}

function formatMonth(value) {
  if (!value) return t("no-transaction-month");

  const [year, month] = value.split("-").map(Number);

  return new Date(year, month - 1).toLocaleDateString(locale(), {
    month: "long",
    year: "numeric"
  });
}

function getHumanAiReason(item) {
  const description =
    String(
      item.rawDescription || ""
    ).toLowerCase();

  if (
    description.includes("swiggy") ||
    description.includes("zomato")
  ) {
    return "Recognized a food-delivery merchant in the transaction description.";
  }

  if (
    description.includes("upi") ||
    description.includes("transfer")
  ) {
    return "Matched a UPI transfer narration pattern.";
  }

  if (
    description.includes("amazon") ||
    description.includes("flipkart")
  ) {
    return "Matched an online shopping vendor keyword.";
  }

  if (
    item.confidenceScore &&
    Number(item.confidenceScore) > 0.8
  ) {
    return `High-confidence prediction (${Math.round(
      Number(item.confidenceScore) * 100
    )}%) based on the categorization model.`;
  }

  return "Categorized using available transaction patterns. You can correct it in the review queue.";
}


function isIncomeTransaction(item) {
  if (String(item.direction || "").toLowerCase() === "income") return true;
  if (String(item.direction || "").toLowerCase() === "expense") return false;
  const amount = Number(item.amount || 0);
  if (amount <= 0) return false;

  const category = String(item.categoryName || "").toLowerCase();
  const description = String(item.rawDescription || "");
  const creditCardDescription = /\bcredit[-_\s]+card\b/i.test(description);
  return category === "income" || (!creditCardDescription &&
    /\b(?:salary|payroll|income|refund|cashback|dividend|interest|stipend|pension|deposit|credit|credited)\b|\bcredit[-_\s]+in\b/i.test(description));
}


function categoryStyleClass(name, isIncome = false) {
  if (isIncome || String(name || "").toLowerCase() === "income") return "category-income";
  const category = String(name || "").toLowerCase();
  if (category.includes("shop")) return "category-shopping";
  if (category.includes("food") || category.includes("dining")) return "category-food";
  if (category.includes("bill")) return "category-bills";
  if (category.includes("transport") || category.includes("travel")) return "category-travel";
  if (category.includes("entertain")) return "category-entertainment";
  return "category-other";
}


function categoryColorValue(name, isIncome = false) {
  const colorByClass = {
    "category-shopping": "var(--category-shopping)",
    "category-income": "var(--category-income)",
    "category-food": "var(--category-food)",
    "category-bills": "var(--category-bills)",
    "category-travel": "var(--category-travel)",
    "category-entertainment": "var(--category-entertainment)",
    "category-other": "var(--category-other)"
  };
  return colorByClass[categoryStyleClass(name, isIncome)];
}


function spendingForBudget(budget, transactions, month) {
  const periodTransactions = budgetPeriodTransactions(transactions, budget.period, month);
  return periodTransactions
    .filter(item => !isIncomeTransaction(item) &&
      String(item.categoryName).toLowerCase() === String(budget.categoryName).toLowerCase())
    .reduce((total, item) => total + Math.abs(Number(item.amount || 0)), 0);
}


function merchantDisplayName(item) {
  const rawDescription = String(item.rawDescription || "");
  if (/salary/i.test(rawDescription)) {
    const company = rawDescription.match(/salary(?:[-_\s]+credit)?[-_\s]+([a-z]+)/i)?.[1];
    return company ? `Salary · ${company[0].toUpperCase()}${company.slice(1).toLowerCase()}` : "Salary";
  }

  const aliases = [
    [/\bflipkart\b/i, "Flipkart"],
    [/\bamazon\b/i, "Amazon"],
    [/\bcafe[-_\s]*coffee\b/i, "Cafe Coffee"],
    [/\bswiggy\b/i, "Swiggy"],
    [/\bzomato\b/i, "Zomato"],
    [/\bnetflix\b/i, "Netflix"]
  ];
  const alias = aliases.find(([pattern]) => pattern.test(rawDescription));
  if (alias) return alias[1];

  const clean = rawDescription
    .replace(/@[\w.-]+/g, " ")
    .replace(/\d+/g, " ")
    .replace(/\b(?:upi|paytm|oksbi|ybl|order|payment|txn|transaction)\b/gi, " ")
    .replace(/[^a-z\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 3)
    .map(word => word[0].toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
  return clean || t("uncategorized");
}


function latestTransactionMonth(transactions) {
  return transactions
    .map(item => String(item.txnDate || "").slice(0, 7))
    .filter(month => /^\d{4}-\d{2}$/.test(month))
    .sort()
    .pop() || "";
}


function sumCategoryExpenses(transactions, month) {
  const totals = new Map();
  transactions.forEach(item => {
    if (String(item.txnDate || "").slice(0, 7) !== month || isIncomeTransaction(item)) return;
    const category = String(item.categoryName || t("uncategorized"));
    totals.set(category, (totals.get(category) || 0) + Math.abs(Number(item.amount || 0)));
  });
  return Array.from(totals, ([category, amount]) => ({ category, amount }));
}


function budgetPeriodTransactions(transactions, period, month) {
  if (!month) return transactions;
  if (String(period).toLowerCase() !== "weekly") {
    return transactions.filter(item => String(item.txnDate || "").slice(0, 7) === month);
  }

  const today = new Date();
  const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const startDate = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, "0")}-${String(weekStart.getDate()).padStart(2, "0")}`;
  const endDate = `${weekEnd.getFullYear()}-${String(weekEnd.getMonth() + 1).padStart(2, "0")}-${String(weekEnd.getDate()).padStart(2, "0")}`;
  return transactions.filter(item => String(item.txnDate || "") >= startDate && String(item.txnDate || "") < endDate);
}


function parseCsvHeader(line) {
  const values = [];
  let value = "";
  let quoted = false;

  for (
    let index = 0;
    index < line.length;
    index++
  ) {
    const character =
      line[index];

    if (
      character === '"' &&
      quoted &&
      line[index + 1] === '"'
    ) {
      value += '"';
      index++;
    } else if (
      character === '"'
    ) {
      quoted = !quoted;
    } else if (
      character === "," &&
      !quoted
    ) {
      values.push(
        value.trim()
      );
      value = "";
    } else {
      value += character;
    }
  }

  values.push(
    value.trim()
  );

  return values.map(
    (header, index) =>
      header.replace(
        /^\uFEFF/,
        ""
      ) ||
      `Column ${index + 1}`
  );
}



export { money, readableDate, formatMonth, isIncomeTransaction, spendingForBudget,
  sumCategoryExpenses, latestTransactionMonth, parseCsvHeader, merchantDisplayName,
  categoryStyleClass, getHumanAiReason };

export function totals(items, month = "") {
  return items.filter(item => !month || String(item.txnDate || "").slice(0, 7) === month);
}
