import { useMemo, useState } from "react";
import { Wallet } from "@rougechain/sdk";
import { Check, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { YinYang } from "../components/ui";
import { hasVault, openVault, passwordStrength, saveVault, vaultInfo } from "../lib/vault";

type Mode = "home" | "open" | "restore";

export function BrandMark({ light = false }: { light?: boolean }) {
  return (
    <div className="brand" style={light ? undefined : { color: "var(--ink)" }}>
      <YinYang size={30} className="brand-mark" {...(light ? { ink: "#ffffff", paper: "#141416" } : {})} />
      Banyan
    </div>
  );
}

export default function Welcome(props: {
  onUnlocked: (w: Wallet, name: string) => void;
  onDemo: () => void;
}) {
  const [mode, setMode] = useState<Mode>(hasVault() ? "home" : "home");
  return (
    <div className="welcome">
      <div className="welcome-left">
        <YinYang className="welcome-yy" size={560} ink="#ffffff" bare />
        <BrandMark light />
        <h1>Balanced banking made simple.</h1>
        <p>Hold digital dollars, Bitcoin and more in one simple account. Built on RougeChain and protected for the quantum era.</p>
        <div className="points">
          <div className="point"><div className="point-icon"><ShieldCheck size={18} /></div><div><b>Quantum-safe signatures</b><span>Every payment is signed with ML-DSA-65, the U.S. NIST standard for post-quantum security.</span></div></div>
          <div className="point"><div className="point-icon"><Lock size={18} /></div><div><b>Your keys stay with you</b><span>Your account key is encrypted on this device with AES-256. We never see it and can't move your money.</span></div></div>
          <div className="point"><div className="point-icon"><KeyRound size={18} /></div><div><b>Recover anywhere</b><span>A 24-word recovery phrase restores your account on any device.</span></div></div>
        </div>
        <div className="welcome-foot">Banyan is a self-custody app for assets on RougeChain. Digital assets are not bank deposits and are not FDIC insured.</div>
      </div>
      <div className="welcome-right">
        <div className="signin">
          {mode === "home" && <SignIn {...props} setMode={setMode} />}
          {mode === "open" && <OpenAccount {...props} back={() => setMode("home")} />}
          {mode === "restore" && <Restore {...props} back={() => setMode("home")} />}
          <div className="welcome-legal">Banyan is a self-custody app for assets on RougeChain. Digital assets are not bank deposits and are not FDIC insured.</div>
        </div>
      </div>
    </div>
  );
}

function SignIn({ onUnlocked, onDemo, setMode }: { onUnlocked: (w: Wallet, n: string) => void; onDemo: () => void; setMode: (m: Mode) => void }) {
  const info = vaultInfo();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const m = await openVault(pw);
      onUnlocked(Wallet.fromMnemonic(m), info?.name ?? "");
    } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };

  return (
    <div className="card card-pad" style={{ padding: 32 }}>
      {info ? (
        <form onSubmit={submit}>
          <h2>Welcome back{info.name ? `, ${info.name.split(" ")[0]}` : ""}</h2>
          <p className="muted small" style={{ marginTop: 0, marginBottom: 22 }}>Sign in to your account on this device.</p>
          {err && <div className="error">{err}</div>}
          <div className="field">
            <label htmlFor="pw">Password</label>
            <input id="pw" className="input" type="password" autoFocus value={pw} onChange={e => setPw(e.target.value)} />
          </div>
          <button className="btn btn-primary btn-block" disabled={!pw || busy}>{busy ? "Signing in…" : "Sign in"}</button>
          <div style={{ textAlign: "center", marginTop: 14 }}>
            <button type="button" className="btn-link small" onClick={() => setMode("restore")}>Forgot password? Restore with recovery phrase</button>
          </div>
        </form>
      ) : (
        <>
          <h2>Get started</h2>
          <p className="muted small" style={{ marginTop: 0, marginBottom: 22 }}>Open an account in about two minutes. No paperwork, no credit check.</p>
          <button className="btn btn-primary btn-block" onClick={() => setMode("open")}>Open an account</button>
          <button className="btn btn-secondary btn-block" style={{ marginTop: 10 }} onClick={() => setMode("restore")}>I already have a recovery phrase</button>
        </>
      )}
      <div className="divider">or</div>
      <button className="btn btn-secondary btn-block" onClick={onDemo}>Take a tour with sample data</button>
    </div>
  );
}

function PasswordFields({ pw, setPw, pw2, setPw2 }: { pw: string; setPw: (s: string) => void; pw2: string; setPw2: (s: string) => void }) {
  const st = passwordStrength(pw);
  const colors = ["#b42318", "#b42318", "#a15c00", "#45454b", "#1a7f4b"];
  return (
    <>
      <div className="field">
        <label>Create a password</label>
        <input className="input" type="password" value={pw} onChange={e => setPw(e.target.value)} />
        {pw && (
          <>
            <div className="meter"><div style={{ width: `${(st.score + 1) * 20}%`, background: colors[st.score] }} /></div>
            <span className="hint">{st.label}. Use at least 10 characters with a mix of letters, numbers and symbols.</span>
          </>
        )}
      </div>
      <div className="field">
        <label>Confirm password</label>
        <input className="input" type="password" value={pw2} onChange={e => setPw2(e.target.value)} />
      </div>
    </>
  );
}

