import React from "react";
import { ArrowDownLeft, ArrowUpRight, PiggyBank, Info } from "lucide-react";
import { Link } from "react-router-dom";
import { money, readableDate, isIncomeTransaction, merchantDisplayName, localizedCategoryName,
  categoryStyleClass, spendingForBudget, getHumanAiReason } from "../utils/finance";
import { Empty } from "./Common";

export function StatCard({ label, value, foot, kind = "spend", negative }) {
  const Icon = { spend: ArrowUpRight, income: ArrowDownLeft, saved: PiggyBank }[kind];
  return <article className={"stat-card stat-" + kind + (kind === "income" ? " stat-card-income" : "") + (negative ? " is-negative" : "")}>
    <Icon className="stat-icon" size={34} strokeWidth={1.8}/>
    <span className="stat-label">{label}</span><strong className="stat-value">{value}</strong><span className="stat-foot">{foot}</span>
  </article>;
}
export function TransactionRow({ item }) {
  const income = isIncomeTransaction(item);
  const category = item.categoryName || "Uncategorized";
  const name = merchantDisplayName(item);
  return <article className="transaction-row transaction-row-card">
    <span className={"transaction-avatar " + categoryStyleClass(category, income)} aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
    <div className="transaction-main"><p className="transaction-description">{name}</p><p className="transaction-raw">{item.rawDescription}</p></div>
    <div className="transaction-side"><strong className={"transaction-amount" + (income ? " is-income" : "")}>
      {income ? "+" : "−"}{money(Math.abs(Number(item.amount || 0)))}</strong>
      <div className="transaction-meta"><span className={"category-chip " + categoryStyleClass(category, income)}>{localizedCategoryName(category)}</span>
        {item.status === "auto" && <span className="auto-pill">auto</span>}<span>{readableDate(item.txnDate)}</span>
        <span className="reason-tip"><button className="reason-tip-button" aria-label="Category explanation"><Info size={13}/></button>
          <span className="reason-tooltip" role="tooltip">{getHumanAiReason(item)}</span></span>
      </div>
    </div>
  </article>;
}
export function BudgetMeter({ budget, transactions, month, children }) {
  const spent = spendingForBudget(budget, transactions, month);
  const limit = Number(budget.limit || 0);
  const percent = limit > 0 ? Math.max(0, Math.round(spent / limit * 100)) : 0;
  return <article className={children ? "budget-item" : "home-budget-item"}>
    <div className="home-budget-head"><strong>{localizedCategoryName(budget.categoryName)}</strong>
      {children || <span className="soft-pill">{budget.period}</span>}</div>
    <div className="home-budget-copy"><span>{money(spent)} of {money(limit)}</span><strong>{percent}%</strong></div>
    <div className={"budget-meter " + (percent >= 100 ? "is-over" : percent >= 80 ? "is-near" : "")}
      role="progressbar" aria-label={budget.categoryName} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(percent, 100)}>
      <span style={{ "--progress": Math.min(percent, 100) + "%" }}/></div>
  </article>;
}
export function RecentTransactions({ items }) {
  return <section className="panel recent-panel">
    <div className="panel-heading"><div><p className="eyebrow">LATEST ACTIVITY</p><h2>Recent transactions</h2></div>
      <Link className="text-link" to="/history">View all →</Link></div>
    <div className="transaction-list">{items.length ? items.slice(0, 5).map(item => <TransactionRow key={item.id} item={item}/>) :
      <Empty>No transactions yet. <Link to="/upload">Upload a statement</Link></Empty>}</div>
  </section>;
}
