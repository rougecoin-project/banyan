import { useCallback, useEffect, useRef, useState } from "react";
import type { Wallet } from "@rougechain/sdk";
import { Anchor, ArrowLeftRight, CreditCard, Download, Home, List, LogOut, Shield } from "lucide-react";
import Welcome, { BrandMark } from "./views/Welcome";
import Accounts from "./views/Accounts";
import Transfer from "./views/Transfer";
import Receive from "./views/Receive";
import ActivityView from "./views/Activity";
import Security, { getAutoLock } from "./views/Security";
import Harbor from "./views/Harbor";
import AddMoney from "./views/AddMoney";
import Card from "./views/Card";
import { cardPreview } from "./lib/features";
import { demoSnapshot, loadLive, offlineSnapshot } from "./lib/data";
import { DASHBOARD_TOUR, Tour, tourDone } from "./components/Tour";
import { getNetwork, NETWORKS } from "./lib/network";
import type { Session, View } from "./lib/session";

const DEMO_ADDRESS = "rouge1vd8pyvmh3mwyv4kc7482ufmc8p92y9x9hzx5rmrkda4z6sths7rqfu24nd";

const NAV: { id: View; label: string; icon: typeof Home }[] = [
  { id: "accounts", label: "Accounts", icon: Home },
  { id: "transfer", label: "Pay & Transfer", icon: ArrowLeftRight },
  { id: "receive", label: "Receive", icon: Download },
  { id: "activity", label: "Activity", icon: List },
  { id: "security", label: "Security", icon: Shield },
];

