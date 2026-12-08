import { useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, CheckCircle2, ChevronLeft, Coffee, CreditCard, Eye, EyeOff, Fuel, Globe, Info, Lock, ShieldCheck, ShoppingBag, Snowflake, Wallet as WalletIcon, Wifi } from "lucide-react";
import type { Session } from "../lib/session";
import { shortAddr, usd } from "../lib/data";
import { refundAddressFromMnemonic } from "../lib/onramp";
import { Tip } from "../components/Tip";
import { YinYang } from "../components/ui";

/**
 * Banyan Card: PREVIEW ONLY. A design for a Visa debit card issued through Stripe Issuing's
 * stablecoin card program, with Bridge (a Stripe company) handling cardholder verification and
 * pulling funds onchain.
 *
 * Funding model this screen is designed around (Stripe "non-custodial wallet" strategy):
 *  - The card spends USDC on Base from the customer's own Base address, derived from their
 *    24-word recovery phrase (m/44'/60'/0'/0/0, the same address Add money uses for refunds).
 *  - "Move money to card" bridges qUSDC from the Dollar Account back to USDC at that address.
 *  - The customer signs one onchain ERC-20 approval for the program's issuer contract, which caps
 *    what the card can pull. Per-purchase limits are Stripe spending controls, changeable anytime.
 *
 * Nothing here calls Stripe, Bridge or the bridge contract. Every number is sample data, and all
 * state lives in this browser's localStorage.
 */

type Stage = "intro" | "apply" | "pending" | "active";
type Panel = null | { dir: "in" | "out"; step: "amount" | "review" | "done" };

interface CardState {
  stage: Stage;
  balance: number;       // USDC in the card wallet on Base
  approval: number;      // onchain allowance for the issuer contract
  frozen: boolean;
  online: boolean;
  intl: boolean;
  atm: boolean;
  dailyLimit: number;
}

const KEY = "banyan.preview.card.state";
const INITIAL: CardState = { stage: "intro", balance: 0, approval: 5000, frozen: false, online: true, intl: true, atm: false, dailyLimit: 1000 };
const ACTIVE_DEMO: Partial<CardState> = { balance: 412.38 };

const SAMPLE_TX = [
  { icon: Coffee, name: "Blue Bottle Coffee", sub: "Today, 8:14 AM · Apple Pay", amt: 6.75 },
  { icon: ShoppingBag, name: "Whole Foods Market", sub: "Yesterday · Card", amt: 84.12 },
  { icon: Fuel, name: "Shell", sub: "Dec 5 · Card", amt: 41.3 },
  { icon: Globe, name: "Spotify", sub: "Dec 3 · Online", amt: 11.99 },
];

function load(): CardState {
  try { return { ...INITIAL, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return INITIAL; }
}

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!on)}><span /></button>;
}

function CardArt({ name, frozen, reveal }: { name: string; frozen: boolean; reveal: boolean }) {
  return (
    <div className={`bcard${frozen ? " frozen" : ""}`} aria-label="Banyan Card">
      <YinYang className="bcard-yy" size={220} bare />
      <div className="bcard-top">
        <div className="bcard-brand"><YinYang size={26} /> Banyan</div>
        <Wifi size={20} style={{ transform: "rotate(90deg)", opacity: 0.85 }} />
      </div>
      <div className="bcard-chip" />
      <div className="bcard-num">{reveal ? "4000 0582 3194 4821" : "•••• •••• •••• 4821"}</div>
      <div className="bcard-bottom">
        <div>
          <div className="bcard-label">{reveal ? "Expires 09/30 · CVC 123" : "Cardholder"}</div>
          <div className="bcard-name">{name || "Banyan Member"}</div>
        </div>
        <div className="bcard-network">VISA<small>Debit</small></div>
      </div>
      {frozen && <div className="bcard-frost"><Snowflake size={22} /> Frozen</div>}
    </div>
  );
}

