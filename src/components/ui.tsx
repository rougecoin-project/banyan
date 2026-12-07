import tileImg from "../assets/banyan-tile.webp";
import glyphImg from "../assets/banyan-glyph.webp";
/** Banyan mark: the user's own logo (green tile, white circuit banyan). `bare` = white tree-only glyph for faint watermarks. */
export function YinYang({ size = 30, className, bare = false }: { size?: number; className?: string; ink?: string; paper?: string; bare?: boolean }) {
  return <img className={className} src={bare ? glyphImg : tileImg} width={size} height={size} alt="Banyan" draggable={false} style={{ display: "block" }} />;
}

import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Repeat } from "lucide-react";
import { type Account, type Activity, fmtAmount, fmtDate, shortAddr, usd } from "../lib/data";

const GLYPH: Record<string, ReactNode> = {
  qUSDC: <path d="M12 3v18M16.5 7.5c-.8-1.3-2.4-2-4.5-2-2.6 0-4.3 1.3-4.3 3.1 0 4.4 9.1 2.2 9.1 6.8 0 1.9-1.9 3.2-4.6 3.2-2.3 0-4-.8-4.8-2.3" />,
  qBTC: <path d="M8 4v16M11 4v2M11 18v2M8 6h6.2a3 3 0 0 1 0 6H8m0 0h7a3 3 0 0 1 0 6H8" />,
  qETH: <><path d="M12 2.8 5.8 12.3 12 16l6.2-3.7Z" /><path d="M5.8 13.6 12 21.2l6.2-7.6L12 17.3Z" /></>,
  XRGE: <><circle cx="12" cy="12" r="8.2" /><path d="M9.5 16.5v-9h3.6a2.6 2.6 0 0 1 0 5.2H9.5m3.2 0 2.8 3.8" /></>,
};

export function AcctIcon({ a, size = 42 }: { a: Pick<Account, "symbol" | "color">; size?: number }) {
  const g = GLYPH[a.symbol];
  return (
    <div className="acct-icon pro" style={{ width: size, height: size }}>
      {g ? <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{g}</svg>
         : <span style={{ fontSize: size * 0.3 }}>{a.symbol.replace(/^q/, "").slice(0, 3)}</span>}
    </div>
  );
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
