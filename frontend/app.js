"use strict";

const API = "/api";
const PALETTE = [
  "var(--chart-orange)", "var(--chart-sky)", "var(--chart-purple)", "var(--chart-blue)",
  "var(--chart-yellow)", "var(--chart-green)", "var(--chart-red)", "var(--chart-grey)"
];
const state = { screen: "home", categories: [], file: null, uploadBusy: false, insightsMonth: "" };
const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => Array.from(parent.querySelectorAll(selector));

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function money(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", maximumFractionDigits: 2
  }).format(Number(value || 0));
}

function chartAxisMoney(value) {
  const amount = Number(value || 0);
  const unit = amount >= 10_000_000
    ? { divisor: 10_000_000, suffix: "Cr" }
    : amount >= 100_000
      ? { divisor: 100_000, suffix: "L" }
      : amount >= 1_000
        ? { divisor: 1_000, suffix: "k" }
        : null;
  if (!unit) return money(amount);
  const scaled = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 })
    .format(amount / unit.divisor);
  return `₹${scaled}${unit.suffix}`;
}

function readableDate(value) {
  if (!value) return "—";
  const parts = String(value).split("-");
  return parts.length === 3 ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
    .toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : value;
}

function formatMonth(value) {
  if (!value) return "No transaction month";
  const [year, month] = value.split("-").map(Number);
  return new Date(year, month - 1).toLocaleDateString("en-IN", {
    month: "long", year: "numeric"
  });
}

function statusMarkup(status) {
  const labels = {
    auto: ["✓", "Auto"],
    soft: ["~", "Soft suggestion"],
    unverified: ["!", "Unverified"]
  };
  const [icon, label] = labels[status] || ["•", status || "Unverified"];
  return `<span class="status-pill status-${escapeHtml(status)}"><span class="status-icon" aria-hidden="true">${icon}</span>${escapeHtml(label)}</span>`;
}

async function request(path, options = {}) {
  const response = await fetch(`${API}${path}`, options);
  const raw = await response.text();
  let body = null;
  if (raw) {
    try { body = JSON.parse(raw); }
    catch { body = { message: raw }; }
  }
  if (!response.ok) throw new Error(body?.message || `Request failed (${response.status})`);
  return body;
}

function announce(message, isError = false) {
  const notice = $("#notice");
  notice.textContent = message;
  notice.classList.toggle("is-error", isError);
  notice.hidden = !message;
  if (message) window.setTimeout(() => { if (notice.textContent === message) notice.hidden = true; }, 6000);
}

const PROFILE_STORAGE_KEY = "smartFinanceTracker.profileName";
let profileName = "Demo user";

function renderProfileName() {
  $("#profile-name").textContent = profileName;
  $("#profile-avatar").textContent = Array.from(profileName.trim())[0]?.toLocaleUpperCase("en-IN") || "D";
  $("#profile-open").setAttribute("aria-label", `Edit profile for ${profileName}`);
}

function setupProfile() {
  try {
    profileName = localStorage.getItem(PROFILE_STORAGE_KEY)?.trim() || "Demo user";
  } catch {
    announce("Profile storage is unavailable. You can still use all finance screens.", true);
  }
  renderProfileName();

  const dialog = $("#profile-dialog");
  $("#profile-open").addEventListener("click", () => {
    $("#profile-name-input").value = profileName === "Demo user" ? "" : profileName;
    dialog.showModal();
    $("#profile-name-input").focus();
  });
  $("#profile-cancel").addEventListener("click", () => dialog.close());
  $("#profile-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = $("#profile-name-input").value.trim();
    if (!name) {
      $("#profile-name-input").setCustomValidity("Enter a name to save your profile.");
      $("#profile-name-input").reportValidity();
      $("#profile-name-input").setCustomValidity("");
      return;
    }
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, name);
    } catch {
      announce("Could not save your profile in this browser. Check browser storage settings.", true);
      return;
    }
    profileName = name;
    renderProfileName();
    dialog.close();
    announce("Profile name saved in this browser.");
  });
}