export default function Card({ s }: { s: Session }) {
  const [st, setSt] = useState<CardState>(load);
  const [panel, setPanel] = useState<Panel>(null);
  const [amount, setAmount] = useState("100");
  const [reveal, setReveal] = useState(false);
  const [form, setForm] = useState({ first: s.name.split(" ")[0] ?? "", last: s.name.split(" ").slice(1).join(" "), dob: "", street: "", city: "", region: "", zip: "", country: "US", terms: false });

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* ignore */ } }, [st]);
  useEffect(() => {
    if (st.stage !== "pending") return;
    const t = setTimeout(() => setSt(x => ({ ...x, ...ACTIVE_DEMO, stage: "active" })), 2200);
    return () => clearTimeout(t);
  }, [st.stage]);

  const set = (p: Partial<CardState>) => setSt(x => ({ ...x, ...p }));
  const dollar = s.snapshot!.accounts.find(a => a.symbol === "qUSDC")?.balance ?? 0;
  const cardWallet = useMemo(() => {
    if (s.mode === "demo" || !s.wallet?.mnemonic) return "0x7c3f9a21b4e8d06c5a1f2e3d4b5c6a7f8e9d0c1b";
    try { return refundAddressFromMnemonic(s.wallet.mnemonic); } catch { return ""; }
  }, [s]);
  const spendable = Math.min(st.balance, st.approval);

  const amt = Number(amount);
  const max = panel?.dir === "in" ? dollar : st.balance;
  const amtErr = !/^\d{1,6}(\.\d{1,2})?$/.test(amount.trim()) || amt <= 0 ? "Enter a dollar amount, like 100 or 100.50."
    : amt > max ? `You have ${usd(max)} available ${panel?.dir === "in" ? "in your Dollar Account" : "on your card"}.` : "";

  const confirmMove = () => {
    set({ balance: Math.round((st.balance + (panel!.dir === "in" ? amt : -amt)) * 100) / 100 });
    setPanel({ ...panel!, step: "done" });
  };

  const preview = <div className="notice warn"><Info size={18} style={{ flexShrink: 0 }} /><div><b>Preview.</b> Banyan Card isn't available yet. This screen shows how it would work. Nothing is sent, no card is issued and no money moves.</div></div>;

  // ---------- Not applied ----------
  if (st.stage === "intro" || st.stage === "apply" || st.stage === "pending") {
    return (
      <div className="page">
        <div className="card-hero">
          <div>
            <div className="card-hero-badge"><CreditCard size={14} /> Banyan Card · Preview</div>
            <h1>Spend your dollars anywhere</h1>
            <p>A Visa debit card that spends straight from your digital dollars. Tap to pay in stores, add it to Apple Pay or Google Pay, and shop online wherever Visa is accepted.</p>
          </div>
          <CardArt name={`${form.first} ${form.last}`.trim()} frozen={false} reveal={false} />
        </div>

        <div className="grid" style={{ marginTop: 20 }}>
          <div className="stack">
            {preview}
            {st.stage === "intro" && (
              <>
                <div className="card card-pad">
                  <div className="perks perks-2">
                    {[
                      [CreditCard, "Works like any debit card", "Virtual card right away, physical card by mail. Apple Pay and Google Pay."],
                      [WalletIcon, "Your money stays yours", "The card spends from a wallet only you control. Banyan never holds your funds."],
                      [Lock, "Limits you set", "Freeze in one tap, block online or international use, and set a daily limit."],
                      [ShieldCheck, "Quantum-safe at home", "Savings stay in your quantum-safe Dollar Account. Move just what you plan to spend."],
                    ].map(([I, t, d]) => {
                      const Icon = I as typeof CreditCard;
                      return <div className="perk" key={t as string}><div className="perk-icon"><Icon size={18} /></div><div><div className="perk-title">{t as string}</div><div className="small muted">{d as string}</div></div></div>;
                    })}
                  </div>
                </div>
                <div className="card">
                  <div className="card-head"><h2>How it works</h2></div>
                  <div className="card-pad">
                    <div className="kyc-steps" style={{ marginBottom: 0 }}>
                      {[
                        ["Verify your identity", "Card networks require it. Takes about 3 minutes with a photo ID. Your Banyan account itself stays verification-free."],
                        ["Move money to your card", "Pick an amount from your Dollar Account. It arrives as USDC in your card wallet, usually within minutes."],
                        ["Tap, swipe or shop online", "When you pay, the exact amount is taken from your card wallet and the store gets dollars."],
                      ].map(([t, d], i) => <div className="kyc-step" key={t}><span className="kyc-num">{i + 1}</span><div><div className="perk-title">{t}</div><div className="small muted">{d}</div></div></div>)}
                    </div>
                  </div>
                </div>
              </>
            )}

            {st.stage === "apply" && (
              <form className="card card-pad" style={{ padding: 28 }} onSubmit={e => { e.preventDefault(); set({ stage: "pending" }); }}>
                <button type="button" className="btn-link" style={{ border: 0, background: "none", padding: 0, marginBottom: 12, display: "inline-flex", alignItems: "center", gap: 4 }} onClick={() => set({ stage: "intro" })}><ChevronLeft size={16} /> Back</button>
                <h2 style={{ margin: "0 0 4px", fontSize: 20 }}>Get your Banyan Card <Tip label="Why we ask" text="Card issuers are banks, and banking rules require them to confirm who each cardholder is. Your details go to our card partner, never onto the blockchain." /></h2>
                <p className="small muted" style={{ marginTop: 0, marginBottom: 18 }}>Use your legal name as it appears on your ID. Next, our verification partner will ask for a photo of your ID and a quick selfie.</p>
                <div className="form-2">
                  <div className="field"><label>First name</label><input className="input" required value={form.first} onChange={e => setForm({ ...form, first: e.target.value })} /></div>
                  <div className="field"><label>Last name</label><input className="input" required value={form.last} onChange={e => setForm({ ...form, last: e.target.value })} /></div>
                </div>
                <div className="field"><label>Date of birth</label><input className="input" type="date" required value={form.dob} onChange={e => setForm({ ...form, dob: e.target.value })} /></div>
                <div className="field"><label>Home address</label><input className="input" required placeholder="Street and number" value={form.street} onChange={e => setForm({ ...form, street: e.target.value })} /></div>
                <div className="form-3">
                  <div className="field"><label>City</label><input className="input" required value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} /></div>
                  <div className="field"><label>State</label><input className="input" value={form.region} onChange={e => setForm({ ...form, region: e.target.value })} /></div>
                  <div className="field"><label>ZIP</label><input className="input" required value={form.zip} onChange={e => setForm({ ...form, zip: e.target.value })} /></div>
                </div>
                <div className="field"><label>Country</label>
                  <select className="input" value={form.country} onChange={e => setForm({ ...form, country: e.target.value })}>
                    {[["US", "United States"], ["MX", "Mexico"], ["BR", "Brazil"], ["AR", "Argentina"], ["CO", "Colombia"], ["PH", "Philippines"], ["NG", "Nigeria"]].map(([c, n]) => <option key={c} value={c}>{n}</option>)}
                  </select>
                  <div className="hint small muted">Final list of countries is set when the program is approved.</div>
                </div>
                <label className="check-row"><input type="checkbox" checked={form.terms} onChange={e => setForm({ ...form, terms: e.target.checked })} /> <span>I agree to the Cardholder Agreement from the issuing bank and to the card partner's terms. <span className="muted">(Sample text: the real agreements come from the issuing bank.)</span></span></label>
                <div className="notice" style={{ margin: "16px 0" }}><ShieldCheck size={18} style={{ flexShrink: 0 }} /><div>Your ID goes to our verification partner, never onto the blockchain. Banyan only keeps whether you're approved.</div></div>
                <button className="btn btn-primary btn-block" disabled={!form.first || !form.last || !form.dob || !form.street || !form.city || !form.zip || !form.terms}>Continue to ID check</button>
              </form>
            )}

            {st.stage === "pending" && (
              <div className="card card-pad" style={{ textAlign: "center", padding: 32 }}>
                <div className="spinner" aria-hidden />
                <h2 style={{ margin: "14px 0 6px", fontSize: 20 }}>Checking your details</h2>
                <p className="muted small" style={{ margin: 0 }}>Most people are approved in a few minutes. In this preview, approval is simulated.</p>
              </div>
            )}
          </div>

          <div className="stack">
            <div className="card">
              <div className="card-head"><h2>At a glance</h2></div>
              <div className="card-pad" style={{ paddingTop: 6, paddingBottom: 6 }}>
                {[
                  ["Card", "Visa debit, virtual and physical"],
                  ["Spends", "USDC (digital dollars) on Base"],
                  ["Identity check", "Required for the card only"],
                  ["Monthly fee", "To be announced"],
                  ["Foreign transaction fee", "To be announced"],
                ].map(([a, b]) => <div className="review-row" style={{ padding: "11px 0" }} key={a}><span>{a}</span><span>{b}</span></div>)}
              </div>
            </div>
            {st.stage === "intro" && <button className="btn btn-primary btn-block" onClick={() => set({ stage: "apply" })}>Get the card</button>}
            <div className="small muted" style={{ lineHeight: 1.5 }}>
              Banyan Card would be issued by a partner bank under a license from Visa, through Stripe and Bridge. Card balances are digital dollars (USDC), not bank deposits, and are not FDIC insured.
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Move money sheet ----------
  if (panel) {
    const into = panel.dir === "in";
    return (
      <div className="page">
        <h1>{into ? "Move money to card" : "Move money to Dollar Account"}</h1>
        <p className="lede">{into ? "Choose how much you want to be able to spend with your card." : "Bring unspent card money back to your quantum-safe Dollar Account."}</p>
        <div className="grid">
          <div className="card card-pad" style={{ padding: 28 }}>
            <div className="steps">{["amount", "review", "done"].map((x, i) => <div key={x} className={["amount", "review", "done"].indexOf(panel.step) >= i ? "on" : ""} />)}</div>
            {panel.step === "amount" && (
              <>
                <div className="field">
                  <label>Amount</label>
                  <div className="amount-wrap"><span className="usd-sign">$</span><input className="input amount-usd" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Amount in U.S. dollars" autoFocus /><span className="prefix">USD</span></div>
                  <div className="hint small muted">Available: {usd(max)} {into ? "in your Dollar Account" : "on your card"}</div>
                </div>
                <div className="preset-row" style={{ marginBottom: 18 }}>
                  {[50, 100, 250].map(p => <button key={p} type="button" className={`chip${amount === String(p) ? " active" : ""}`} onClick={() => setAmount(String(p))}>${p}</button>)}
                  <button type="button" className="chip" onClick={() => setAmount(String(Math.floor(max * 100) / 100))}>All</button>
                </div>
                {amount && amtErr && <div className="error">{amtErr}</div>}
                <div className="row">
                  <button className="btn btn-secondary" onClick={() => setPanel(null)}>Cancel</button>
                  <button className="btn btn-primary" style={{ flex: 1 }} disabled={!!amtErr} onClick={() => setPanel({ ...panel, step: "review" })}>Review</button>
                </div>
              </>
            )}
            {panel.step === "review" && (
              <>
                <div className="review" style={{ marginBottom: 18 }}>
                  <div className="review-row"><span>From</span><span>{into ? "Dollar Account (qUSDC)" : "Card wallet (USDC)"}</span></div>
                  <div className="review-row"><span>To</span><span>{into ? "Card wallet (USDC)" : "Dollar Account (qUSDC)"}</span></div>
                  <div className="review-row"><span>Amount</span><span>{usd(amt)}</span></div>
                  <div className="review-row"><span>Fees <Tip label="About fees" text="Moving money uses RougeBridge and the Base network. Fees are set before launch and always shown here before you confirm." /></span><span>Shown at launch</span></div>
                  <div className="review-row"><span>Arrives</span><span>Usually within minutes</span></div>
                  <div className="review-row"><span>Card wallet</span><span>{shortAddr(cardWallet)}</span></div>
                </div>
                <div className="notice" style={{ marginBottom: 18 }}><Info size={18} style={{ flexShrink: 0 }} /><div>{into ? "Your card wallet is yours, derived from your recovery phrase. Money there is protected by a standard (not quantum-safe) signature, so only move what you plan to spend soon." : "Money returns to your quantum-safe Dollar Account through RougeBridge."}</div></div>
                <div className="row">
                  <button className="btn btn-secondary" onClick={() => setPanel({ ...panel, step: "amount" })}>Back</button>
                  <button className="btn btn-primary" style={{ flex: 1 }} onClick={confirmMove}>Confirm (preview)</button>
                </div>
              </>
            )}
            {panel.step === "done" && (
              <div style={{ textAlign: "center", padding: "8px 0" }}>
                <div className="success-mark"><Check size={28} /></div>
                <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>{usd(amt)} {into ? "is on its way to your card" : "is on its way to your Dollar Account"}</h2>
                <p className="muted small" style={{ margin: "0 0 18px" }}>In this preview the balance updates right away and nothing moves onchain.</p>
                <button className="btn btn-primary btn-block" onClick={() => setPanel(null)}>Back to card</button>
              </div>
            )}
          </div>
          <div className="stack">{preview}</div>
        </div>
      </div>
    );
  }

  // ---------- Active card ----------
  return (
    <div className="page">
      <div className="hello"><div><h1>Banyan Card</h1><div className="muted">Visa debit · •••• 4821</div></div></div>
      <div className="grid">
        <div className="stack">
          <div className="card card-pad card-main">
            <CardArt name={s.name} frozen={st.frozen} reveal={reveal && !st.frozen} />
            <div className="card-main-side">
              <div className="label small muted">Available to spend <Tip label="About available to spend" text="The USDC in your card wallet, up to the spending allowance you approved for the card. Your Dollar Account isn't touched until you move money." /></div>
              <div className="card-bal">{usd(spendable)}</div>
              <div className="small muted">Card wallet {shortAddr(cardWallet)}</div>
              <div className="actions card-actions">
                <button className="btn btn-primary" onClick={() => { setAmount("100"); setPanel({ dir: "in", step: "amount" }); }}><ArrowDownLeft size={16} /> Add to card</button>
                <button className="btn btn-secondary" disabled={st.balance <= 0} onClick={() => { setAmount(String(st.balance)); setPanel({ dir: "out", step: "amount" }); }}><ArrowUpRight size={16} /> Move out</button>
              </div>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <button className="chip" disabled={st.frozen} onClick={() => setReveal(r => !r)}>{reveal ? <><EyeOff size={14} /> Hide details</> : <><Eye size={14} /> Show details</>}</button>
                <button className={`chip${st.frozen ? " active" : ""}`} onClick={() => { set({ frozen: !st.frozen }); setReveal(false); }}><Snowflake size={14} /> {st.frozen ? "Unfreeze" : "Freeze"}</button>
                <button className="chip" disabled title="Available when the card launches"> Add to Apple Wallet</button>
              </div>
            </div>
          </div>
          {preview}

          <div className="card">
            <div className="card-head"><h2>Card activity</h2><span className="small muted">Sample data</span></div>
            {SAMPLE_TX.map(t => {
              const I = t.icon;
              return (
                <div className="tx" key={t.name}>
                  <div className="tx-icon out"><I size={17} /></div>
                  <div className="tx-main"><div className="tx-title">{t.name}</div><div className="tx-sub">{t.sub}</div></div>
                  <div><div className="tx-amt out">−{usd(t.amt)}</div><div style={{ textAlign: "right", marginTop: 4 }}><span className="badge ok">Completed</span></div></div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <div className="card-head"><h2>Card controls</h2></div>
            <div className="card-pad" style={{ paddingTop: 4, paddingBottom: 4 }}>
              <div className="toggle-row"><div><div style={{ fontWeight: 600 }}>Freeze card</div><div className="small muted">Pause all new purchases.</div></div><Switch label="Freeze card" on={st.frozen} onChange={v => { set({ frozen: v }); setReveal(false); }} /></div>
              <div className="toggle-row"><div><div style={{ fontWeight: 600 }}>Online purchases</div><div className="small muted">Websites and apps.</div></div><Switch label="Online purchases" on={st.online} disabled={st.frozen} onChange={v => set({ online: v })} /></div>
              <div className="toggle-row"><div><div style={{ fontWeight: 600 }}>International use</div><div className="small muted">Purchases outside your country.</div></div><Switch label="International use" on={st.intl} disabled={st.frozen} onChange={v => set({ intl: v })} /></div>
              <div className="toggle-row"><div><div style={{ fontWeight: 600 }}>ATM withdrawals</div><div className="small muted">Cash at Visa ATMs.</div></div><Switch label="ATM withdrawals" on={st.atm} disabled={st.frozen} onChange={v => set({ atm: v })} /></div>
              <div className="toggle-row"><div><div style={{ fontWeight: 600 }}>Daily spending limit</div><div className="small muted">Change it anytime.</div></div>
                <select className="input" style={{ width: "auto" }} value={st.dailyLimit} onChange={e => set({ dailyLimit: Number(e.target.value) })}>
                  {[250, 500, 1000, 2500, 5000].map(v => <option key={v} value={v}>{usd(v)}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="card card-pad">
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Card spending allowance <Tip label="About the allowance" text="A one-time approval you sign in Banyan that lets the card take USDC from your card wallet, up to this amount. It's your hard ceiling; the daily limit above is the everyday control." /></div>
            <div className="small muted" style={{ marginBottom: 12 }}>The most the card can ever take from your card wallet. {usd(st.approval)} approved.</div>
            {[
              "Only your card wallet is connected, never your Dollar Account",
              "Purchases take the exact amount, then stop",
              "Lower or cancel the allowance anytime",
            ].map(x => <div className="check" key={x}><CheckCircle2 size={17} color="var(--green)" />{x}</div>)}
          </div>

          <button className="btn btn-secondary btn-block" onClick={() => { setSt(INITIAL); setReveal(false); }}>Reset preview</button>
          <div className="small muted" style={{ lineHeight: 1.5 }}>Card balances are digital dollars (USDC), not bank deposits, and are not FDIC insured.</div>
        </div>
      </div>
    </div>
  );
}
