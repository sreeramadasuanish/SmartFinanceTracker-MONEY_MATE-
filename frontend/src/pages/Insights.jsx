import React, { useState } from "react";
import { finance } from "../services/finance";
import { useResource } from "../hooks/useResource";
import { useWorkspace } from "../context";
import { money, formatMonth, isIncomeTransaction, sumCategoryExpenses, latestTransactionMonth, localizedCategoryName } from "../utils/finance";
import { Heading, Panel, Resource, Empty } from "../components/Common";

const colors = ["#168b80", "#426783", "#b47739", "#8368ab", "#538b9c", "#a15a75", "#728397"];
function Donut({ rows }) {
  const total = rows.reduce((sum, row) => sum + Number(row.amount), 0);
  let offset = 0;
  return <div className="chart-data-layout">
    <div className="chart-visual"><svg className="chart-svg" viewBox="0 0 260 220" role="img" aria-label="Category spending chart">
      <circle cx="130" cy="110" r="75" fill="none" stroke="var(--soft)" strokeWidth="28"/>
      {rows.map((row, i) => {
        const length = total ? row.amount / total * 471.239 : 0;
        const start = offset; offset += length;
        return <circle key={row.category} cx="130" cy="110" r="75" fill="none" stroke={colors[i % colors.length]} strokeWidth="28"
          strokeDasharray={length + " " + (471.239 - length)} strokeDashoffset={-start} transform="rotate(-90 130 110)"/>;
      })}
      <text className="chart-total" x="130" y="114" textAnchor="middle">{money(total)}</text>
    </svg></div>
    <div className="chart-data-table"><table><thead><tr><th>Category</th><th>Amount</th><th>Share</th></tr></thead>
      <tbody>{rows.map((row, i) => <tr key={row.category}><td><span className="legend-item">
        <span className="legend-swatch" style={{ background: colors[i % colors.length] }}/>{localizedCategoryName(row.category)}</span></td>
        <td className="money-cell">{money(row.amount)}</td><td className="percent-cell">{total ? Math.round(row.amount / total * 100) : 0}%</td></tr>)}</tbody></table></div>
  </div>;
}
function Trend({ rows }) {
  const max = Math.max(1, ...rows.map(row => row.amount));
  const width = Math.max(520, rows.length * 65 + 36);
  const step = (width - 36) / Math.max(1, rows.length);
  return <div className="chart-data-layout">
    <div className="chart-visual"><svg className="chart-svg bar-chart" viewBox={"0 0 " + width + " 250"} role="img" aria-label="Monthly spending chart">
      {[40, 90, 140, 190].map(y => <path key={y} d={"M18 " + y + "H" + (width - 18)} className="chart-grid-line"/>)}
      {rows.map((row, i) => {
        const height = row.amount / max * 150;
        return <g key={row.month}><rect x={18 + i * step + step * .2} y={190 - height} width={step * .6} height={height} rx="5" fill={colors[0]}/>
          <text className="chart-axis" x={18 + i * step + step / 2} y="213" textAnchor="middle">{row.month.slice(5)}</text></g>;
      })}
    </svg></div>
    <div className="chart-data-table"><table><thead><tr><th>Month</th><th>Spending</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.month}><td>{formatMonth(row.month)}</td><td className="money-cell">{money(row.amount)}</td></tr>)}</tbody></table></div>
  </div>;
}
export function Insights() {
  const { revision, t } = useWorkspace();
  const [selection, setSelection] = useState("");
  const resource = useResource(async () => {
    const [insights, transactions] = await Promise.all([finance.insights(selection), finance.transactions()]);
    return { insights, transactions };
  }, [selection, revision]);
  return <section className="screen is-visible">
    <Resource resource={resource}>{({ insights, transactions }) => {
      const month = selection || insights.month || latestTransactionMonth(transactions);
      const categories = sumCategoryExpenses(transactions, month).filter(row => row.amount > 0);
      const map = new Map();
      transactions.filter(t => !isIncomeTransaction(t)).forEach(t => {
        const m = String(t.txnDate || "").slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(m)) map.set(m, (map.get(m) || 0) + Math.abs(Number(t.amount || 0)));
      });
      const trend = Array.from(map, ([month, amount]) => ({ month, amount })).sort((a, b) => a.month.localeCompare(b.month));
      return <>
        <Heading title={t("insights-title")} subtitle={t("insights-subtitle")}>
          <label className="month-picker-label">Month<select value={month || ""} onChange={e => setSelection(e.target.value)}>
            {(insights.availableMonths || []).length ? insights.availableMonths.map(m => <option key={m} value={m}>{formatMonth(m)}</option>) : <option value="">No transaction months</option>}
          </select></label>
        </Heading>
        <div className="insight-grid">
          <Panel title="Spending by category" note="Each slice shows this category’s share of monthly spending." className="chart-panel">
            {categories.length ? <Donut rows={categories}/> : <Empty>No spending for this month.</Empty>}</Panel>
          <Panel title="Monthly spending" note="Compare saved transaction totals across available months." className="chart-panel">
            {trend.length ? <Trend rows={trend}/> : <Empty>No monthly totals yet.</Empty>}</Panel>
        </div>
      </>;
    }}</Resource>
  </section>;
}
