import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";

export function Panel({ title, note, action, children, className = "" }) {
  return <section className={"panel " + className}>
    {title && <div className="panel-heading"><div><h2>{title}</h2>{note && <p className="panel-note">{note}</p>}</div>{action}</div>}
    {children}
  </section>;
}
export function Heading({ title, subtitle, children }) {
  return <div className="page-heading"><div><h1>{title}</h1><p className="page-subtitle">{subtitle}</p></div>{children}</div>;
}
export function Resource({ resource, children }) {
  if (resource.loading) return <p className="loading-state" role="status">Loading…</p>;
  if (resource.error) return <p className="empty-state" role="alert">{resource.error} <button className="text-link" onClick={resource.reload}>Try again</button></p>;
  return children(resource.data);
}
export function Empty({ children }) { return <p className="empty-state">{children}</p>; }
export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className="settings-dialog" onClose={onClose}>
    <div className="settings-heading"><h2>{title}</h2><button className="icon-button" aria-label="Close" onClick={onClose}><X size={17}/></button></div>
    {children}
  </dialog>;
}
export function MonthSelect({ value, months, onChange }) {
  return <label className="month-picker-label">Month
    <select value={value} onChange={event => onChange(event.target.value)}>
      {months.map(month => <option key={month || "all"} value={month}>{month || "All time"}</option>)}
    </select>
  </label>;
}
