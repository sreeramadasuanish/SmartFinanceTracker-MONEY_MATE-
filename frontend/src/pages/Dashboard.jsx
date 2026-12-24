import React, { useState } from "react";
import { Link } from "react-router-dom";
import { finance } from "../services/finance";
import { useResource } from "../hooks/useResource";
import { useWorkspace } from "../context";
import { money, formatMonth, isIncomeTransaction, totals } from "../utils/finance";
import { Heading, Panel, Resource, Empty } from "../components/Common";
import { StatCard, BudgetMeter, RecentTransactions } from "../components/FinanceCards";

export function Dashboard() {
  const { revision, t } = useWorkspace();
  const [selection, setSelection] = useState(null);
  const resource = useResource(async () => {
    const [transactions, budgets, insights] = await Promise.all([finance.transactions(), finance.budgets(), finance.insights()]);
    return { transactions, budgets, insights };
  }, [revision]);
  return <section className="screen is-visible">
    <Resource resource={resource}>{({ transactions, budgets, insights }) => {
      const months = insights.availableMonths || [];
      const current = new Date().toISOString().slice(0, 7);
      const month = selection ?? (months.includes(current) ? current : insights.month || months[0] || "all");
      const items = totals(transactions, month === "all" ? "" : month);
      const income = items.filter(isIncomeTransaction).reduce((sum, item) => sum + Math.abs(Number(item.amount)), 0);
      const spent = items.filter(item => !isIncomeTransaction(item)).reduce((sum, item) => sum + Math.abs(Number(item.amount)), 0);
      const saved = income - spent;
      return <>
        <Heading title={t("home-title")} subtitle={t("home-subtitle")}>
          <label className="month-picker-label">{t("month")}<select value={month} onChange={e => setSelection(e.target.value)}>
            <option value="all">All time</option>{months.map(m => <option key={m} value={m}>{formatMonth(m)}</option>)}
          </select></label>
          <div className="page-heading-actions"><Link className="button" to="/upload">{t("upload-transactions")}</Link></div>
        </Heading>
        <div className="stat-grid" aria-label="Financial summary">
          <StatCard label={t("spent-this-month") + (month === "all" ? " · All time" : " · " + formatMonth(month))} value={money(spent)} foot={t("latest-month")}/>
          <StatCard kind="income" label={t("income")} value={"+" + money(income)} foot={t("income-this-month")}/>
          <StatCard kind="saved" label={t("saved")} value={(saved < 0 ? "−" : "") + money(Math.abs(saved))} negative={saved < 0}
            foot={income ? Math.round(saved / income * 100) + "% of income" : "No income this period"}/>
        </div>
        <div className="content-grid"><RecentTransactions items={items}/>
          <Panel title="Budget status" note={month === "all" ? "All time" : formatMonth(month)}>
            {budgets.length ? budgets.map(b => <BudgetMeter key={b.categoryId} budget={b} transactions={transactions} month={month === "all" ? "" : month}/>) :
              <div className="budget-empty"><p>No budgets saved yet.</p><Link className="button" to="/budgets">Set a budget</Link></div>}
          </Panel>
        </div>
        <Recommendations month={month === "all" ? "" : month} hasTransactions={items.length > 0} revision={revision}/>
      </>;
    }}</Resource>
  </section>;
}
function Recommendations({ month, hasTransactions, revision }) {
  const advice = useResource(() => hasTransactions ? finance.advice(month) : Promise.resolve(null), [month, hasTransactions, revision]);
  return <Panel title="Recommendations" note="Based on your recorded spending and saved budgets. These are planning suggestions, not guarantees." className="recommendation-panel">
    <Resource resource={advice}>{data => data?.adviceList?.length ? <>
      <ul className="recommendation-list">{data.adviceList.map((text, i) => <li key={i}>{text}</li>)}</ul>
      <p className="recommendation-footnote">Rules-based analysis of your uploaded transactions, saved budgets and goals. This is not generative AI or a financial forecast.</p>
    </> : <Empty>{hasTransactions ? "No recommendations available." : "Upload transactions to see recommendations."}</Empty>}</Resource>
  </Panel>;
}