function setScreen(screen) {
  state.screen = screen;
  $$(".screen").forEach(section => {
    const visible = section.id === `${screen}-screen`;
    section.hidden = !visible;
    section.classList.toggle("is-visible", visible);
  });
  $$(".nav-link").forEach(button => {
    const active = button.dataset.screen === screen;
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  $("#current-section").textContent = ({
    home: "Home", upload: "Upload", review: "Review queue",
    history: "Transaction history", insights: "Insights", budgets: "Budgets"
  })[screen];
  announce("");
  loadScreen(screen);
}

async function loadScreen(screen) {
  try {
    if (screen === "home") await loadHome();
    if (screen === "review") await loadReview();
    if (screen === "history") await loadHistory();
    if (screen === "insights") await loadInsights();
    if (screen === "budgets") await loadBudgets();
  } catch (error) {
    announce(error.message, true);
  }
}

async function loadHome() {
  const [transactions, queue, insights, budgets] = await Promise.all([
    request("/transactions"), request("/review-queue"), request("/insights"), request("/budgets")
  ]);
  $("#home-spend").textContent = money(insights.totalSpend);
  $("#home-spend-month").textContent = insights.month ? `· ${formatMonth(insights.month)}` : "";
  $("#home-transactions").textContent = transactions.length.toLocaleString("en-IN");
  $("#home-review").textContent = queue.length.toLocaleString("en-IN");
  $("#review-count").textContent = queue.length.toLocaleString("en-IN");
  renderHomeBudgetSummary(budgets, transactions, insights.month);
  renderSavingsSuggestion(budgets, transactions, insights);
  $("#home-recent").innerHTML = transactions.length
    ? transactions.slice(0, 5).map(transactionRow).join("")
    : '<p class="empty-state">No transactions yet. Upload a bank CSV to get started.</p>';
}

function monthTransactions(transactions, month) {
  return month ? transactions.filter(item => String(item.txnDate || "").startsWith(`${month}-`)) : [];
}

function budgetUsage(budget, transactions, month) {
  const monthRows = monthTransactions(transactions, month);
  let rows = monthRows;
  let periodLabel = month ? formatMonth(month) : "No transaction period";

  if (budget.period === "weekly" && monthRows.length) {
    const latestDate = monthRows.reduce((latest, item) =>
      String(item.txnDate) > latest ? String(item.txnDate) : latest, String(monthRows[0].txnDate));
    const end = new Date(`${latestDate}T00:00:00Z`);
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - 6);
    const firstDay = start.toISOString().slice(0, 10);
    rows = monthRows.filter(item => String(item.txnDate) >= firstDay && String(item.txnDate) <= latestDate);
    periodLabel = `${readableDate(firstDay)} – ${readableDate(latestDate)}`;
  }

  const spentCents = rows.reduce((total, item) =>
    Number(item.categoryId) === Number(budget.categoryId)
      ? total + Math.round(Number(item.amount || 0) * 100)
      : total, 0);
  const spent = spentCents / 100;
  const limit = Math.round(Number(budget.limit || 0) * 100) / 100;
  const percentage = limit > 0 ? spent / limit * 100 : 0;
  return { spent, limit, percentage, remaining: limit - spent, periodLabel };
}

function budgetStatus(usage) {
  if (usage.spent > usage.limit) return { className: "is-over", label: "Over budget" };
  if (usage.spent === usage.limit) return { className: "is-near", label: "At limit" };
  if (usage.percentage >= 80) return { className: "is-near", label: "Near limit" };
  return { className: "", label: "Within limit" };
}

function budgetProgressMarkup(budget, usage, allowDelete = false) {
  const status = budgetStatus(usage);
  const boundedPercent = Math.max(0, Math.min(100, usage.percentage));
  const period = budget.period === "weekly" ? "Weekly" : "Monthly";
  const balanceLabel = usage.remaining < 0 ? "Over by" : "Remaining";
  const balance = usage.remaining < 0 ? Math.abs(usage.remaining) : usage.remaining;
  return `<article class="budget-item ${status.className}">
    <div class="budget-item-head"><div class="budget-item-info"><p class="budget-item-name">${escapeHtml(budget.categoryName)}</p><span class="budget-item-period">${period} limit · ${escapeHtml(usage.periodLabel)}</span></div>
      <div class="budget-actions"><strong class="budget-limit">Limit ${escapeHtml(money(usage.limit))}</strong>${allowDelete ? `<button class="icon-button delete-budget" type="button" data-category="${Number(budget.categoryId)}" aria-label="Delete ${escapeHtml(budget.categoryName)} budget">Remove</button>` : ""}</div>
    </div>
    <div class="budget-detail"><span>Spent <strong>${escapeHtml(money(usage.spent))}</strong></span><span>${balanceLabel} <strong>${escapeHtml(money(balance))}</strong></span></div>
    <div class="budget-progress"><div class="budget-meter" role="meter" aria-label="${escapeHtml(budget.categoryName)} budget used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${boundedPercent.toFixed(0)}"><span style="--confidence:${boundedPercent}%"></span></div><span class="budget-state ${status.className}">${escapeHtml(status.label)}</span></div>
  </article>`;
}

function renderBudgetProgress(budgets, transactions, month, labelElement) {
  labelElement.textContent = month
    ? `Progress from transactions in ${formatMonth(month)}. Weekly budgets use the latest recorded 7-day window.`
    : "Upload transactions to see budget progress.";
  return budgets.map(budget => ({
    budget,
    usage: budgetUsage(budget, transactions, month)
  }));
}

function renderHomeBudgetSummary(budgets, transactions, month) {
  const target = $("#home-budget-summary");
  renderBudgetProgress(budgets, transactions, month, $("#home-budget-period"));
  if (!budgets.length) {
    target.innerHTML = '<p class="empty-state">No budgets set yet. Add a category limit on the Budgets screen to track spending against a target.</p><button class="button button-secondary" data-go="budgets">Set a budget</button>';
    $$("[data-go='budgets']", target).forEach(button => button.addEventListener("click", () => setScreen(button.dataset.go)));
    return;
  }
  const progress = budgets.map(budget => ({ budget, usage: budgetUsage(budget, transactions, month) }));
  target.innerHTML = progress.map(({ budget, usage }) => budgetProgressMarkup(budget, usage)).join("");
}

function renderSavingsSuggestion(budgets, transactions, insights) {
  const target = $("#home-savings");
  const monthlyRows = monthTransactions(transactions, insights.month);
  if (!monthlyRows.length) {
    target.innerHTML = '<p class="empty-state">Upload transactions to get a savings suggestion based on your spending.</p>';
    return;
  }

  const totals = new Map();
  monthlyRows.forEach(item => {
    const category = item.categoryName || "Uncategorized";
    totals.set(category, (totals.get(category) || 0) + Math.round(Number(item.amount || 0) * 100));
  });
  const discretionary = [...totals.entries()]
    .filter(([category, amount]) =>
      !["transfer", "uncategorized"].includes(category.toLowerCase()) && amount > 0)
    .sort((left, right) => right[1] - left[1])[0];
  if (!discretionary) {
    target.innerHTML = '<p class="empty-state">There is not enough categorized spending yet to suggest a savings target.</p>';
    return;
  }

  const [category, spentCents] = discretionary;
  const spent = spentCents / 100;
  const budget = budgets.find(item =>
    item.categoryName.toLowerCase() === category.toLowerCase() && item.period === "monthly");
  const usage = budget ? budgetUsage(budget, transactions, insights.month) : null;
  const overBudget = usage && usage.spent > usage.limit;
  const targetSpend = overBudget ? usage.limit : Math.round(spent * 0.9 * 100) / 100;
  const targetSaving = Math.max(0, Math.round((spent - targetSpend) * 100) / 100);
  const suggestion = overBudget
    ? `It was ${escapeHtml(money(usage.spent - usage.limit))} over its monthly limit. For next month, stay within the existing ${escapeHtml(money(usage.limit))} limit; that would leave about ${escapeHtml(money(targetSaving))} unspent compared with this month.`
    : `A practical next-month target is 10% less, about ${escapeHtml(money(targetSpend))}, which would leave about ${escapeHtml(money(targetSaving))} unspent compared with this month.${budget
      ? ` The current monthly limit is ${escapeHtml(money(budget.limit))}.`
      : ` Consider setting a monthly limit for ${escapeHtml(category)}.`}`;
  target.innerHTML = `<p class="recommendation-copy">In ${escapeHtml(formatMonth(insights.month))}, your highest non-transfer category was <strong>${escapeHtml(category)}</strong> at <strong>${escapeHtml(money(spent))}</strong>. ${suggestion}</p>`;
}

function transactionRow(item) {
  return `<article class="transaction-row">
    <span class="category-dot" style="background:${escapeHtml(item.categoryColor || "var(--navy)")}" aria-hidden="true"></span>
    <div class="transaction-main"><p class="transaction-description">${escapeHtml(item.rawDescription)}</p>
      <div class="transaction-meta"><span>${escapeHtml(item.categoryName || "Uncategorized")}</span><span aria-hidden="true">·</span><span>${escapeHtml(readableDate(item.txnDate))}</span>
      ${statusMarkup(item.status)}</div></div>
    <strong class="transaction-amount">${escapeHtml(money(item.amount))}</strong>
  </article>`;
}

async function loadHistory() {
  const transactions = await request("/transactions");
  $("#history-total").textContent = `${transactions.length.toLocaleString("en-IN")} items`;
  $("#history-list").innerHTML = transactions.length ? transactionTable(transactions, false)
    : '<p class="empty-state">Your history is ready when you are. Upload a CSV to add transactions.</p>';
}

function transactionTable(items, review) {
  const header = `<div class="table-wrap"><table><thead><tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col">Category</th><th class="money-heading" scope="col">Amount</th><th scope="col">Confidence</th>${review ? "<th scope=\"col\">Status</th><th scope=\"col\">Your choice</th>" : "<th scope=\"col\">Status</th>"}</tr></thead><tbody>`;
  const rows = items.map(item => `<tr>
    <td>${escapeHtml(readableDate(item.txnDate))}</td><td>${escapeHtml(item.rawDescription)}</td>
    <td>${escapeHtml(item.categoryName || "Uncategorized")}</td><td class="money-cell">${escapeHtml(money(item.amount))}</td>
    <td class="${review ? "confidence-cell" : ""}">${review ? `<div class="confidence-display"><div class="confidence-meter" role="meter" aria-label="Classification confidence for ${escapeHtml(item.rawDescription)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(Number(item.confidenceScore || 0) * 100)}"><span style="--confidence:${Math.max(0, Math.min(100, Number(item.confidenceScore || 0) * 100))}%"></span></div><span class="confidence-value">${Math.round(Number(item.confidenceScore || 0) * 100)}%</span></div>` : `${Math.round(Number(item.confidenceScore || 0) * 100)}%`}</td>
    ${review ? `<td>${statusMarkup(item.status)}</td>` : ""}
    <td>${review ? `<form class="review-controls" data-id="${Number(item.id)}"><label class="sr-only" for="category-${Number(item.id)}">Correct category for ${escapeHtml(item.rawDescription)}</label><select id="category-${Number(item.id)}" name="categoryId" required>${categoryOptions(item.categoryId)}</select><button class="button button-secondary" type="submit">Save</button></form>` : statusMarkup(item.status)}</td>
  </tr>`).join("");
  return `${header}${rows}</tbody></table></div>`;
}

async function ensureCategories() {
  if (!state.categories.length) state.categories = await request("/categories");
  return state.categories;
}

function categoryOptions(selectedId) {
  return state.categories.map(category => `<option value="${Number(category.id)}" ${Number(category.id) === Number(selectedId) ? "selected" : ""}>${escapeHtml(category.name)}</option>`).join("");
}

async function loadReview() {
  const [items] = await Promise.all([request("/review-queue"), ensureCategories()]);
  $("#queue-total").textContent = `${items.length.toLocaleString("en-IN")} items`;
  $("#review-count").textContent = items.length.toLocaleString("en-IN");
  $("#review-list").innerHTML = items.length ? transactionTable(items, true)
    : '<p class="empty-state">You’re all caught up. New suggestions will appear here.</p>';
  $$(".review-controls").forEach(form => form.addEventListener("submit", async event => {
    event.preventDefault();
    const categoryId = Number(new FormData(form).get("categoryId"));
    try {
      await request(`/transactions/${Number(form.dataset.id)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId })
      });
      announce("Category saved. Your correction has been recorded.");
      await loadReview();
    } catch (error) { announce(error.message, true); }
  }));
}

function pieSlice(cx, cy, radius, startAngle, endAngle, color) {
  const x1 = cx + radius * Math.cos(startAngle);
  const y1 = cy + radius * Math.sin(startAngle);
  const x2 = cx + radius * Math.cos(endAngle);
  const y2 = cy + radius * Math.sin(endAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${color}"><title>${escapeHtml(moneyFromArc(endAngle - startAngle))}</title></path>`;
}

let pieTotal = 0;
function moneyFromArc(angle) { return money((angle / (Math.PI * 2)) * pieTotal); }

function drawPie(categories) {
  const svg = $("#pie-chart");
  const legend = $("#pie-legend");
  const description = '<title id="pie-title">Spending by category</title><desc id="pie-desc">Category amounts are shown in the adjacent table with percentage shares.</desc>';
  const data = categories.filter(item => Number(item.amount) > 0);
  pieTotal = data.reduce((sum, item) => sum + Number(item.amount), 0);
  if (!data.length) {
    svg.innerHTML = `${description}<text x="130" y="110" text-anchor="middle" class="chart-axis">No transaction data yet</text>`;
    legend.innerHTML = "";
    return;
  }
  let angle = -Math.PI / 2;
  svg.innerHTML = description + data.map((item, index) => {
    const next = angle + (Number(item.amount) / pieTotal) * Math.PI * 2;
    const path = pieSlice(130, 110, 83, angle, next, PALETTE[index % PALETTE.length]);
    angle = next;
    return path.replace("<path ", `<path stroke="var(--navy)" stroke-width="1.25" aria-label="${escapeHtml(item.category)}: ${escapeHtml(money(item.amount))}" `);
  }).join("") + '<circle cx="130" cy="110" r="48" fill="var(--paper)"></circle>' +
    `<text x="130" y="104" text-anchor="middle" class="chart-axis">TOTAL</text><text x="130" y="127" text-anchor="middle" class="chart-total">${escapeHtml(money(pieTotal))}</text>`;
  legend.innerHTML = data.map((item, index) => `<span class="legend-item"><i class="legend-swatch" style="background:${PALETTE[index % PALETTE.length]}" aria-hidden="true"></i>${escapeHtml(item.category)}</span>`).join("");
}

function drawBars(months) {
  const svg = $("#bar-chart");
  const description = '<title id="bar-title">Monthly spending</title><desc id="bar-desc">Monthly totals are shown in the adjacent table.</desc>';
  const data = months || [];
  if (!data.length) {
    svg.innerHTML = `${description}<text x="260" y="125" text-anchor="middle" class="chart-axis">No transaction data yet</text>`;
    return;
  }
  const max = Math.max(...data.map(item => Number(item.amount)), 1);
  const left = 82, right = 505, top = 25, bottom = 190;
  const chartHeight = bottom - top, chartWidth = right - left;
  const step = chartWidth / data.length, barWidth = Math.min(38, step * .58);
  let output = "";
  [0, .5, 1].forEach(fraction => {
    const y = bottom - chartHeight * fraction;
    output += `<line x1="${left}" y1="${y}" x2="${right}" y2="${y}" class="chart-grid-line"></line><text x="${left - 7}" y="${y + 4}" text-anchor="end" class="chart-axis">${escapeHtml(chartAxisMoney(max * fraction))}</text>`;
  });
  data.forEach((item, index) => {
    const amount = Number(item.amount);
    const height = chartHeight * amount / max;
    const x = left + step * index + (step - barWidth) / 2;
    const [year, month] = String(item.month).split("-");
    const label = new Date(Number(year), Number(month) - 1).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
    output += `<rect x="${x}" y="${bottom - height}" width="${barWidth}" height="${height}" fill="var(--navy)"><title>${escapeHtml(formatMonth(item.month))}: ${escapeHtml(money(amount))}</title></rect><text x="${x + barWidth / 2}" y="${bottom + 20}" text-anchor="middle" class="chart-axis">${escapeHtml(label)}</text>`;
  });
  svg.innerHTML = description + output;
}

function insightTable(caption, columnHeading, rows, extraHeading = "") {
  const columnCount = extraHeading ? 3 : 2;
  const body = rows || `<tr><td colspan="${columnCount}">No transaction data yet</td></tr>`;
  return `<div class="table-wrap"><table><caption class="sr-only">${caption}</caption><thead><tr><th scope="col">${columnHeading}</th><th class="money-heading" scope="col">Total</th>${extraHeading ? `<th scope="col">${extraHeading}</th>` : ""}</tr></thead><tbody>${body}</tbody></table></div>`;
}

async function loadInsights(month = "") {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  const data = await request(`/insights${query}`);
  state.insightsMonth = data.month || "";
  const monthSelect = $("#insights-month");
  monthSelect.innerHTML = (data.availableMonths || []).length
    ? data.availableMonths.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(formatMonth(value))}</option>`).join("")
    : '<option value="">No transaction months</option>';
  monthSelect.value = data.month || "";
  monthSelect.disabled = !(data.availableMonths || []).length;
  drawPie(data.categoryTotals || []);
  drawBars(data.monthlyTrend || []);
  const categoryTotals = data.categoryTotals || [];
  const total = categoryTotals.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const categoryRows = categoryTotals.map((item, index) => {
    const amount = Number(item.amount || 0);
    const percent = total > 0 ? amount / total * 100 : 0;
    return `<tr><td><span class="legend-item"><i class="legend-swatch" style="background:${PALETTE[index % PALETTE.length]}" aria-hidden="true"></i>${escapeHtml(item.category)}</span></td><td class="money-cell">${escapeHtml(money(amount))}</td><td class="percent-cell">${percent.toFixed(1)}%</td></tr>`;
  }).join("");
  const monthRows = (data.monthlyTrend || []).map(item => `<tr><td>${escapeHtml(formatMonth(item.month))}</td><td class="money-cell">${escapeHtml(money(item.amount))}</td></tr>`).join("");
  $("#category-table").innerHTML = insightTable(
    "Category spending totals for the selected month",
    "Category",
    categoryRows,
    "Share"
  );
  $("#trend-table").innerHTML = insightTable(
    "Monthly spending totals in the selected trend period",
    "Month",
    monthRows
  );
}

async function loadBudgets() {
  const [budgets, transactions, insights] = await Promise.all([
    request("/budgets"), request("/transactions"), request("/insights"), ensureCategories()
  ]);
  $("#budget-category").innerHTML = `<option value="">Choose a category</option>${categoryOptions("")}`;
  $("#budget-total").textContent = `${budgets.length.toLocaleString("en-IN")} budgets`;
  const progress = renderBudgetProgress(budgets, transactions, insights.month, $("#budget-period-note"));
  $("#budget-list").innerHTML = budgets.length
    ? progress.map(({ budget, usage }) => budgetProgressMarkup(budget, usage, true)).join("")
    : '<p class="empty-state">No budgets yet. Add a category and limit using the form.</p>';
  $$(".delete-budget").forEach(button => button.addEventListener("click", async () => {
    try {
      await request(`/budgets/${Number(button.dataset.category)}`, { method: "DELETE" });
      announce("Budget removed.");
      await loadBudgets();
    } catch (error) { announce(error.message, true); }
  }));
}

function parseCsvHeader(line) {
  const values = [];
  let value = "", quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && quoted && line[index + 1] === '"') { value += '"'; index += 1; }
    else if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) { values.push(value.trim()); value = ""; }
    else value += character;
  }
  values.push(value.trim());
  return values.map((header, index) => header.replace(/^\uFEFF/, "") || `Column ${index + 1}`);
}

function populateMapping(headers, errorMessage = "") {
  const selectors = [
    ["#map-date", true], ["#map-description", true], ["#map-amount", false],
    ["#map-debit", false], ["#map-credit", false]
  ];
  selectors.forEach(([selector, required]) => {
    const select = $(selector);
    select.innerHTML = `${required ? '<option value="">Select a column</option>' : '<option value="">Not used</option>'}${headers.map(header => `<option value="${escapeHtml(header)}">${escapeHtml(header)}</option>`).join("")}`;
  });
  const normalize = header => header.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  const find = words => headers.find(header => words.includes(normalize(header)));
  const dateColumn = find(["date", "transaction date", "date of transaction", "txn date", "trans date", "value date", "posting date", "posted date"]);
  $("#map-date").value = dateColumn || "";
  $("#map-description").value = find(["description", "narration", "particulars", "details", "transaction details"]) || "";
  $("#map-amount").value = find(["amount", "transaction amount"]) || "";
  $("#map-debit").value = find(["debit", "withdrawal", "debit amount", "withdrawal amount"]) || "";
  $("#map-credit").value = find(["credit", "deposit", "credit amount", "deposit amount"]) || "";
  $("#mapping-message").textContent = /missing a date column/i.test(errorMessage) || !dateColumn
    ? "No recognizable date column was found. If a column contains transaction dates under another name, select it below; otherwise add a Date or Transaction Date column and upload the CSV again."
    : errorMessage
      ? `We couldn’t match all required columns automatically (${errorMessage}). Confirm the date, description, and amount columns below.`
      : "Choose the columns that contain your transaction details.";
  $("#mapping-panel").hidden = false;
}

async function sendUpload(mapping = null) {
  if (!state.file || state.uploadBusy) return;
  if (!state.file.name.toLowerCase().endsWith(".csv")) {
    announce("Choose a .csv file to continue.", true);
    return;
  }
  if (state.file.size > 5 * 1024 * 1024) {
    announce("This file is larger than the 5 MB limit.", true);
    return;
  }
  state.uploadBusy = true;
  $("#mapping-panel").hidden = true;
  $("#upload-result").hidden = true;
  $("#upload-progress").hidden = false;
  $("#progress-label").textContent = "Sending your statement securely…";
  const progress = $(".progress-track");
  let percent = 9;
  const timer = window.setInterval(() => {
    percent = Math.min(percent + 7, 88);
    $("#progress-fill").style.width = `${percent}%`;
    $("#progress-percent").textContent = `${percent}%`;
    progress.setAttribute("aria-valuenow", String(percent));
  }, 220);
  const form = new FormData();
  form.append("file", state.file);
  if (mapping) Object.entries(mapping).forEach(([key, value]) => {
    if (value) form.append(key, value);
  });
  try {
    const result = await request("/upload", { method: "POST", body: form });
    window.clearInterval(timer);
    $("#progress-fill").style.width = "100%";
    $("#progress-percent").textContent = "100%";
    progress.setAttribute("aria-valuenow", "100");
    $("#progress-label").textContent = "All done";
    $("#upload-result").textContent = `${Number(result.imported)} transactions added. You can review suggestions or see your full history.`;
      if (Number(result.skippedDuplicates) > 0) {
        $("#upload-result").textContent += ` ${Number(result.skippedDuplicates)} duplicate rows skipped.`;
      }
    $("#upload-result").hidden = false;
    announce(`${Number(result.imported)} transactions imported.`);
    try { await loadHome(); }
    catch (error) { announce(`Upload succeeded, but the home view could not refresh: ${error.message}`, true); }
  } catch (error) {
    window.clearInterval(timer);
    $("#upload-progress").hidden = true;
    $("#upload-result").textContent = error.message;
    $("#upload-result").hidden = false;
    announce(error.message, true);
    if (/column|detect|header/i.test(error.message) && state.file) {
      const text = await state.file.text();
      populateMapping(parseCsvHeader(text.split(/\r?\n/, 1)[0] || ""), error.message);
    }
  } finally {
    state.uploadBusy = false;
  }
}

function selectFile(file) {
  if (!file) return;
  state.file = file;
  $("#csv-file").value = "";
  $("#upload-result").hidden = true;
  $("#upload-result").textContent = "";
  $("#mapping-panel").hidden = true;
  $("#drop-zone").querySelector("h2").textContent = file.name;
  $("#drop-zone").querySelector("p").textContent = `${(file.size / 1024).toFixed(1)} KB · ready to upload`;
  sendUpload();
}

function setupUpload() {
  const input = $("#csv-file"), zone = $("#drop-zone");
  $("#choose-file").addEventListener("click", () => input.click());
  input.addEventListener("change", () => selectFile(input.files[0]));
  zone.addEventListener("click", event => { if (!event.target.closest("#choose-file")) input.click(); });
  zone.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); input.click(); }
  });
  ["dragenter", "dragover"].forEach(type => zone.addEventListener(type, event => {
    event.preventDefault(); zone.classList.add("is-dragging");
  }));
  ["dragleave", "drop"].forEach(type => zone.addEventListener(type, event => {
    event.preventDefault(); zone.classList.remove("is-dragging");
  }));
  zone.addEventListener("drop", event => selectFile(event.dataTransfer.files[0]));
  $("#mapping-form").addEventListener("submit", event => {
    event.preventDefault();
    sendUpload({
      dateColumn: $("#map-date").value,
      descriptionColumn: $("#map-description").value,
      amountColumn: $("#map-amount").value,
      debitColumn: $("#map-debit").value,
      creditColumn: $("#map-credit").value
    });
  });
  $("#insights-month").addEventListener("change", event => {
    loadInsights(event.target.value).catch(error => announce(error.message, true));
  });
  $("#budget-form").addEventListener("submit", async event => {
    event.preventDefault();
    const categoryId = Number($("#budget-category").value);
    const limit = Number($("#budget-limit").value);
    if (!categoryId || !Number.isFinite(limit) || limit <= 0) {
      announce("Choose a category and enter a positive limit.", true);
      return;
    }
    try {
      await request("/budgets", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId, limit, period: $("#budget-period").value })
      });
      $("#budget-form").reset();
      announce("Your budget is saved.");
      await loadBudgets();
    } catch (error) { announce(error.message, true); }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  $("#today-label").textContent = new Date().toLocaleDateString("en-IN", {
    weekday: "short", day: "numeric", month: "short"
  });
  $$(".nav-link").forEach(button => button.addEventListener("click", () => setScreen(button.dataset.screen)));
  $$("[data-go]").forEach(button => button.addEventListener("click", () => setScreen(button.dataset.go)));
  $(".brand").addEventListener("click", event => { event.preventDefault(); setScreen("home"); });
  setupProfile();
  setupUpload();
  setScreen("home");
});
