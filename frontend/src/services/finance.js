import { request } from "./api.js";

const json = (method, body) => ({
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
});

export const finance = {
  transactions: () => request("/transactions"),
  categories: () => request("/categories"),
  review: () => request("/review-queue"),
  clearReview: () => request("/review-queue/clear", { method: "POST" }),
  correct: (id, categoryId) => request("/transactions/" + Number(id), json("PUT", { categoryId })),
  deleteTransaction: id => request("/transactions/" + Number(id), { method: "DELETE" }),
  budgets: () => request("/budgets"),
  saveBudget: body => request("/budgets", json("POST", body)),
  deleteBudget: id => request("/budgets/" + Number(id), { method: "DELETE" }),
  insights: month => request("/insights" + (month ? "?month=" + encodeURIComponent(month) : "")),
  advice: month => request("/advisor/suggestions" + (month ? "?month=" + encodeURIComponent(month) : "")),
  upload: (file, mapping, allowDuplicates) => {
    const body = new FormData();
    body.append("file", file);
    if (allowDuplicates) body.append("allowDuplicates", "true");
    Object.entries(mapping || {}).forEach(([key, value]) => { if (value) body.append(key, value); });
    return request("/upload", { method: "POST", body });
  }
};
