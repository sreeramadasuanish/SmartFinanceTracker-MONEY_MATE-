import React, { useState } from "react";
import { Link } from "react-router-dom";
import { finance } from "../services/finance";
import { useResource } from "../hooks/useResource";
import { useWorkspace } from "../context";
import { money, readableDate, localizedCategoryName } from "../utils/finance";
import { Heading, Panel, Resource, Empty } from "../components/Common";

function CategoryForm({ item, categories, review, onSave, busy }) {
  const transfer = String(item.categoryName || "").toLowerCase() === "transfer";
  const [category, setCategory] = useState(review && transfer ? "" : String(item.categoryId || ""));
  return <form className="review-controls" onSubmit={e => { e.preventDefault(); onSave(item.id, Number(category)); }}>
    <select aria-label={"Category for " + item.rawDescription} required value={category} onChange={e => setCategory(e.target.value)}>
      <option value="" disabled>Choose a category</option>
      {categories.map(c => <option key={c.id} value={c.id}>{localizedCategoryName(c.name)}</option>)}
    </select>
    {review && transfer && <small>Confirm Transfer or choose the correct category.</small>}
    <button className="button button-secondary" disabled={busy}>Save</button>
  </form>;
}
function TransactionTable({ items, categories, review, onSave, onDelete, busy }) {
  if (!items.length) return <Empty>{review ? "You’re all caught up." : "No transactions found."}</Empty>;
  return <div className="table-wrap"><table><thead><tr>
    {["Date", "Description", "Category", "Amount", "Confidence", review ? "Your choice" : "Edit category", "Delete"].map(label =>
      <th scope="col" key={label}>{label}</th>)}
  </tr></thead><tbody>{items.map(item => {
    const source = String(item.categorizationSource || "model").toLowerCase();
    return <tr key={item.id}><td>{readableDate(item.txnDate)}</td><td>{item.rawDescription}</td>
      <td>{localizedCategoryName(item.categoryName || "Uncategorized")} <span className={"payee-memory-badge payee-memory-" + source}>{source}</span>
        {review && source === "suggested" && <small className="payee-memory-note">Suggested from your earlier choice</small>}</td>
      <td className="money-cell">{money(item.amount)}</td><td>{Math.round(Number(item.confidenceScore || 0) * 100)}%</td>
      <td><CategoryForm item={item} categories={categories} review={review} onSave={onSave} busy={busy}/></td>
      <td><button className="button button-secondary transaction-delete" disabled={busy} onClick={() => onDelete(item.id)}>Delete</button></td>
    </tr>;
  })}</tbody></table></div>;
}
export function TransactionPage({ review = false }) {
  const { changed, notify, revision, t } = useWorkspace();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("newest");
  const [busy, setBusy] = useState(false);
  const resource = useResource(async () => {
    const [items, categories, history] = await Promise.all([
      review ? finance.review() : finance.transactions(),
      finance.categories(), review ? finance.transactions() : Promise.resolve([])
    ]);
    return { items, categories, learned: history.filter(t => String(t.categorizationSource).toLowerCase() === "remembered") };
  }, [review, revision]);
  async function mutate(action, message) {
    setBusy(true);
    try { await action(); notify(message); changed(); }
    catch (error) { notify(error.message, true); }
    finally { setBusy(false); }
  }
  const save = (id, categoryId) => mutate(() => finance.correct(id, categoryId), "Category saved.");
  const remove = id => {
    if (window.confirm("Delete this transaction? This cannot be undone.")) mutate(() => finance.deleteTransaction(id), "Transaction deleted.");
  };
  const clear = () => {
    if (window.confirm("Clear all reviews?")) mutate(() => finance.clearReview(), "Reviews cleared.");
  };
  return <section className="screen is-visible">
    <Heading title={t(review ? "review-title" : "history-title")}
      subtitle={t(review ? "review-subtitle" : "history-subtitle")}>
      {!review && <Link className="button button-secondary" to="/upload">Upload statement</Link>}
    </Heading>
    <Resource resource={resource}>{({ items, categories, learned }) => {
      const filtered = items.filter(item =>
        String(item.rawDescription || "").toLowerCase().includes(search.toLowerCase()) &&
        (!category || String(item.categoryId) === category)
      ).sort((a, b) => sort === "amount" ? Number(b.amount) - Number(a.amount) :
        (sort === "oldest" ? 1 : -1) * String(a.txnDate).localeCompare(String(b.txnDate)));
      return <>
        <Panel title={t(review ? "transactions-to-review" : "all-transactions")}
          action={<span className="soft-pill">{filtered.length} items</span>} className="table-panel">
          {review && items.length > 0 && <button className="button button-secondary" disabled={busy} onClick={clear}>Clear all reviews</button>}
          <div className="table-filters">
            <input aria-label="Search descriptions" placeholder="Search descriptions" value={search} onChange={e => setSearch(e.target.value)}/>
            <select aria-label="Filter by category" value={category} onChange={e => setCategory(e.target.value)}>
              <option value="">All categories</option>{categories.map(c => <option key={c.id} value={c.id}>{localizedCategoryName(c.name)}</option>)}
            </select>
            <select aria-label="Sort transactions" value={sort} onChange={e => setSort(e.target.value)}>
              <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="amount">Highest amount</option>
            </select>
          </div>
          <TransactionTable items={filtered} categories={categories} review={review} onSave={save} onDelete={remove} busy={busy}/>
        </Panel>
        {review && <Panel title="Reviewed / learning history" className="table-panel">
          {learned.length ? <div className="table-wrap"><table><thead><tr><th>Date</th><th>Description</th><th>Learned category</th><th>Preference</th></tr></thead>
            <tbody>{learned.map(item => <tr key={item.id}><td>{readableDate(item.txnDate)}</td><td>{item.rawDescription}</td>
              <td>{localizedCategoryName(item.categoryName)}</td><td>Learned for future matching transactions</td></tr>)}</tbody></table></div> :
            <Empty>No reviewed transactions yet.</Empty>}
        </Panel>}
      </>;
    }}</Resource>
  </section>;
}
