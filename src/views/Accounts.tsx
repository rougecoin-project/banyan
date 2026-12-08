import { Anchor, ArrowDownLeft, ArrowUpRight, CheckCircle2, ChevronRight, CreditCard, Plus, ShieldCheck } from "lucide-react";
import { cardPreview } from "../lib/features";
import { lastFour, usd, fmtAmount } from "../lib/data";
import type { Session, View } from "../lib/session";
import { AcctIcon, TxRow, YinYang } from "../components/ui";
import { Tip } from "../components/Tip";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function Accounts({ s, go }: { s: Session; go: (v: View, symbol?: string) => void }) {
  const snap = s.snapshot!;
  const total = snap.accounts.reduce((t, a) => t + (a.usd ?? 0), 0);
  const priceOf = (sym: string) => snap.accounts.find(a => a.symbol === sym)?.priceUsd ?? null;

  return (
    <div className="page">
      <div className="hello">
        <div>
          <h1>{greeting()}{s.name ? `, ${s.name.split(" ")[0]}` : ""}</h1>
          <div className="muted">Here's where your money stands today.</div>
        </div>
      </div>

      <div className="grid">
        <div className="stack">
          <div className="total" data-tour="total">
            <YinYang className="total-yy" size={260} ink="#ffffff" bare />
            <div>
              <div className="label">Total balance <Tip light label="About your total balance" text="An estimate in U.S. dollars, based on current prices on RougeChain's exchange. Crypto prices change, so this number can move even when you don't." /></div>
              <div className="value">{snap.offline ? "—" : usd(total)}</div>
              <div className="small" style={{ opacity: 0.75, marginTop: 4 }}>{snap.offline ? "Balances unavailable while offline" : `Across ${snap.accounts.length} accounts · estimated value`}</div>
            </div>
            <div className="actions" data-tour="actions">
              <button className="btn btn-secondary" onClick={() => go("addmoney")}><Plus size={16} /> Add money</button>
              <button className="btn btn-secondary" onClick={() => go("transfer")}><ArrowUpRight size={16} /> Send</button>
              <button className="btn btn-secondary" onClick={() => go("receive")}><ArrowDownLeft size={16} /> Receive</button>
            </div>
          </div>

          <div className="card" data-tour="accounts">
            <div className="card-head"><h2>Your accounts <Tip label="About your accounts" text="Each currency has its own account. Assets starting with q, like qUSDC, are USDC, Bitcoin and Ether moved onto RougeChain and backed 1:1." /></h2><span className="small muted">Updated {new Date(snap.updatedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span></div>
            {snap.accounts.map(a => (
              <button key={a.symbol} className="acct" onClick={() => go("activity", a.symbol)}>
                <AcctIcon a={a} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="acct-title">{a.title} <span className="muted" style={{ fontWeight: 400 }}>…{lastFour(s.address)}</span></div>
                  <div className="acct-sub">{a.subtitle}</div>
                </div>
                <div className="acct-bal">
                  <div className="big">{snap.offline ? "—" : a.symbol === "qUSDC" ? usd(a.balance) : usd(a.usd)}</div>
                  {!snap.offline && a.symbol !== "qUSDC" && <div className="sm">{fmtAmount(a.balance, a.symbol)}</div>}
                </div>
                <ChevronRight size={18} color="#9aa7b8" />
              </button>
            ))}
          </div>

          <div className="card">
            <div className="card-head"><h2>Recent activity</h2><button className="btn-link" onClick={() => go("activity")}>See all</button></div>
            {snap.activity.length === 0 ? <div className="empty">No transactions yet. Share your account number to receive your first deposit.</div>
              : snap.activity.slice(0, 5).map(t => <TxRow key={t.id} t={t} price={priceOf(t.symbol)} />)}
          </div>
        </div>

        <div className="stack">
          <div className="card card-pad" data-tour="security">
            <div className="shield">
              <div className="shield-icon"><ShieldCheck size={22} /></div>
              <div>
                <div style={{ fontWeight: 600 }}>Your account is protected</div>
                <div className="small muted" style={{ marginTop: 2 }}>Quantum-safe security is on.</div>
              </div>
            </div>
            <div style={{ marginTop: 14 }}>
              {["Post-quantum payment signatures", "Keys encrypted on this device", "Payments locked to RougeChain " + (snap.chainId.includes("testnet") ? "Testnet" : "Mainnet"), "Auto sign-out when idle"].map(x => (
                <div className="check" key={x}><CheckCircle2 size={17} color="var(--green)" />{x}</div>
              ))}
            </div>
            <button className="btn btn-secondary btn-block" style={{ marginTop: 14 }} onClick={() => go("security")}>Open Security Center</button>
          </div>

          {cardPreview(s) && (
            <button className="card-promo" onClick={() => go("card")}>
              <div className="card-hero-badge"><CreditCard size={13} /> Banyan Card · Preview</div>
              <div className="harbor-promo-title">Spend your dollars anywhere</div>
              <div className="harbor-promo-text">A Visa debit card that spends from a wallet only you control.</div>
              <span className="harbor-promo-cta">See how it works <ChevronRight size={16} /></span>
            </button>
          )}

          <button className="harbor-promo" onClick={() => go("harbor")}>
            <div className="harbor-badge"><Anchor size={13} /> Harbor</div>
            <div className="harbor-promo-title">Running a business?</div>
            <div className="harbor-promo-text">Harbor adds API access, priority network capacity, batch payouts and team controls.</div>
            <span className="harbor-promo-cta">Explore Harbor <ChevronRight size={16} /></span>
          </button>

          <div className="card card-pad">
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Your account number <Tip label="About your account number" text="Works like a bank account number. It's safe to share: people can only send money to it, never take money out." /></div>
            <div className="small muted" style={{ marginBottom: 12 }}>Share this to get paid in any currency Banyan supports.</div>
            <div className="addr-box" style={{ fontSize: 12.5 }}>{s.address}</div>
            <button className="btn btn-secondary btn-block" style={{ marginTop: 12 }} onClick={() => go("receive")}>Show QR code</button>
          </div>

          <div className="small muted" style={{ lineHeight: 1.5 }}>
            Values in U.S. dollars are estimates. {snap.pricesNote} Digital assets are not bank deposits, are not FDIC insured, and can lose value.
          </div>
        </div>
      </div>
    </div>
  );
}
