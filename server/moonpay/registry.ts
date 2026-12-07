// Deposit addresses this service has handed out, so the node's deposit sweeper knows where to
// look. Served on a loopback-only feed (GET /internal/deposits) in the same format as the
// rougechain-node on-ramp service, so an unmodified scripts/deposit-sweeper.ts can read it
// (point its ONRAMP_SERVICE_URL here).
//
// JSON lines on disk. Losing the file loses no funds: any deposit address can still be swept,
// or refunded by its refund address. It is kept private (mode 0600) because it pairs public keys
// with refund addresses.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

export interface Entry { t: number; address: string; recipient: string; refundTo: string }

const DAY_MS = 86_400_000;

export function createRegistry({ file, maxEntries = 20_000, maxAgeMs = 30 * DAY_MS, refreshMs = 600_000, now = () => Date.now() }: { file: string | null; maxEntries?: number; maxAgeMs?: number; refreshMs?: number; now?: () => number }) {
  const byAddress = new Map<string, Entry>();
  const events: Entry[] = [];

  if (file && existsSync(file)) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (!line) continue;
      try {
        const e = JSON.parse(line) as Entry;
        if (typeof e.address !== "string" || typeof e.recipient !== "string" || typeof e.refundTo !== "string" || typeof e.t !== "number") continue;
        const known = byAddress.get(e.address);
        if (known) known.t = Math.max(known.t, e.t);
        else byAddress.set(e.address, { ...e });
      } catch { /* a torn line after a crash; re-added on the next request */ }
    }
    for (const [a, e] of byAddress) if (now() - e.t > maxAgeMs) byAddress.delete(a);
    events.push(...byAddress.values());
  }

  const persist = (e: Entry) => { if (file) appendFileSync(file, `${JSON.stringify(e)}\n`, { mode: 0o600 }); };

  return {
    size: () => byAddress.size,
    total: () => events.length,
    since: (from: number) => events.slice(from),
    /** Record a hand-out. Returns false when full (the caller refuses the request). */
    add(address: string, recipient: string, refundTo: string): boolean {
      const known = byAddress.get(address);
      if (known) {
        if (now() - known.t >= refreshMs) { known.t = now(); persist(known); events.push(known); }
        return true;
      }
      if (byAddress.size >= maxEntries) return false;
      const e = { t: now(), address, recipient, refundTo };
      byAddress.set(address, e);
      persist(e);
      events.push(e);
      return true;
    },
  };
}
