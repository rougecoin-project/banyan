import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { AlertTriangle, ArrowLeftRight, Check, CheckCircle2, ChevronRight, Copy, CreditCard, ExternalLink, Info, Lock, ShieldCheck } from "lucide-react";
import { getNetwork } from "../lib/network";
import { lastFour, shortAddr, usd } from "../lib/data";
import { MAX_USD, MIN_USD, PRESETS_USD, fetchHealth, onrampReady, parseUsd, refundAddressFromMnemonic, requestCheckout, requestManualAddress, type Checkout, type OnrampHealth, type Provider } from "../lib/onramp";
import type { Session, View } from "../lib/session";
import { AcctIcon } from "../components/ui";
import { Tip } from "../components/Tip";

type Method = Provider | "manual";
type Step = "method" | "amount" | "review" | "checkout" | "manual" | "done";

const DEMO_HEALTH: OnrampHealth = { providers: ["coinbase", "moonpay"], moonpaySandbox: true, manual: ["mainnet"] };
const DEMO_DEPOSIT = "0x5a1c3e0b7d2f9a4c6e8b1d3f5a7c9e0b2d4f6a8c";

const METHODS: Record<Method, { title: string; sub: string }> = {
  coinbase: { title: "Coinbase", sub: "Card, Apple Pay, or your Coinbase balance" },
  moonpay: { title: "MoonPay", sub: "Card, Apple Pay, or Google Pay" },
  manual: { title: "Transfer USDC", sub: "From any wallet or exchange, on the Base network" },
};

function MethodIcon({ m }: { m: Method }) {
  return <div className="method-icon">{m === "manual" ? <ArrowLeftRight size={18} /> : <CreditCard size={18} />}</div>;
}

