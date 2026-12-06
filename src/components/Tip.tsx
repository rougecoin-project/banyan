import { useEffect, useId, useRef, useState } from "react";
import { Info } from "lucide-react";

/** Small "i" button that explains a term in plain English. Hover on desktop, tap on phones. */
export function Tip({ text, label = "More info", light = false }: { text: string; label?: string; light?: boolean }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    // Fixed positioning so cards with overflow:hidden never clip the bubble.
    const r = ref.current!.getBoundingClientRect();
    const w = Math.min(280, window.innerWidth - 32);
    const left = Math.max(16, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 16));
    setPos(r.top < 150 ? { top: r.bottom + 8, left, width: w } : { bottom: window.innerHeight - r.top + 8, left, width: w });
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <span className="tip" ref={ref} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" className={`tip-btn${light ? " light" : ""}`} aria-label={label} aria-describedby={open ? id : undefined}
        onClick={e => { e.stopPropagation(); e.preventDefault(); setOpen(true); }}>
        <Info size={14} />
      </button>
      {open && <span role="tooltip" id={id} className="tip-pop" style={pos}>{text}</span>}
    </span>
  );
}
