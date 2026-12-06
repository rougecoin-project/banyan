import { useState } from "react";
import { Anchor, Check, Code2, Copy, KeyRound, Layers, Plus, Users, Webhook, Zap } from "lucide-react";
import type { Session } from "../lib/session";
import { Tip } from "../components/Tip";

/**
 * Harbor: Banyan's elite business tier. Perks center on programmatic access (API keys
 * for the RougeChain node, webhooks, batch payouts) plus team controls and higher limits.
 * Everything here is a front-end preview; issuing real keys needs the Banyan business backend.
 */

const PERKS = [
  { icon: Code2, title: "Banyan API", text: "Read balances, send payments and pull statements from your own software." },
  { icon: Zap, title: "Priority network access", text: "Dedicated, higher-rate RougeChain node keys with no public rate limits." },
  { icon: Webhook, title: "Real-time webhooks", text: "Get notified the moment a payment lands or settles." },
  { icon: Layers, title: "Batch payouts", text: "Pay hundreds of people in one approved batch for payroll and vendors." },
  { icon: Users, title: "Team access", text: "Invite staff with roles and require two approvers on large payments." },
  { icon: KeyRound, title: "Elevated limits and support", text: "Higher daily limits, monthly statements and a named support contact." },
];

const COMPARE: [string, string, string][] = [
  ["Identity verification (KYC)", "Not required", "Required"],
  ["Accounts in USDC, XRGE, BTC, ETH", "✓", "✓"],
  ["Quantum-safe signatures", "✓", "✓"],
  ["API keys", "", "Up to 25"],
  ["Webhooks", "", "✓"],
  ["Batch payouts", "", "Up to 1,000 per batch"],
  ["Team members and roles", "1", "Unlimited"],
  ["Multi-approver payments", "", "✓"],
  ["Network access", "Public node", "Priority node"],
  ["Support", "Standard", "Named contact"],
];

const KEYS0 = [
  { name: "Production server", key: "hbr_live_7Qk2…9fA1", scope: "Read + payments", created: "Nov 18", last: "2 min ago" },
  { name: "Accounting sync", key: "hbr_live_c81W…Lm3z", scope: "Read only", created: "Oct 2", last: "Today, 6:00 AM" },
];

