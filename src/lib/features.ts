import type { Session } from "./session";

/**
 * Preview flags for features that are designed but not live.
 *
 * Banyan Card is a front-end preview of a stablecoin card program (Stripe Issuing + Bridge).
 * It shows in demo mode, or in a live session when turned on with ?preview=card (saved on this
 * device; ?preview=off clears it) or with VITE_CARD_PREVIEW=1 at build time. Nothing in the
 * preview talks to Stripe, Bridge or the bridge contract.
 */
const KEY = "banyan.preview.card";

function readUrlFlag() {
  try {
    const p = new URLSearchParams(window.location.search).get("preview");
    if (p === "card") localStorage.setItem(KEY, "1");
    if (p === "off") localStorage.removeItem(KEY);
  } catch { /* storage blocked: flag just doesn't persist */ }
}
readUrlFlag();

export function cardPreview(s: Pick<Session, "mode"> | null): boolean {
  if (!s) return false;
  if (s.mode === "demo") return true;
  if ((import.meta.env as Record<string, string | undefined>).VITE_CARD_PREVIEW === "1") return true;
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}
