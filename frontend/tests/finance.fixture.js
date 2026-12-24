// Financial component fixtures only. The production build never imports this module.
const categories = [{ id: 1, name: "Food & Dining" }, { id: 2, name: "Income" }];
const transactions = [{ id: 1, txnDate: "2026-09-12", rawDescription: "Lunch", amount: 120,
  categoryId: 1, categoryName: "Food & Dining", confidenceScore: .82, direction: "expense", categorizationSource: "model" }];
const budgets = [{ categoryId: 1, categoryName: "Food & Dining", limit: 500, period: "monthly" }];
export const finance = {
  transactions: async () => transactions, categories: async () => categories, review: async () => transactions,
  budgets: async () => budgets, insights: async () => ({ month: "2026-09", availableMonths: ["2026-09"] }),
  advice: async () => ({ adviceList: ["Review spending."] }),
  correct: async () => ({}), clearReview: async () => ({}), deleteTransaction: async () => ({}),
  saveBudget: async () => ({}), deleteBudget: async () => ({}),
  upload: async (file, mapping) => {
    if (file.name === "mapping.csv" && !mapping) throw new Error("Could not detect columns.");
    return { imported: 1, skippedDuplicates: 0 };
  }
};
