import React, { useState } from "react";
import { X } from "lucide-react";
import { finance } from "../services/finance";
import { useResource } from "../hooks/useResource";
import { useWorkspace } from "../context";
import { latestTransactionMonth, formatMonth, money, localizedCategoryName } from "../utils/finance";
import { Heading, Panel, Resource, Empty } from "../components/Common";
import { BudgetMeter } from "../components/FinanceCards";

export function Budgets() {
  const { revision, changed, notify, t } = useWorkspace();
  const [category, setCategory] = useState("");
  const [limit, setLimit] = useState("");
  const [period, setPeriod] = useState("monthly");
  const [busy, setBusy] = useState(false);
  const resource = useResource(async () => {
    const [budgets, categories, transactions] = await Promise.all([finance.budgets(), finance.categories(), finance.transactions()]);
    return { budgets, categories, transactions };
  }, [revision]);
  async function save(e) {
    e.preventDefault();
    if (!category || !Number.isFinite(Number(limit)) || Number(limit) <= 0) return;
    setBusy(true);
    try {
      await finance.saveBudget({ categoryId: Number(category), limit: Number(limit), period });
      setCategory(""); setLimit(""); setPeriod("monthly"); changed(); notify("Budget saved.");
    } catch (error) { notify(error.message, true); } finally { setBusy(false); }
  }
  async function remove(id) {
    if (!window.confirm("Delete this budget?")) return;
    setBusy(true);
    try { await finance.deleteBudget(id); changed(); notify("Budget removed."); }
    catch (error) { notify(error.message, true); } finally { setBusy(false); }
  }
  return <section className="screen is-visible">
    <Heading title={t("budgets-title")} subtitle={t("budgets-subtitle")}/>
    <Resource resource={resource}>{({ budgets, categories, transactions }) => {
      const month = latestTransactionMonth(transactions);
      return <div className="budget-layout">
        <Panel title="Create or update a budget" className="budget-form-panel">
          <form className="budget-form" onSubmit={save}>
            <label>Category<select required value={category} onChange={e => setCategory(e.target.value)}>
              <option value="">Choose a category</option>{categories.map(c => <option key={c.id} value={c.id}>{localizedCategoryName(c.name)}</option>)}
            </select></label>
            <label>Limit (INR)<input type="number" min="1" step=".01" required placeholder="e.g. 5,000" value={limit} onChange={e => setLimit(e.target.value)}/></label>
            <label>Reset period<select value={period} onChange={e => setPeriod(e.target.value)}>
              <option value="monthly">Monthly</option><option value="weekly">Weekly</option>
            </select></label>
            <button className="button" disabled={busy}>Save budget →</button>
          </form>
        </Panel>
        <Panel title="Budget progress" note={month ? formatMonth(month) : "Based on available transactions"}
          action={<span className="soft-pill">{budgets.length} budgets</span>}>
          {budgets.length ? budgets.map(b => <BudgetMeter key={b.categoryId} budget={b} transactions={transactions} month={month}>
            <span className="budget-actions"><strong>{money(b.limit)}</strong>
              <button className="icon-button" disabled={busy} aria-label={"Delete " + b.categoryName + " budget"} onClick={() => remove(b.categoryId)}><X size={16}/></button>
            </span>
          </BudgetMeter>) : <Empty>No budgets saved yet.</Empty>}
        </Panel>
      </div>;
    }}</Resource>
  </section>;
}