export default function App() {
  const [s, setS] = useState<Session | null>(null);
  const [view, setView] = useState<View>("accounts");
  const [focus, setFocus] = useState<string | undefined>();
  const [loadErr, setLoadErr] = useState("");
  const [touring, setTouring] = useState(false);
  const idle = useRef(Date.now());

  const refresh = useCallback(async (sess?: Session) => {
    const cur = sess ?? s;
    if (!cur) return;
    if (cur.mode === "demo") { setS({ ...cur, snapshot: cur.snapshot ?? demoSnapshot() }); return; }
    try {
      const snap = await loadLive(cur.wallet!.publicKey, cur.address);
      setLoadErr("");
      setS(prev => (prev && prev.address === cur.address ? { ...prev, snapshot: snap } : { ...cur, snapshot: snap }));
    } catch (x) {
      const sandboxed = window.self !== window.top && /fetch/i.test((x as Error).message);
      setLoadErr(sandboxed
        ? "This preview page blocks network connections, so live balances can't load here. Your account and keys are safe. Open Banyan in its own window to see real balances."
        : "We couldn't reach RougeChain right now. Your account is safe. We'll keep trying.");
      setS(prev => (prev && prev.address === cur.address ? { ...prev, snapshot: prev.snapshot ?? offlineSnapshot() } : { ...cur, snapshot: offlineSnapshot() }));
    }
  }, [s]);

  const unlocked = async (w: Wallet, name: string) => {
    const sess: Session = { mode: "live", name, wallet: w, address: await w.address(), snapshot: null };
    setS(sess); setView("accounts");
    refresh(sess);
  };

  const demo = () => {
    setS({ mode: "demo", name: "Jordan Rivera", address: DEMO_ADDRESS, snapshot: demoSnapshot() });
    setView("accounts");
  };

  const signOut = useCallback(() => { setS(null); setView("accounts"); }, []);

  // Auto sign-out on inactivity; refresh balances every 20s.
  useEffect(() => {
    if (!s) return;
    const bump = () => { idle.current = Date.now(); };
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    const t = setInterval(() => {
      if (s.mode === "live" && Date.now() - idle.current > getAutoLock() * 60_000) signOut();
    }, 10_000);
    return () => { window.removeEventListener("pointerdown", bump); window.removeEventListener("keydown", bump); clearInterval(t); };
  }, [s, signOut]);

  useEffect(() => {
    if (s?.mode !== "live") return;
    const t = setInterval(() => refresh(), 20_000);
    return () => clearInterval(t);
  }, [s?.mode, refresh]);

  // First-run walkthrough on the dashboard (also replayable from Security).
  useEffect(() => {
    if (s?.snapshot && view === "accounts" && !tourDone()) {
      const t = setTimeout(() => setTouring(true), 450);
      return () => clearTimeout(t);
    }
  }, [s?.snapshot, view]);

  if (!s) return <Welcome onUnlocked={unlocked} onDemo={demo} />;

  const go = (v: View, symbol?: string) => { setFocus(symbol); setView(v); window.scrollTo(0, 0); };
  const net = s.mode === "demo" ? "Mainnet" : NETWORKS[getNetwork()].label;

  return (
    <>
      <aside className="sidebar" data-tour="tabbar">
        <div className="sidebar-brand"><BrandMark /></div>
        <nav className="side-nav">
          {NAV.map(n => {
            const I = n.icon;
            return <button key={n.id} className={view === n.id ? "active" : ""} onClick={() => go(n.id)}><I size={19} />{n.label}</button>;
          })}
        </nav>
        {cardPreview(s) && (
          <>
            <div className="side-section">Preview</div>
            <nav className="side-nav">
              <button className={view === "card" ? "active" : ""} onClick={() => go("card")}><CreditCard size={19} />Banyan Card</button>
            </nav>
          </>
        )}
        <div className="side-section">Business</div>
        <nav className="side-nav">
          <button className={view === "harbor" ? "active" : ""} onClick={() => go("harbor")}><Anchor size={19} />Harbor</button>
        </nav>
        <div className="side-foot">
          <div className="side-user">
            <div className="side-avatar">{(s.name || "?").split(" ").map(x => x[0]).join("").slice(0, 2)}</div>
            <div style={{ minWidth: 0 }}>
              <div className="side-name">{s.name}</div>
              <div className="side-sub">{s.mode === "demo" ? "Demo account" : "Personal account"}</div>
            </div>
          </div>
          <button className="side-signout" onClick={signOut}><LogOut size={16} /> Sign out</button>
        </div>
      </aside>
      <header className="topbar">
        <div className="topbar-inner">
          <BrandMark />
          <nav className="nav">
            {NAV.map(n => <button key={n.id} className={view === n.id ? "active" : ""} onClick={() => go(n.id)}>{n.label}</button>)}
          </nav>
          <div className="topbar-right">
            <span className="who">{s.name}</span>
            <button className="btn-ghost-light" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </header>
      <div className="subbar">
        <div className="subbar-inner">
          <span><span className="dot" style={loadErr ? { background: "var(--amber)" } : undefined} />{loadErr ? "Reconnecting to" : "Connected to"} RougeChain {net}</span>
          {s.snapshot && !s.snapshot.offline && <span>Block {s.snapshot.height.toLocaleString()}</span>}
          <span>Quantum-safe security on</span>
          <span className="spacer" />
          {s.mode === "demo" && <span className="demo-pill">Demo · sample data</span>}
        </div>
      </div>
      {loadErr && <div className="page" style={{ paddingBottom: 0 }}><div className="notice warn">{loadErr}</div></div>}

      {!s.snapshot ? (
        <div className="page"><div className="card empty">{loadErr ? <button className="btn btn-secondary" onClick={() => refresh()}>Try again</button> : "Loading your accounts…"}</div></div>
      ) : (
        <main>
          {view === "accounts" && <Accounts s={s} go={go} />}
          {view === "transfer" && <Transfer s={s} go={go} refresh={() => refresh()} />}
          {view === "receive" && <Receive s={s} />}
          {view === "activity" && <ActivityView key={focus ?? "all"} s={s} initial={focus} />}
          {view === "harbor" && <Harbor s={s} />}
          {view === "addmoney" && <AddMoney s={s} go={go} />}
          {view === "card" && cardPreview(s) && <Card s={s} />}
          {view === "security" && <Security s={s} go={go} signOut={signOut} onNetwork={() => { setS({ ...s, snapshot: null }); refresh({ ...s, snapshot: null }); }} />}
        </main>
      )}

      <nav className="tabbar" data-tour="tabbar">
        {NAV.map(n => {
          const I = n.icon;
          return <button key={n.id} className={view === n.id ? "active" : ""} onClick={() => go(n.id)}><I size={20} />{n.label.replace("Pay & Transfer", "Pay")}</button>;
        })}
      </nav>
      {touring && view === "accounts" && <Tour steps={DASHBOARD_TOUR} onDone={() => setTouring(false)} />}
    </>
  );
}
