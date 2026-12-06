import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy } from "lucide-react";
import type { Session } from "../lib/session";
import { AcctIcon } from "../components/ui";
import { Tip } from "../components/Tip";

export default function Receive({ s }: { s: Session }) {
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    QRCode.toDataURL(s.address, { margin: 0, width: 220, color: { dark: "#141416", light: "#ffffff" } }).then(setQr);
  }, [s.address]);

  const copy = async () => {
    await navigator.clipboard.writeText(s.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="page">
      <h1>Receive money</h1>
      <p className="lede">Share your account number or QR code. One number works for every currency below.</p>
      <div className="grid">
        <div className="card card-pad" style={{ padding: 28, textAlign: "center" }}>
          <div className="qr">{qr && <img src={qr} width={220} height={220} alt="QR code for your account number" />}</div>
          <div style={{ fontWeight: 600, marginTop: 18, marginBottom: 8 }}>Your account number <Tip label="About your account number" text="One number for every currency. It's safe to share: it only lets people send you money." /></div>
          <div className="addr-box" style={{ maxWidth: 520, margin: "0 auto" }}>{s.address}</div>
          <button className="btn btn-primary" style={{ marginTop: 16, minWidth: 200 }} onClick={copy}>
            {copied ? <><Check size={16} /> Copied</> : <><Copy size={16} /> Copy account number</>}
          </button>
          <div className="notice" style={{ marginTop: 22, textAlign: "left" }}>
            Only send assets on RougeChain to this number. Sending from another network (like Ethereum or Bitcoin directly) can result in lost funds. Use the RougeChain bridge to move assets in.
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h2>You can receive</h2></div>
          {s.snapshot!.accounts.map(a => (
            <div key={a.symbol} className="tx">
              <AcctIcon a={a} size={34} />
              <div className="tx-main"><div className="tx-title">{a.title}</div><div className="tx-sub">{a.subtitle}</div></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
