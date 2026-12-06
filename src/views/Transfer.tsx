import { useState } from "react";
import { isRougeAddress } from "@rougechain/sdk";
import { CheckCircle2, Info, ShieldCheck } from "lucide-react";
import { rc, getNetwork, NETWORKS } from "../lib/network";
import { fmtAmount, lastFour, shortAddr, usd } from "../lib/data";
import type { Session, View } from "../lib/session";
import { AcctIcon } from "../components/ui";
import { Tip } from "../components/Tip";

const FEE_XRGE = 1; // network fee, paid in XRGE (SDK default)

function toUnits(amount: string, symbol: string, decimals: number): number {
  if (symbol === "XRGE") {
    if (!/^\d+$/.test(amount)) throw new Error("XRGE amounts must be whole numbers.");
    return Number(amount);
  }
  const [w, f = ""] = amount.split(".");
  if (f.length > decimals) throw new Error(`${symbol} supports up to ${decimals} decimal places.`);
  return Number(BigInt(w || "0") * 10n ** BigInt(decimals) + BigInt((f + "0".repeat(decimals)).slice(0, decimals) || "0"));
}

const DECIMALS: Record<string, number> = { XRGE: 0, qBTC: 8, qETH: 6, qUSDC: 6 };

export default function Transfer({ s, go, refresh }: { s: Session; go: (v: View) => void; refresh: () => void }) {
  const accts = s.snapshot!.accounts;
  const [from, setFrom] = useState(accts[0]?.symbol ?? "qUSDC");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState<"form" | "review" | "done">("form");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const acct = accts.find(a => a.symbol === from)!;
  const xrge = accts.find(a => a.symbol === "XRGE")?.balance ?? 0;
  const amt = Number(amount || 0);
  const est = acct?.priceUsd != null ? amt * acct.priceUsd : null;

  const validate = (): string | null => {
    const dest = to.trim();
    if (!isRougeAddress(dest) && !/^[0-9a-f]{3904}$/i.test(dest)) return "Enter a valid RougeChain account number (starts with rouge1).";
    if (dest === s.address) return "You can't send to your own account.";
    if (!(amt > 0)) return "Enter an amount greater than zero.";
    if (from === "XRGE" && !/^\d+$/.test(amount)) return "XRGE amounts must be whole numbers.";
    const need = from === "XRGE" ? amt + FEE_XRGE : amt;
    if (need > acct.balance) return `That's more than your available balance of ${fmtAmount(acct.balance, from)}${from === "XRGE" ? " (including the 1 XRGE network fee)" : ""}.`;
    if (from !== "XRGE" && xrge < FEE_XRGE) return "You need at least 1 XRGE in your XRGE Account to cover the network fee.";
    return null;
  };

  const review = () => {
    const v = validate();
    if (v) { setErr(v); return; }
    setErr(""); setStep("review");
  };

  const send = async () => {
    setBusy(true); setErr("");
    try {
      if (s.mode === "demo") {
        await new Promise(r => setTimeout(r, 900));
      } else {
        const units = toUnits(amount, from, DECIMALS[from] ?? 0);
        const r = await rc().transfer(s.wallet!, { to: to.trim(), amount: units, fee: FEE_XRGE, token: from });
        if (!r.success) throw new Error(r.error || "The network declined this payment.");
      }
      setStep("done");
      refresh();
    } catch (x) {
      setErr((x as Error).message);
    }
    setBusy(false);
  };

  const reset = () => { setTo(""); setAmount(""); setStep("form"); };

  return (
    <div className="page">
      <h1>Send money</h1>
      <p className="lede">Pay anyone with a RougeChain account. Payments usually arrive in seconds.</p>
      <div className="grid">
        <div className="card card-pad" style={{ padding: 28 }}>
          {err && <div className="error">{err}</div>}

          {step === "form" && (
            <>
              <div className="field">
                <label>From</label>
                <select className="input" style={{ width: "100%" }} value={from} onChange={e => setFrom(e.target.value)}>
                  {accts.map(a => (
                    <option key={a.symbol} value={a.symbol}>
                      {a.title} …{lastFour(s.address)} · {a.symbol === "qUSDC" ? usd(a.balance) : fmtAmount(a.balance, a.symbol)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>To (recipient's account number) <Tip label="About account numbers" text="Ask the person for their account number. It starts with rouge1 and they can copy it from their Receive screen." /></label>
                <input className="input mono" placeholder="rouge1…" value={to} onChange={e => setTo(e.target.value)} autoComplete="off" spellCheck={false} />
                <span className="hint">Double-check this. Payments can't be reversed once sent.</span>
              </div>
              <div className="field">
                <label>Amount</label>
                <div className="amount-wrap">
                  <input className="input" inputMode="decimal" placeholder="0.00" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
                  <span className="prefix">{from}</span>
                </div>
                <span className="hint">
                  Available: {fmtAmount(acct.balance, from)}
                  {from !== "qUSDC" && est != null && amt > 0 ? ` · ≈ ${usd(est)}` : ""}
                </span>
              </div>
              <button className="btn btn-primary btn-block" onClick={review}>Review payment</button>
            </>
          )}

          {step === "review" && (
            <>
              <h2 style={{ marginTop: 0, fontSize: 18 }}>Review and confirm</h2>
              <div className="review">
                <div className="review-row"><span>From</span><span>{acct.title} …{lastFour(s.address)}</span></div>
                <div className="review-row"><span>To</span><span className="mono" style={{ fontFamily: "ui-monospace, monospace", fontSize: 13 }}>{shortAddr(to.trim())}</span></div>
                <div className="review-row"><span>Amount</span><span>{fmtAmount(amt, from)}{from !== "qUSDC" && est != null ? ` (≈ ${usd(est)})` : ""}</span></div>
                <div className="review-row"><span>Network fee <Tip label="About the network fee" text="A small fee paid to the computers that run RougeChain. It's always 1 XRGE, taken from your XRGE Account." /></span><span>{FEE_XRGE} XRGE</span></div>
                <div className="review-row"><span>Network</span><span>RougeChain {NETWORKS[getNetwork()].label}</span></div>
                <div className="review-row"><span>Delivery</span><span>Usually within seconds</span></div>
              </div>
              <div className="notice" style={{ marginTop: 16 }}>
                <ShieldCheck size={18} style={{ flexShrink: 0 }} />
                <div>This payment will be signed on your device with a quantum-safe ML-DSA-65 signature and is valid only on RougeChain {NETWORKS[getNetwork()].label}.</div>
              </div>
              <div className="row" style={{ marginTop: 20 }}>
                <button className="btn btn-secondary" onClick={() => setStep("form")} disabled={busy}>Edit</button>
                <button className="btn btn-primary" style={{ flex: 1 }} onClick={send} disabled={busy}>{busy ? "Sending…" : `Send ${fmtAmount(amt, from)}`}</button>
              </div>
            </>
          )}

          {step === "done" && (
            <div style={{ textAlign: "center", padding: "12px 0" }}>
              <div className="success-mark"><CheckCircle2 size={30} /></div>
              <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>Payment sent</h2>
              <p className="muted" style={{ marginTop: 0 }}>{fmtAmount(amt, from)} is on its way to {shortAddr(to.trim())}.</p>
              {s.mode === "demo" && <p className="small muted">Demo mode: no real payment was made.</p>}
              <div className="row" style={{ justifyContent: "center", marginTop: 20 }}>
                <button className="btn btn-secondary" onClick={() => go("activity")}>View activity</button>
                <button className="btn btn-primary" onClick={reset}>Send another</button>
              </div>
            </div>
          )}
        </div>

        <div className="stack">
          {acct && (
            <div className="card card-pad">
              <div className="row"><AcctIcon a={acct} size={36} /><div><div style={{ fontWeight: 600 }}>{acct.title}</div><div className="small muted">{acct.subtitle}</div></div></div>
              <div style={{ fontSize: 24, fontWeight: 600, marginTop: 14 }}>{acct.symbol === "qUSDC" ? usd(acct.balance) : fmtAmount(acct.balance, acct.symbol)}</div>
              <div className="small muted">Available balance</div>
            </div>
          )}
          <div className="card card-pad small" style={{ lineHeight: 1.55 }}>
            <div className="row" style={{ fontWeight: 600, marginBottom: 6, gap: 8 }}><Info size={16} /> Good to know</div>
            <ul style={{ margin: 0, paddingLeft: 18, color: "var(--ink-2)" }}>
              <li>Every payment costs a flat 1 XRGE network fee.</li>
              <li>XRGE is sent in whole numbers only.</li>
              <li>Payments are final. Banyan can't cancel or reverse them.</li>
              <li>Be cautious of anyone pressuring you to send money quickly.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