export default function Harbor({ s }: { s: Session }) {
  const [tab, setTab] = useState<"overview" | "console">("overview");
  const [keys, setKeys] = useState(KEYS0);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [applied, setApplied] = useState(false);
  const [biz, setBiz] = useState({ name: "", email: "", use: "" });

  const makeKey = () => {
    const raw = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 57]).join("");
    const full = `hbr_test_${raw}`;
    setNewKey(full);
    setKeys([{ name: `New key ${keys.length + 1}`, key: `${full.slice(0, 13)}…${full.slice(-4)}`, scope: "Read only", created: "Today", last: "Never" }, ...keys]);
  };

  return (
    <div className="page">
      <div className="harbor-hero">
        <div className="harbor-badge"><Anchor size={14} /> Harbor</div>
        <h1>Banyan for business</h1>
        <p>Harbor is the business tier of Banyan. You get the same quantum-safe accounts, plus API access, priority network capacity and team controls for companies that move money every day.</p>
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={tab === "overview"} onClick={() => setTab("overview")}>Overview</button>
          <button role="tab" aria-selected={tab === "console"} onClick={() => setTab("console")}>Business console</button>
        </div>
      </div>

      {tab === "overview" ? (
        <div className="stack" style={{ marginTop: 20 }}>
          <div className="card card-pad">
            <div className="perks">
              {PERKS.map(p => {
                const I = p.icon;
                return (
                  <div className="perk" key={p.title}>
                    <div className="perk-icon"><I size={18} /></div>
                    <div><div className="perk-title">{p.title}</div><div className="small muted">{p.text}</div></div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h2>Compare plans</h2></div>
            <div className="compare">
              <div className="compare-row compare-head"><span /><span>Banyan</span><span>Harbor</span></div>
              {COMPARE.map(([f, a, b]) => (
                <div className="compare-row" key={f}><span>{f}</span><span>{a || "—"}</span><span><b>{b}</b></span></div>
              ))}
            </div>
          </div>

          <div className="card card-pad">
            {applied ? (
              <div style={{ textAlign: "center", padding: "8px 0" }}>
                <div className="success-mark"><Check size={28} /></div>
                <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>Verification started</h2>
                <p className="muted small" style={{ margin: 0 }}>In this preview nothing is sent. In the live app you would continue with a licensed verification partner, and Harbor unlocks once your business and owners are approved.</p>
              </div>
            ) : (
              <form onSubmit={e => { e.preventDefault(); setApplied(true); }}>
                <h2 style={{ margin: "0 0 4px", fontSize: 20 }}>Verify your business <Tip label="What KYC means" text="KYC (know your customer) and KYB (know your business) are identity checks that payment companies use to prevent fraud and money laundering." /></h2>
                <p className="small muted" style={{ marginTop: 0, marginBottom: 16 }}>Harbor accounts require identity verification (KYC for owners, KYB for the business). Personal Banyan accounts stay verification-free.</p>
                <div className="kyc-steps">
                  {[
                    ["Business details", "Legal name, registration number, country and address"],
                    ["Owners and directors", "Everyone who owns 25% or more, or controls the company"],
                    ["Identity check", "Photo ID and a quick selfie for each owner, through our verification partner"],
                    ["Review", "Usually 1 to 2 business days. We'll email you when Harbor is unlocked"],
                  ].map(([t, d], i) => (
                    <div className="kyc-step" key={t}><span className="kyc-num">{i + 1}</span><div><div className="perk-title">{t}</div><div className="small muted">{d}</div></div></div>
                  ))}
                </div>
                <div className="field"><label>Legal business name</label><input className="input" value={biz.name} onChange={e => setBiz({ ...biz, name: e.target.value })} /></div>
                <div className="field"><label>Work email</label><input className="input" type="email" value={biz.email} onChange={e => setBiz({ ...biz, email: e.target.value })} /></div>
                <div className="field"><label>What will you use Harbor for?</label><textarea className="input" rows={3} value={biz.use} onChange={e => setBiz({ ...biz, use: e.target.value })} placeholder="For example: payroll in USDC, accepting payments in our app" /></div>
                <div className="notice" style={{ marginBottom: 16 }}>Your documents go to the verification partner, never onto the blockchain. Banyan only keeps your verification status.</div>
                <button className="btn btn-primary btn-block" disabled={!biz.name || !biz.email}>Start verification</button>
              </form>
            )}
          </div>
        </div>
      ) : (
        <div className="stack" style={{ marginTop: 20 }}>
          <div className="notice warn">Unlocks after business verification. This is a preview with sample data. Keys shown here are not real and don't work against the network yet.</div>

          <div className="card">
            <div className="card-head"><h2>API keys</h2><button className="btn btn-secondary" style={{ minHeight: 36, padding: "6px 14px", fontSize: 14 }} onClick={makeKey}><Plus size={15} /> New key</button></div>
            {newKey && (
              <div className="card-pad" style={{ paddingTop: 8, paddingBottom: 8 }}>
                <div className="small muted" style={{ marginBottom: 6 }}>Copy this key now. For your security it won't be shown again.</div>
                <div className="row">
                  <div className="addr-box" style={{ flex: 1, fontSize: 12.5 }}>{newKey}</div>
                  <button className="btn btn-secondary" style={{ minHeight: 44 }} onClick={async () => { await navigator.clipboard.writeText(newKey).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <Check size={16} /> : <Copy size={16} />}</button>
                </div>
              </div>
            )}
            {keys.map(k => (
              <div className="tx" key={k.key}>
                <div className="tx-icon out"><KeyRound size={17} /></div>
                <div className="tx-main"><div className="tx-title">{k.name}</div><div className="tx-sub">{k.key} · {k.scope}</div></div>
                <div style={{ textAlign: "right" }}><div className="small">Last used</div><div className="small muted">{k.last}</div></div>
              </div>
            ))}
          </div>

          <div className="card">
            <div className="card-head"><h2>Webhooks</h2></div>
            <div className="tx">
              <div className="tx-icon out"><Webhook size={17} /></div>
              <div className="tx-main"><div className="tx-title">https://api.yourcompany.com/banyan</div><div className="tx-sub">payment.received · payment.settled</div></div>
              <span className="badge ok">Active</span>
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h2>Team</h2></div>
            {[[s.name || "You", "Owner"], ["Alex Chen", "Approver"], ["Sam Patel", "Viewer"]].map(([n, r]) => (
              <div className="tx" key={n}>
                <div className="tx-icon out" style={{ fontWeight: 600, fontSize: 13 }}>{n.split(" ").map(x => x[0]).join("").slice(0, 2)}</div>
                <div className="tx-main"><div className="tx-title">{n}</div></div>
                <span className="small muted">{r}</span>
              </div>
            ))}
          </div>

          <div className="card card-pad">
            <div style={{ fontWeight: 600, marginBottom: 8 }}>Quick start</div>
            <pre className="code">{`curl https://api.banyan.example/v1/balances \\
  -H "Authorization: Bearer hbr_live_…"`}</pre>
            <div className="small muted" style={{ marginTop: 8 }}>The Harbor API runs on Banyan's business backend and uses RougeChain's node API keys for priority access.</div>
          </div>
        </div>
      )}
    </div>
  );
}