export default function AddMoney({ s, go }: { s: Session; go: (v: View, symbol?: string) => void }) {
  const demo = s.mode === "demo";
  const network = demo ? "mainnet" : getNetwork();
  const configured = demo || onrampReady(network);
  const dollar = s.snapshot!.accounts.find(a => a.symbol === "qUSDC");

  const [health, setHealth] = useState<OnrampHealth | null>(demo ? DEMO_HEALTH : null);
  const [loading, setLoading] = useState(!demo && configured);
  const [method, setMethod] = useState<Method | null>(null);
  const [amount, setAmount] = useState("100");
  const [step, setStep] = useState<Step>("method");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [deposit, setDeposit] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (demo || !configured) return;
    let live = true;
    fetchHealth().then(h => { if (live) { setHealth(h); setLoading(false); } });
    return () => { live = false; };
  }, [demo, configured]);

  useEffect(() => {
    if (!deposit || deposit === "…") return;
    QRCode.toDataURL(deposit, { margin: 0, width: 200, color: { dark: "#141416", light: "#ffffff" } }).then(setQr);
  }, [deposit]);

  const available: Method[] = [
    ...((health?.providers ?? []).filter(p => p !== "coinbase" || network === "mainnet")),
    ...(health?.manual.includes(network) ? ["manual" as const] : []),
  ];
  const parsed = useMemo(() => parseUsd(amount), [amount]);

  const ids = () => {
    const mnemonic = s.wallet?.mnemonic;
    if (!mnemonic) throw new Error("Sign out and back in with your password to add money.");
    return { network, recipient: s.wallet!.publicKey.toLowerCase(), refundTo: refundAddressFromMnemonic(mnemonic) };
  };

  const choose = async (m: Method) => {
    setMethod(m); setErr("");
    if (m !== "manual") { setStep("amount"); return; }
    setStep("manual"); setDeposit("…"); setQr("");
    try {
      setDeposit(demo ? DEMO_DEPOSIT : await requestManualAddress(ids()));
    } catch (x) {
      setErr((x as Error).message); setStep("method");
    }
  };

  const toReview = () => {
    if (!parsed.ok) { setErr(parsed.reason); return; }
    setErr(""); setStep("review");
  };

  const start = async () => {
    if (!parsed.ok || !method || method === "manual") return;
    setBusy(true); setErr("");
    // Coinbase's checkout can't be embedded: open the tab now, while we still have the tap, then point it at the checkout.
    const tab = method === "coinbase" && !demo ? window.open("", "_blank") : null;
    try {
      const c = demo
        ? { provider: method, url: "", depositAddress: DEMO_DEPOSIT, sandbox: method === "moonpay" }
        : await requestCheckout({ provider: method, ...ids(), amountUsd: parsed.value });
      if (c.provider === "coinbase" && !demo) {
        if (tab) { tab.opener = null; tab.location.href = c.url; }
        else window.open(c.url, "_blank", "noopener");
      }
      setCheckout(c);
      setStep("checkout");
    } catch (x) {
      tab?.close();
      setErr((x as Error).message);
    }
    setBusy(false);
  };

  const copy = async () => {
    await navigator.clipboard.writeText(deposit);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const name = method ? METHODS[method].title : "";

  return (
    <div className="page">
      <h1>Add money</h1>
      <p className="lede">Add dollars to your Dollar Account with a card, or transfer USDC you already have.</p>
      <div className="grid">
        <div className="card card-pad" style={{ padding: 28 }}>
          {err && <div className="error">{err}</div>}

          {step === "method" && (
            <>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>How would you like to add money?</label>
                {loading ? <div className="empty" style={{ padding: 24 }}>Loading options…</div>
                  : available.length === 0 ? (
                    <div className="notice">
                      <Info size={18} style={{ flexShrink: 0 }} />
                      <div>Adding money is coming soon. Until then, you can receive USDC from another RougeChain account on your Receive screen.</div>
                    </div>
                  ) : (
                    <div className="method-list">
                      {available.map(m => (
                        <button key={m} className="method" onClick={() => choose(m)}>
                          <MethodIcon m={m} />
                          <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                            <div style={{ fontWeight: 600 }}>{METHODS[m].title}</div>
                            <div className="small muted">{METHODS[m].sub}</div>
                          </div>
                          {m === "moonpay" && health?.moonpaySandbox && <span className="badge pending">Test mode</span>}
                          <ChevronRight size={18} color="#9aa7b8" />
                        </button>
                      ))}
                    </div>
                  )}
              </div>
              <div className="small muted" style={{ marginTop: 14 }}>Deposits go to your Dollar Account …{lastFour(s.address)}. Banyan adds no fee.</div>
            </>
          )}

          {step === "amount" && (
            <>
              <div className="field">
                <label>How much would you like to add?</label>
                <div className="amount-wrap">
                  <span className="usd-sign">$</span>
                  <input className="input amount-usd" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Amount in U.S. dollars" />
                  <span className="prefix">USD</span>
                </div>
                <div className="preset-row">
                  {PRESETS_USD.map(p => (
                    <button key={p} className={`chip ${amount === String(p) ? "active" : ""}`} onClick={() => setAmount(String(p))}>${p}</button>
                  ))}
                </div>
                <span className="hint">Between ${MIN_USD} and ${MAX_USD.toLocaleString()} per purchase.</span>
              </div>
              <div className="field">
                <label>Pay with</label>
                <div className="pay-method"><MethodIcon m={method!} /><div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{name}</div><div className="small muted">{METHODS[method!].sub}</div></div><button className="btn-link small" onClick={() => setStep("method")}>Change</button></div>
              </div>
              <div className="field">
                <label>Deposit to</label>
                <div className="pay-method">{dollar && <AcctIcon a={dollar} size={34} />}<div><div style={{ fontWeight: 600 }}>Dollar Account …{lastFour(s.address)}</div><div className="small muted">Balance {dollar ? usd(dollar.balance) : "—"}</div></div></div>
              </div>
              <button className="btn btn-primary btn-block" onClick={toReview}>Continue</button>
            </>
          )}

          {step === "review" && parsed.ok && (
            <>
              <h2 style={{ marginTop: 0, fontSize: 18 }}>Review</h2>
              <div className="review">
                <div className="review-row"><span>You pay</span><span>{usd(parsed.value)} plus fees</span></div>
                <div className="review-row"><span>Deposit to</span><span>Dollar Account …{lastFour(s.address)}</span></div>
                <div className="review-row"><span>Payment by</span><span>{name}</span></div>
                <div className="review-row"><span>Fees <Tip label="About fees" text={`${name} charges a processing fee and shows the exact amount before you pay. Banyan adds no fee.`} /></span><span>Shown by {name} before you pay</span></div>
                <div className="review-row"><span>Arrives</span><span>Usually within 15 minutes</span></div>
              </div>
              <div className="notice" style={{ marginTop: 16 }}>
                <ShieldCheck size={18} style={{ flexShrink: 0 }} />
                <div>{name} may ask you to verify your identity the first time. Your card details go to {name} only. Banyan never sees them.{method === "coinbase" ? " Coinbase's checkout opens in a new tab." : ""}</div>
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
                <div style={{ fontWeight: 600 }}>Secure checkout by {name}</div>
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
                  <div style={{ fontWeight: 600, marginTop: 8 }}>{checkout.provider === "coinbase" ? "Coinbase checkout opens in a new tab" : "MoonPay checkout opens here"}</div>
                  <div className="small muted" style={{ maxWidth: 300 }}>Demo mode: no checkout is loaded and no money moves.</div>
                  <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setStep("done")}>Simulate a completed payment</button>
                </div>
              ) : checkout.provider === "moonpay" ? (
                <iframe className="checkout-frame" src={checkout.url} title="MoonPay checkout" allow="accelerometer; autoplay; camera; gyroscope; payment; clipboard-write" />
              ) : (
                <div className="checkout-frame checkout-demo">
                  <ExternalLink size={28} />
                  <div style={{ fontWeight: 600, marginTop: 8 }}>Finish paying in the Coinbase tab</div>
                  <div className="small muted" style={{ maxWidth: 320 }}>Come back here when you're done. If the tab didn't open, use the button below. The link works once and expires in 5 minutes.</div>
                  <a className="btn btn-secondary" style={{ marginTop: 16 }} href={checkout.url} target="_blank" rel="noopener noreferrer">Open Coinbase checkout</a>
                </div>
              )}
              <div className="row small muted" style={{ marginTop: 12, flexWrap: "wrap" }}>
                <span>Deposit address <Tip label="About the deposit address" text={`${name} sends USDC to this address on the Base network. It can only forward the money to your Dollar Account, and nobody else can move it. ${name} should show the same address.`} />: <span className="mono">{shortAddr(checkout.depositAddress)}</span></span>
                <div className="spacer" />
                {!demo && checkout.provider === "moonpay" && <a className="btn-link" href={checkout.url} target="_blank" rel="noopener noreferrer">Open in a new tab <ExternalLink size={13} /></a>}
              </div>
              {!demo && (
                <div className="row" style={{ marginTop: 16 }}>
                  <button className="btn btn-secondary" onClick={() => setStep("method")}>Cancel</button>
                  <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => setStep("done")}>I've finished paying</button>
                </div>
              )}
            </>
          )}

          {step === "manual" && (
            <div style={{ textAlign: "center" }}>
              <h2 style={{ marginTop: 0, fontSize: 18 }}>Send USDC on Base to this address</h2>
              <div className="qr" style={{ margin: "14px auto 0" }}>{qr ? <img src={qr} width={200} height={200} alt="QR code for your USDC deposit address" /> : <div style={{ width: 200, height: 200 }} />}</div>
              <div className="addr-box" style={{ maxWidth: 480, margin: "16px auto 0" }}>{deposit}</div>
              <button className="btn btn-primary" style={{ marginTop: 14, minWidth: 220 }} onClick={copy} disabled={deposit === "…"}>
                {copied ? <><Check size={16} /> Copied</> : <><Copy size={16} /> Copy deposit address</>}
              </button>
              <div className="notice warn" style={{ marginTop: 20, textAlign: "left" }}>
                <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                <div>
                  <strong>Send only USDC, on the Base network.</strong> Other coins, or USDC on another network like Ethereum or Solana, won't reach your Dollar Account and may be lost. In your exchange, pick <strong>Base</strong> as the withdrawal network.
                </div>
              </div>
              <div className="review" style={{ marginTop: 16, textAlign: "left" }}>
                <div className="review-row"><span>Coin</span><span>USDC</span></div>
                <div className="review-row"><span>Network</span><span>Base</span></div>
                <div className="review-row"><span>Minimum</span><span>1 USDC</span></div>
                <div className="review-row"><span>Rate</span><span>1 USDC = $1</span></div>
                <div className="review-row"><span>Arrives</span><span>Usually within 15 minutes</span></div>
                <div className="review-row"><span>Credited to</span><span>Dollar Account …{lastFour(s.address)}</span></div>
              </div>
              <div className="small muted" style={{ marginTop: 12, textAlign: "left" }}>This address is yours alone and you can reuse it. Money sent here can only go to your Dollar Account. {demo ? "Demo mode: this is a sample address. Don't send money to it." : ""}</div>
              <div className="row" style={{ justifyContent: "center", marginTop: 18 }}>
                <button className="btn btn-secondary" onClick={() => setStep("method")}>Back</button>
                <button className="btn btn-primary" onClick={() => go("activity", "qUSDC")}>View Dollar Account</button>
              </div>
            </div>
          )}

          {step === "done" && parsed.ok && (
            <div style={{ textAlign: "center", padding: "12px 0" }}>
              <div className="success-mark"><CheckCircle2 size={30} /></div>
              <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>Your money is on the way</h2>
              <p className="muted" style={{ marginTop: 0 }}>Once {name} confirms your payment, {usd(parsed.value)} (less fees) usually reaches your Dollar Account within 15 minutes. Your balance updates on its own.</p>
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
              <li>You pay by card with Coinbase or MoonPay, or send USDC you already have.</li>
              <li>The USDC, a digital dollar, goes to your personal deposit address on Base.</li>
              <li>It's moved onto RougeChain and lands in your Dollar Account, 1 USDC for $1.</li>
            </ol>
            <div className="muted" style={{ marginTop: 10 }}>Card purchases are provided by Coinbase and MoonPay, subject to their terms and availability in your area. Digital assets are not bank deposits and are not FDIC insured.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
