import { useCallback, useEffect, useLayoutEffect, useState } from "react";

export interface TourStep { target: string; title: string; body: string }

/** The first matching element that is actually on screen (sidebar on desktop, tab bar on phones). */
function findVisible(target: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`);
  for (const el of all) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) return el; }
  return null;
}

export const TOUR_KEY = "banyan.tour.done";
export const tourDone = () => localStorage.getItem(TOUR_KEY) === "1";
export const resetTour = () => localStorage.removeItem(TOUR_KEY);

export const DASHBOARD_TOUR: TourStep[] = [
  { target: "total", title: "Your total balance", body: "Everything you hold, added up in U.S. dollars. It refreshes on its own every few seconds." },
  { target: "actions", title: "Send and receive", body: "Pay anyone with a Banyan or RougeChain account, or show your account number to get paid." },
  { target: "accounts", title: "Your accounts", body: "Each currency has its own account, like checking and savings. Tap one to see its history." },
  { target: "security", title: "Protected by default", body: "Every payment is signed with quantum-safe cryptography, and your key never leaves this device." },
  { target: "tabbar", title: "Get around", body: "Use this menu to pay, receive, check activity and change settings. You can replay this tour from Security anytime." },
];

/** Spotlight walkthrough: dims the screen, highlights one element per step, explains it. */
export function Tour({ steps, onDone }: { steps: TourStep[]; onDone: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = steps[i];

  const measure = useCallback(() => {
    const el = findVisible(step.target);
    if (!el) { setRect(null); return; }
    setRect(el.getBoundingClientRect());
  }, [step.target]);

  useLayoutEffect(() => {
    const el = findVisible(step.target);
    if (el && getComputedStyle(el).position !== "fixed") el.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
    measure();
  }, [step.target, measure]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [measure]);

  const finish = () => { localStorage.setItem(TOUR_KEY, "1"); onDone(); };
  const next = () => (i < steps.length - 1 ? setI(i + 1) : finish());

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight" || e.key === "Enter") next();
      if (e.key === "ArrowLeft" && i > 0) setI(i - 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const pad = 8;
  const vh = window.innerHeight;
  const cardBelow = rect ? rect.top + rect.height / 2 < vh / 2 : true;
  const tall = rect && rect.height > vh * 0.6;
  const cardStyle: React.CSSProperties = !rect ? { top: "40%" }
    : tall ? { top: "50%", left: rect.right + pad + 24, transform: "translateY(-50%)" }   // beside a tall sidebar
    : cardBelow ? { top: Math.min(rect.bottom + pad + 12, vh - 220) } : { bottom: Math.max(vh - rect.top + pad + 12, 16) };

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="App tour">
      <div className="tour-hole" style={rect ? { top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 } : { top: "50%", left: "50%", width: 0, height: 0 }} />
      <div className="tour-card" style={cardStyle}>
        <div className="tour-count">Step {i + 1} of {steps.length}</div>
        <div className="tour-title">{step.title}</div>
        <div className="tour-body">{step.body}</div>
        <div className="tour-foot">
          <div className="tour-dots">{steps.map((_, k) => <span key={k} className={k === i ? "on" : ""} />)}</div>
          <button className="btn-link" onClick={finish}>Skip</button>
          {i > 0 && <button className="btn btn-secondary tour-btn" onClick={() => setI(i - 1)}>Back</button>}
          <button className="btn btn-primary tour-btn" onClick={next} autoFocus>{i === steps.length - 1 ? "Done" : "Next"}</button>
        </div>
      </div>
    </div>
  );
}