function OpenAccount({ onUnlocked, back }: { onUnlocked: (w: Wallet, n: string) => void; back: () => void }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [saved, setSaved] = useState(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const wallet = useMemo(() => Wallet.generate(256), []);
  const words = wallet.mnemonic!.split(" ");
  const quiz = useMemo(() => {
    const s = new Set<number>();
    while (s.size < 3) s.add(crypto.getRandomValues(new Uint32Array(1))[0] % 24);
    return [...s].sort((a, b) => a - b);
  }, []);

  const step0ok = name.trim().length > 1 && passwordStrength(pw).score >= 2 && pw === pw2;
  const quizOk = quiz.every(i => (answers[i] ?? "").trim().toLowerCase() === words[i]);

  const finish = async () => {
    setBusy(true); setErr("");
    try {
      const addr = await wallet.address();
      await saveVault(wallet.mnemonic!, pw, addr, name.trim());
      onUnlocked(wallet, name.trim());
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  };

  return (
    <div className="card card-pad" style={{ padding: 32 }}>
      <div className="steps">{[0, 1, 2].map(i => <div key={i} className={i <= step ? "on" : ""} />)}</div>
      {err && <div className="error">{err}</div>}
      {step === 0 && (
        <>
          <h2>Open your account</h2>
          <p className="muted small" style={{ marginTop: 0, marginBottom: 20 }}>Your password unlocks Banyan on this device only.</p>
          <div className="field"><label>Your name</label><input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Jane Smith" /></div>
          <PasswordFields pw={pw} setPw={setPw} pw2={pw2} setPw2={setPw2} />
          {pw2 && pw !== pw2 && <div className="hint" style={{ color: "var(--red)", marginTop: -8, marginBottom: 12 }}>Passwords don't match.</div>}
          <button className="btn btn-primary btn-block" disabled={!step0ok} onClick={() => setStep(1)}>Continue</button>
          <div style={{ textAlign: "center", marginTop: 14 }}><button className="btn-link small" onClick={back}>Back</button></div>
        </>
      )}
      {step === 1 && (
        <>
          <h2>Save your recovery phrase</h2>
          <p className="muted small" style={{ marginTop: 0, marginBottom: 16 }}>These 24 words are the only way to restore your account if you lose this device or forget your password. Write them down in order and keep them somewhere safe.</p>
          <div className="words">{words.map((w, i) => <div className="word" key={i}><span>{i + 1}</span>{w}</div>)}</div>
          <div className="notice warn" style={{ marginTop: 16 }}>Never share these words. Banyan will never ask for them by phone, email or text.</div>
          <label className="row small" style={{ margin: "16px 0", cursor: "pointer" }}>
            <input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} /> I've written down my recovery phrase
          </label>
          <button className="btn btn-primary btn-block" disabled={!saved} onClick={() => setStep(2)}>Continue</button>
        </>
      )}
      {step === 2 && (
        <>
          <h2>Confirm your phrase</h2>
          <p className="muted small" style={{ marginTop: 0, marginBottom: 20 }}>Enter the words below to confirm you saved them correctly.</p>
          {quiz.map(i => (
            <div className="field" key={i}>
              <label>Word #{i + 1}</label>
              <input className="input" autoCapitalize="off" autoComplete="off" value={answers[i] ?? ""} onChange={e => setAnswers({ ...answers, [i]: e.target.value })} />
            </div>
          ))}
          <button className="btn btn-primary btn-block" disabled={!quizOk || busy} onClick={finish}>
            {busy ? "Securing your account…" : <><Check size={16} /> Open account</>}
          </button>
          <div style={{ textAlign: "center", marginTop: 14 }}><button className="btn-link small" onClick={() => setStep(1)}>Show my phrase again</button></div>
        </>
      )}
    </div>
  );
}

function Restore({ onUnlocked, back }: { onUnlocked: (w: Wallet, n: string) => void; back: () => void }) {
  const [phrase, setPhrase] = useState("");
  const [name, setName] = useState(vaultInfo()?.name ?? "");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const clean = phrase.trim().toLowerCase().split(/\s+/).join(" ");
  const ok = (clean.split(" ").length === 24 || clean.split(" ").length === 12) && name.trim() && passwordStrength(pw).score >= 2 && pw === pw2;

  const submit = async () => {
    setErr(""); setBusy(true);
    try {
      const w = Wallet.fromMnemonic(clean);
      await saveVault(clean, pw, await w.address(), name.trim());
      onUnlocked(w, name.trim());
    } catch {
      setErr("We couldn't recognize that recovery phrase. Check the spelling and order of each word.");
      setBusy(false);
    }
  };

  return (
    <div className="card card-pad" style={{ padding: 32 }}>
      <h2>Restore your account</h2>
      <p className="muted small" style={{ marginTop: 0, marginBottom: 20 }}>Enter your recovery phrase, then set a new password for this device.</p>
      {err && <div className="error">{err}</div>}
      <div className="field">
        <label>Recovery phrase</label>
        <textarea className="input" rows={4} autoCapitalize="off" autoComplete="off" spellCheck={false} value={phrase} onChange={e => setPhrase(e.target.value)} placeholder="Enter your 24 words, separated by spaces" />
      </div>
      <div className="field"><label>Your name</label><input className="input" value={name} onChange={e => setName(e.target.value)} /></div>
      <PasswordFields pw={pw} setPw={setPw} pw2={pw2} setPw2={setPw2} />
      <button className="btn btn-primary btn-block" disabled={!ok || busy} onClick={submit}>{busy ? "Restoring…" : "Restore account"}</button>
      <div style={{ textAlign: "center", marginTop: 14 }}><button className="btn-link small" onClick={back}>Back</button></div>
    </div>
  );
}
