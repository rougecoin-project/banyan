import tileImg from "../assets/banyan-tile.webp";
import glyphImg from "../assets/banyan-glyph.webp";
/** Banyan mark: the user's own logo (green tile, white circuit banyan). `bare` = white tree-only glyph for faint watermarks. */
export function YinYang({ size = 30, className, bare = false }: { size?: number; className?: string; ink?: string; paper?: string; bare?: boolean }) {
  return <img className={className} src={bare ? glyphImg : tileImg} width={size} height={size} alt="Banyan" draggable={false} style={{ display: "block" }} />;
}

import { ArrowDownLeft, ArrowUpRight, Repeat } from "lucide-react";
import { type Account, type Activity, fmtAmount, fmtDate, shortAddr, usd } from "../lib/data";

export function AcctIcon({ a, size = 42 }: { a: Pick<Account, "symbol" | "color">; size?: number }) {
  const label = a.symbol === "qUSDC" ? "$" : a.symbol.replace(/^q/, "").slice(0, 4);
  const tone: Record<string, string> = { "#141416": " tone-accent", "#FFFFFF": " light", "#3A3A3F": " tone-2", "#8A8A90": " tone-3" };
  return <div className={`acct-icon${tone[a.color.toUpperCase()] ?? ""}`} style={{ background: a.color, width: size, height: size }}>{label}</div>;
}

export function TxRow({ t, price }: { t: Activity; price?: number | null }) {
  const Icon = t.kind === "Exchange" ? Repeat : t.direction === "in" ? ArrowDownLeft : ArrowUpRight;
  const verb = t.direction === "in" ? "Received" : "Sent";
  const title = t.kind === "Transfer" ? `${verb} ${t.symbol === "qUSDC" ? "dollars" : t.symbol}` : t.kind;
  const sign = t.direction === "in" ? "+" : "−";
  return (
    <div className="tx">
      <div className={`tx-icon ${t.direction}`}><Icon size={18} /></div>
      <div className="tx-main">
        <div className="tx-title">{title}</div>
        <div className="tx-sub">
          {fmtDate(t.time)} · {t.direction === "in" ? "From" : "To"} {shortAddr(t.counterparty)}
        </div>
      </div>
      <div>
        <div className={`tx-amt ${t.direction}`}>
          {t.amount == null ? "—" : t.symbol === "qUSDC" ? `${sign}${usd(t.amount)}` : `${sign}${fmtAmount(t.amount, t.symbol)}`}
        </div>
        <div style={{ textAlign: "right", marginTop: 4 }}>
          {t.status === "Pending" ? <span className="badge pending">Pending</span>
            : price != null && t.amount != null && t.symbol !== "qUSDC" ? <span className="small muted">≈ {usd(t.amount * price)}</span>
            : <span className="badge ok">Completed</span>}
        </div>
      </div>
    </div>
  );
}
