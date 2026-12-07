import { useMemo, useState } from "react";
import { CheckCircle2, CreditCard, ExternalLink, Info, Lock, ShieldCheck } from "lucide-react";
import { getNetwork } from "../lib/network";
import { lastFour, shortAddr, usd } from "../lib/data";
import { MAX_USD, MIN_USD, PRESETS_USD, onrampReady, parseUsd, refundAddressFromMnemonic, requestCheckout, type Checkout } from "../lib/onramp";
import type { Session, View } from "../lib/session";
import { AcctIcon } from "../components/ui";
import { Tip } from "../components/Tip";

type Step = "amount" | "review" | "checkout" | "done";

export default function AddMoney({ s, go }: { s: Session; go: (v: View, symbol?: string) => void }) {
  const demo = s.mode === "demo";
  const network = demo ? "mainnet" : getNetwork();
  const ready = demo || onrampReady(network);
  const dollar = s.snapshot!.accounts.find(a => a.symbol === "qUSDC");

  const [amount, setAmount] = useState("100");
  const [step, setStep] = useState<Step>("amount");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkout, setCheckout] = useState<Checkout | null>(null);

  const parsed = useMemo(() => parseUsd(amount), [amount]);

  const toReview = () => {
    if (!parsed.ok) { setErr(parsed.reason); return; }
    setErr(""); setStep("review");
  };

  const start = async () => {
    if (!parsed.ok) return;
    setBusy(true); setErr("");
    try {
      if (demo) {
        await new Promise(r => setTimeout(r, 700));
        setCheckout({ url: "", depositAddress: "0x5a1c…demo", sandbox: true });
      } else {
        const mnemonic = s.wallet?.mnemonic;
        if (!mnemonic) throw new Error("Sign out and back in with your password to add money.");
        setCheckout(await requestCheckout({ network, recipient: s.wallet!.publicKey.toLowerCase(), refundTo: refundAddressFromMnemonic(mnemonic), amountUsd: parsed.value }));
      }
      setStep("checkout");
    } catch (x) {
      setErr((x as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="page">
      <h1>Add money</h1>
      <p className="lede">Use a debit or credit card to add dollars to your Dollar Account.</p>
      <div className="grid">
        <div className="card card-pad" style={{ padding: 28 }}>
          {err && <div className="error">{err}</div>}

          {!ready && (
            <div className="notice" style={{ marginBottom: 18 }}>
              <Info size={18} style={{ flexShrink: 0 }} />
              <div>Card purchases are coming soon. Until then, you can receive USDC from another account on your Receive screen.</div>
            </div>
          )}

          {step === "amount" && (
            <>
              <div className="field">
                <label>How much would you like to add?</label>
                <div className="amount-wrap">
                  <span className="usd-sign">$</span>
                  <input className="input amount-usd" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Amount in U.S. dollars" disabled={!ready} />
                  <span className="prefix">USD</span>
                </div>
                <div className="preset-row">
                  {PRESETS_USD.map(p => (
                    <button key={p} className={`chip ${amount === String(p) ? "active" : ""}`} onClick={() => setAmount(String(p))} disabled={!ready}>${p}</button>
                  ))}
                </div>
                <span className="hint">Between ${MIN_USD} and ${MAX_USD.toLocaleString()} per purchase.</span>
              </div>
              <div className="field">
                <label>Pay with</label>
                <div className="pay-method"><CreditCard size={18} /><div><div style={{ fontWeight: 600 }}>Debit or credit card</div><div className="small muted">Also Apple Pay and Google Pay, where available</div></div></div>
              </div>
              <div className="field">
                <label>Deposit to</label>
                <div className="pay-method">{dollar && <AcctIcon a={dollar} size={34} />}<div><div style={{ fontWeight: 600 }}>Dollar Account …{lastFour(s.address)}</div><div className="small muted">Balance {dollar ? usd(dollar.balance) : "—"}</div></div></div>
              </div>
              <button className="btn btn-primary btn-block" onClick={toReview} disabled={!ready}>Continue</button>
            </>
          )}

          {step === "review" && parsed.ok && (
            <>
              <h2 style={{ marginTop: 0, fontSize: 18 }}>Review</h2>
              <div className="review">
                <div className="review-row"><span>You pay</span><span>{usd(parsed.value)} plus card fees</span></div>
                <div className="review-row"><span>Deposit to</span><span>Dollar Account …{lastFour(s.address)}</span></div>
                <div className="review-row"><span>Card processing</span><span>MoonPay</span></div>
                <div className="review-row"><span>Fees <Tip label="About fees" text="MoonPay charges a card processing fee and shows the exact amount before you pay. Banyan adds no fee." /></span><span>Shown by MoonPay before you pay</span></div>
                <div className="review-row"><span>Arrives</span><span>Usually within 15 minutes</span></div>
              </div>
              <div className="notice" style={{ marginTop: 16 }}>
                <ShieldCheck size={18} style={{ flexShrink: 0 }} />
                <div>MoonPay may ask you to verify your identity the first time. Your card details go to MoonPay only. Banyan never sees them.</div>
              </div>
              <div className="row" style={{ marginTop: 20 }}>
                <button className="btn btn-secondary" onClick={() => setStep("amount")} disabled={busy}>Edit</button>
                <button className="btn btn-primary" style={{ flex: 1 }} onClick={start} disabled={busy}>{busy ? "Opening secure checkout…" : "Continue to secure checkout"}</button>
              </div>
            </>
          )}

          {step === "checkout" && checkout && parsed.ok && (
            <>
              <div className="row" style={{ marginBottom: 12 }}>
                <Lock size={16} />
                <div style={{ fontWeight: 600 }}>Secure checkout by MoonPay</div>
                <div className="spacer" />
                {checkout.sandbox && <span className="badge pending">Test mode</span>}
              </div>
              {checkout.sandbox && !demo && (
                <div className="notice warn" style={{ marginBottom: 12 }}>
                  <Info size={18} style={{ flexShrink: 0 }} />
                  <div>Test mode: use MoonPay's test card. No real money moves, and nothing will arrive in your Dollar Account.</div>
                </div>
              )}
              {demo ? (
                <div className="checkout-frame checkout-demo">
                  <CreditCard size={28} />
                  <div style={{ fontWeight: 600, marginTop: 8 }}>MoonPay checkout opens here</div>
                  <div className="small muted" style={{ maxWidth: 300 }}>Demo mode: no checkout is loaded and no money moves.</div>
                  <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setStep("done")}>Simulate a completed payment</button>
                </div>
              ) : (
                <iframe className="checkout-frame" src={checkout.url} title="MoonPay checkout" allow="accelerometer; autoplay; camera; gyroscope; payment; clipboard-write" />
              )}
              <div className="row small muted" style={{ marginTop: 12, flexWrap: "wrap" }}>
                <span>Deposit address <Tip label="About the deposit address" text="MoonPay sends USDC to this address on the Base network. It can only forward the money to your Dollar Account, and nobody else can move it. MoonPay should show the same address." />: <span className="mono">{shortAddr(checkout.depositAddress)}</span></span>
                <div className="spacer" />
                {!demo && <a className="btn-link" href={checkout.url} target="_blank" rel="noopener noreferrer">Open in a new tab <ExternalLink size={13} /></a>}
              </div>
              {!demo && (
                <div className="row" style={{ marginTop: 16 }}>
                  <button className="btn btn-secondary" onClick={() => setStep("amount")}>Cancel</button>
                  <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => setStep("done")}>I've finished paying</button>
                </div>
              )}
            </>
          )}

          {step === "done" && parsed.ok && (
            <div style={{ textAlign: "center", padding: "12px 0" }}>
              <div className="success-mark"><CheckCircle2 size={30} /></div>
              <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>Your money is on the way</h2>
              <p className="muted" style={{ marginTop: 0 }}>Once MoonPay confirms your payment, {usd(parsed.value)} (less card fees) usually reaches your Dollar Account within 15 minutes. Your balance updates on its own.</p>
              {demo && <p className="small muted">Demo mode: no real payment was made.</p>}
              <div className="row" style={{ justifyContent: "center", marginTop: 20 }}>
                <button className="btn btn-secondary" onClick={() => go("activity", "qUSDC")}>View Dollar Account</button>
                <button className="btn btn-primary" onClick={() => go("accounts")}>Done</button>
              </div>
            </div>
          )}
        </div>

        <div className="stack">
          {dollar && (
            <div className="card card-pad">
              <div className="row"><AcctIcon a={dollar} size={36} /><div><div style={{ fontWeight: 600 }}>{dollar.title}</div><div className="small muted">{dollar.subtitle}</div></div></div>
              <div style={{ fontSize: 24, fontWeight: 600, marginTop: 14 }}>{usd(dollar.balance)}</div>
              <div className="small muted">Available balance</div>
            </div>
          )}
          <div className="card card-pad small" style={{ lineHeight: 1.55 }}>
            <div className="row" style={{ fontWeight: 600, marginBottom: 6, gap: 8 }}><Info size={16} /> How it works</div>
            <ol style={{ margin: 0, paddingLeft: 18, color: "var(--ink-2)" }}>
              <li>You pay by card in MoonPay's secure checkout.</li>
              <li>MoonPay buys USDC, a digital dollar, for you.</li>
              <li>It's moved onto RougeChain and lands in your Dollar Account, 1 USDC for $1.</li>
            </ol>
            <div className="muted" style={{ marginTop: 10 }}>Card purchases are provided by MoonPay, subject to its terms and availability in your area. Digital assets are not bank deposits and are not FDIC insured.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
