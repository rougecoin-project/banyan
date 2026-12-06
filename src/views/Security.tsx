import { useState } from "react";
import { CheckCircle2, Eye, KeyRound, Lock, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { openVault, deleteVault } from "../lib/vault";
import { getNetwork, setNetwork, NETWORKS, type NetworkId } from "../lib/network";
import type { Session, View } from "../lib/session";
import { THEMES, applyTheme, getTheme, type ThemeId } from "../lib/theme";
import { Tip } from "../components/Tip";
import { resetTour } from "../components/Tour";

export const AUTOLOCK_KEY = "banyan.autolock.min";
export const getAutoLock = () => Number(localStorage.getItem(AUTOLOCK_KEY) ?? 5);

export default function Security({ s, go, signOut, onNetwork }: { s: Session; go: (v: View) => void; signOut: () => void; onNetwork: () => void }) {
  const [autolock, setAutolock] = useState(getAutoLock());
  const [theme, setTheme] = useState<ThemeId>(getTheme());
  const [net, setNet] = useState<NetworkId>(getNetwork());
  const [pw, setPw] = useState("");
  const [words, setWords] = useState<string[] | null>(null);
  const [err, setErr] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const pkBytes = s.wallet ? s.wallet.publicKey.length / 2 : 1952;

  const reveal = async () => {
    setErr("");
    try { setWords((await openVault(pw)).split(" ")); setPw(""); }
    catch (x) { setErr((x as Error).message); }
  };

  return (
    <div className="page">
      <h1>Security Center</h1>
      <p className="lede">See how your account is protected and manage your security settings.</p>
      <div className="grid">
        <div className="stack">
          <div className="card card-pad">
            <div className="shield">
              <div className="shield-icon"><ShieldCheck size={22} /></div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 17 }}>Quantum-safe protection is on <Tip label="What quantum-safe means" text="Future quantum computers could break the math that protects most crypto wallets. Banyan signs payments with ML-DSA-65, newer math designed to resist them." /></div>
                <div className="small muted" style={{ marginTop: 4, lineHeight: 1.5 }}>
                  Most crypto apps use signatures that a large quantum computer could one day break. Banyan uses the new post-quantum standards published by the U.S. National Institute of Standards and Technology (NIST), so your money stays protected as computing advances.
                </div>
              </div>
            </div>
            <div style={{ marginTop: 16 }}>
              {[
                ["Payment signatures", "ML-DSA-65 (FIPS 204), NIST security level 3"],
                ["Key storage", "AES-256-GCM encryption on this device, unlocked by your password"],
                ["Password protection", "PBKDF2-SHA256 with 600,000 rounds slows down guessing"],
                ["Network lock", "Each payment is bound to one RougeChain network and can't be replayed on another"],
                ["Self-custody", "Only you hold your keys. Banyan's servers never see them"],
              ].map(([t, d]) => (
                <div className="check" key={t}><CheckCircle2 size={17} color="var(--green)" /><div><b style={{ fontWeight: 600 }}>{t}.</b> <span className="muted">{d}</span></div></div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h2>Recovery phrase <Tip label="About the recovery phrase" text="24 words that act as the master key to your money. Anyone who has them can take your funds, so never share them or type them into a website." /></h2></div>
            <div className="card-pad">
              {s.mode === "demo" ? <div className="muted small">Not available in demo mode.</div> : words ? (
                <>
                  <div className="words">{words.map((w, i) => <div className="word" key={i}><span>{i + 1}</span>{w}</div>)}</div>
                  <button className="btn btn-secondary" style={{ marginTop: 14 }} onClick={() => setWords(null)}>Hide phrase</button>
                </>
              ) : (
                <>
                  <p className="small muted" style={{ marginTop: 0 }}>Your 24-word phrase restores your account on a new device. Enter your password to view it. Make sure nobody can see your screen.</p>
                  {err && <div className="error">{err}</div>}
                  <div className="row">
                    <input className="input" type="password" placeholder="Password" value={pw} onChange={e => setPw(e.target.value)} style={{ maxWidth: 280 }} />
                    <button className="btn btn-secondary" disabled={!pw} onClick={reveal}><Eye size={16} /> Show phrase</button>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h2>Appearance</h2></div>
            <div className="card-pad" style={{ paddingTop: 10 }}>
              <div className="themes" role="group" aria-label="Theme">
                {THEMES.map(t => (
                  <button key={t.id} className="theme-opt" aria-pressed={theme === t.id} onClick={() => { setTheme(t.id); applyTheme(t.id); }}>
                    <span className="theme-swatch" style={{ background: `linear-gradient(135deg, ${t.swatch[0]} 50%, ${t.swatch[1]} 50%)` }} />
                    {t.name}
                    <small>{t.note}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h2>Settings</h2></div>
            <div className="card-pad" style={{ paddingTop: 4, paddingBottom: 4 }}>
              <div className="toggle-row">
                <div><div style={{ fontWeight: 600 }}>Automatic sign-out</div><div className="small muted">Sign out after a period of inactivity.</div></div>
                <select className="input" value={autolock} onChange={e => { const v = Number(e.target.value); setAutolock(v); localStorage.setItem(AUTOLOCK_KEY, String(v)); }}>
                  {[1, 5, 15, 30].map(m => <option key={m} value={m}>After {m} minute{m > 1 ? "s" : ""}</option>)}
                </select>
              </div>
              <div className="toggle-row">
                <div><div style={{ fontWeight: 600 }}>Network</div><div className="small muted">Use Testnet to try things out with free test funds.</div></div>
                <select className="input" value={net} disabled={s.mode === "demo"} onChange={e => { const v = e.target.value as NetworkId; setNet(v); setNetwork(v); onNetwork(); }}>
                  {(Object.keys(NETWORKS) as NetworkId[]).map(n => <option key={n} value={n}>RougeChain {NETWORKS[n].label}</option>)}
                </select>
              </div>
              <div className="toggle-row">
                <div><div style={{ fontWeight: 600 }}>App tour</div><div className="small muted">Walk through the main screen again.</div></div>
                <button className="btn btn-secondary" onClick={() => { resetTour(); go("accounts"); }}>Replay tour</button>
              </div>
              <div className="toggle-row">
                <div><div style={{ fontWeight: 600 }}>Business account</div><div className="small muted">Upgrade to Harbor for API access, team controls and higher limits.</div></div>
                <button className="btn btn-secondary" onClick={() => go("harbor")}>View Harbor</button>
              </div>
              <div className="toggle-row">
                <div><div style={{ fontWeight: 600 }}>Sign out</div><div className="small muted">Lock Banyan on this device now.</div></div>
                <button className="btn btn-secondary" onClick={signOut}><LogOut size={16} /> Sign out</button>
              </div>
              {s.mode === "live" && (
                <div className="toggle-row">
                  <div><div style={{ fontWeight: 600 }}>Remove account from this device</div><div className="small muted">You'll need your recovery phrase to sign in again.</div></div>
                  {confirmRemove
                    ? <button className="btn btn-danger" onClick={() => { deleteVault(); signOut(); }}><Trash2 size={16} /> Yes, remove</button>
                    : <button className="btn btn-danger" onClick={() => setConfirmRemove(true)}>Remove</button>}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="card card-pad">
            <div className="row" style={{ fontWeight: 600, marginBottom: 12, gap: 8 }}><KeyRound size={17} /> Your security key</div>
            <dl className="spec" style={{ gridTemplateColumns: "1fr" , gap: 2 }}>
              <dt>Algorithm</dt><dd style={{ marginBottom: 10 }}>ML-DSA-65 (CRYSTALS-Dilithium)</dd>
              <dt>Public key size</dt><dd style={{ marginBottom: 10 }}>{pkBytes.toLocaleString()} bytes</dd>
              <dt>Signature size</dt><dd style={{ marginBottom: 10 }}>3,309 bytes</dd>
              <dt>Account number</dt><dd style={{ wordBreak: "break-all", fontFamily: "ui-monospace, monospace", fontSize: 12.5 }}>{s.address}</dd>
            </dl>
          </div>
          <div className="card card-pad small" style={{ lineHeight: 1.55 }}>
            <div className="row" style={{ fontWeight: 600, marginBottom: 6, gap: 8 }}><Lock size={16} /> Stay safe</div>
            <ul style={{ margin: 0, paddingLeft: 18, color: "var(--ink-2)" }}>
              <li>Banyan will never call, text or email asking for your password or recovery phrase.</li>
              <li>Keep your recovery phrase offline, written on paper, in a safe place.</li>
              <li>Always check the account number before you send.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
