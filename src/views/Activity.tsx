import { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import type { Session } from "../lib/session";
import { TxRow } from "../components/ui";

export default function ActivityView({ s, initial }: { s: Session; initial?: string }) {
  const snap = s.snapshot!;
  const [filter, setFilter] = useState<string>(initial ?? "all");
  const [dir, setDir] = useState<"all" | "in" | "out">("all");
  const [q, setQ] = useState("");
  const priceOf = (sym: string) => snap.accounts.find(a => a.symbol === sym)?.priceUsd ?? null;

  const rows = useMemo(() => snap.activity.filter(t =>
    (filter === "all" || t.symbol === filter) &&
    (dir === "all" || t.direction === dir) &&
    (!q || `${t.kind} ${t.counterparty} ${t.symbol} ${t.amount}`.toLowerCase().includes(q.toLowerCase()))
  ), [snap.activity, filter, dir, q]);

  const exportCsv = () => {
    const lines = [["Date", "Type", "Direction", "Currency", "Amount", "Fee (XRGE)", "Counterparty", "Transaction ID", "Block"].join(",")];
    for (const t of rows) lines.push([new Date(t.time).toISOString(), t.kind, t.direction, t.symbol, t.amount ?? "", t.fee, t.counterparty, t.id, t.height].join(","));
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = "banyan-activity.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page">
      <div className="row" style={{ alignItems: "flex-end", marginBottom: 20 }}>
        <div><h1>Activity</h1><div className="muted">Every payment in and out of your accounts.</div></div>
        <div className="spacer" />
        <button className="btn btn-secondary" onClick={exportCsv}><Download size={16} /> Download CSV</button>
      </div>
      <div className="card">
        <div className="filters">
          <button className={`chip ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>All accounts</button>
          {snap.accounts.map(a => (
            <button key={a.symbol} className={`chip ${filter === a.symbol ? "active" : ""}`} onClick={() => setFilter(a.symbol)}>{a.title}</button>
          ))}
          <div className="spacer" />
          <select className="input" style={{ padding: "6px 10px", fontSize: 13 }} value={dir} onChange={e => setDir(e.target.value as typeof dir)}>
            <option value="all">Money in and out</option>
            <option value="in">Money in</option>
            <option value="out">Money out</option>
          </select>
          <div style={{ position: "relative" }}>
            <Search size={15} style={{ position: "absolute", left: 10, top: 9, color: "#9aa7b8" }} />
            <input className="input" style={{ padding: "6px 10px 6px 30px", fontSize: 13, width: 200 }} placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />
          </div>
        </div>
        {rows.length === 0 ? <div className="empty">No transactions match these filters.</div>
          : rows.map(t => <TxRow key={t.id} t={t} price={priceOf(t.symbol)} />)}
      </div>
    </div>
  );
}
