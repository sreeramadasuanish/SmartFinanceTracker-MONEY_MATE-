import React, { useRef, useState } from "react";
import { FileUp, Info, Download } from "lucide-react";
import { Link } from "react-router-dom";
import { finance } from "../services/finance";
import { parseCsvHeader } from "../utils/finance";
import { useWorkspace } from "../context";
import { Heading, Panel } from "../components/Common";

const fields = [
  ["dateColumn", "Date column", ["date", "transaction date", "txn date", "value date", "posting date", "posted date", "date of transaction"], true],
  ["descriptionColumn", "Description column", ["description", "narration", "particulars", "details", "transaction details", "transaction name", "merchant name", "merchant", "payee", "recipient", "beneficiary", "party", "party name", "counterparty", "name", "transaction remarks", "remarks"], true],
  ["amountColumn", "Amount column", ["amount", "transaction amount", "total amount", "transaction value", "amount (inr)"]],
  ["debitColumn", "Debit column", ["debit", "withdrawal", "debit amount", "withdrawal amount"]],
  ["creditColumn", "Credit column", ["credit", "deposit", "credit amount", "deposit amount"]],
  ["directionColumn", "Transaction type column (optional)", ["transaction type", "transaction direction", "direction", "debit credit", "credit debit", "dr cr", "cr dr"]]
];
function defaults(headers) {
  const result = {};
  fields.forEach(([key, , names], index) => {
    result[key] = headers.find(h => names.includes(h.toLowerCase().replace(/[_-]+/g, " ").trim())) || (index < 2 ? headers[index] || "" : "");
  });
  return result;
}
export function UploadPage() {
  const { changed, notify, t } = useWorkspace();
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [duplicates, setDuplicates] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState(null);
  const [mapping, setMapping] = useState(null);
  async function upload(files, columns = null) {
    if (busy || !files.length) return;
    const invalid = files.find(file => !/\.(csv|xls|xlsx|pdf)$/i.test(file.name) || file.size > 5 * 1024 * 1024);
    if (invalid) { notify(invalid.name + ": choose a supported file up to 5 MB.", true); return; }
    setBusy(true); setMapping(null); setResult(null);
    let imported = 0, skipped = 0, completed = 0;
    try {
      for (const file of files) {
        setFileName(file.name);
        try {
          const response = await finance.upload(file, columns, duplicates);
          imported += Number(response?.imported || 0);
          skipped += Number(response?.skippedDuplicates || 0);
          completed++;
        } catch (error) {
          if (/column|detect|header/i.test(error.message) && /\.csv$/i.test(file.name)) {
            const text = await file.text();
            const headers = parseCsvHeader(text.split(/\r?\n/, 1)[0] || "");
            setMapping({ file, headers, values: defaults(headers) });
          }
          throw error;
        }
      }
      setResult({ imported, skipped, completed });
      notify(imported + " transactions imported.");
    } catch (error) {
      setResult({ imported, skipped, completed, error: error.message });
      notify(error.message, true);
    } finally {
      if (completed) changed();
      setBusy(false);
    }
  }
  function select(files) { upload(Array.from(files || [])); }
  function retry(e) {
    e.preventDefault();
    if (!mapping.values.amountColumn && !mapping.values.debitColumn && !mapping.values.creditColumn) {
      notify("Choose an amount, debit or credit column.", true); return;
    }
    upload([mapping.file], mapping.values);
  }
  return <section className="screen is-visible">
    <Heading title={t("upload-title")} subtitle="Upload a CSV, Excel workbook, or text-based PDF bank statement. Review and correct categories any time."/>
    <div className="upload-layout"><Panel className="upload-panel">
      <label className="duplicate-import-option"><input type="checkbox" checked={duplicates} onChange={e => setDuplicates(e.target.checked)}/> Import matching transactions too</label>
      <p className="muted">Enable this when rows are marked duplicate but you still want to add them. This can create repeated transactions.</p>
      <div className={"drop-zone" + (dragging ? " is-dragging" : "")}
        onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); select(e.dataTransfer.files); }}>
        <span className="upload-icon"><FileUp size={20}/></span><h2>{fileName || "Drop a statement here"}</h2>
        <p>CSV, Excel (.xls/.xlsx), or text-based PDF</p>
        <button className="button" disabled={busy} onClick={() => input.current.click()}>Choose statement</button>
        <input ref={input} type="file" hidden multiple accept=".csv,.xls,.xlsx,.pdf" onChange={e => { select(e.target.files); e.target.value = ""; }}/>
        <p className="file-hint">Select multiple files · up to 5 MB each · 1,000 transactions per file</p>
      </div>
      {busy && <div className="upload-progress" role="status">
        <div className="progress-copy">Sending {fileName}…</div>
        <div className="progress-track" role="progressbar" aria-label="Statement upload in progress">
          <span className="progress-indeterminate"/>
        </div>
      </div>}
      {result && <div className={"upload-result" + (result.error ? " auth-error" : "")} role="status">
        {result.imported} transactions added from {result.completed} file(s). {result.skipped > 0 && result.skipped + " duplicates skipped. "}
        {result.error && result.error} {result.imported > 0 && <Link to="/review">Review transactions</Link>}
      </div>}
      {mapping && <div className="mapping-panel"><div><h2>Match your columns</h2><p className="muted">Choose the columns that contain your transaction details.</p></div>
        <form className="mapping-grid" onSubmit={retry}>
          {fields.map(([key, label, , required]) => <label key={key}>{label}
            <select required={required} value={mapping.values[key]} onChange={e => setMapping({ ...mapping, values: { ...mapping.values, [key]: e.target.value } })}>
              {!required && <option value="">Not used</option>}
              {mapping.headers.map((h, i) => <option key={i} value={h}>{h}</option>)}
            </select></label>)}
          <p className="mapping-hint">Date and description are required. Use Amount, or select Debit and/or Credit.</p>
          <button className="button" disabled={busy}>Retry with these columns →</button>
        </form></div>}
    </Panel><aside className="upload-aside"><div className="tip-card"><span className="round-icon"><Info size={20}/></span>
      <h2>Your imports are cumulative.</h2><p>New files add transactions to your account. Earlier transactions stay saved; duplicate rows are skipped.</p></div>
      <a className="sample-link" href="/sample-bank.csv" download><Download size={17}/> Download a sample bank CSV</a></aside>
    </div>
  </section>;
}
