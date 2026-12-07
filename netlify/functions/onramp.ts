// Netlify Function running Banyan's on-ramp API (server/onramp/handler.ts) on the same site as
// the app, so the browser calls /api/onramp/... with no CORS and no separate server.
//
// Netlify environment variables (Site configuration > Environment variables; mark keys "secret"
// and scope them to Functions):
//   ONRAMP_FACTORY_MAINNET   DepositForwarderFactory on Base (required)
//   COINBASE_CDP_KEY         the CDP Secret API key JSON: {"id":"…","privateKey":"…"} (turns Coinbase on)
//   MOONPAY_PUBLISHABLE_KEY, MOONPAY_SECRET_KEY   (turn MoonPay on)
//   ONRAMP_FEED_SECRET       long random string; the sweeper reads
//                            https://banyan.rougechain.io/api/onramp-feed/<secret>/internal/deposits
//   ONRAMP_ALLOWED_ORIGINS   optional extra origins (the site's own origin is always allowed)
//
// Deposit addresses handed out are kept in Netlify Blobs (store "onramp-deposits").
import { timingSafeEqual } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { handle, loadService, type Registry, type Service } from "../../server/onramp/handler.ts";
import { createLimiter } from "../../server/onramp/lib.ts";

const env = (k: string) => (process.env[k] ?? "").trim();
const REFRESH_MS = 600_000;
const MAX_ENTRIES = 20_000;

function blobRegistry(): Registry {
  // Opened on first use: the Blobs context only exists inside a Netlify request.
  let opened: ReturnType<typeof getStore> | null = null;
  const st = () => (opened ??= getStore({ name: "onramp-deposits", consistency: "strong" }));
  const store = {
    get: (k: string) => st().get(k, { type: "json" }),
    setJSON: (k: string, v: unknown) => st().setJSON(k, v),
    list: (prefix: string) => st().list({ prefix }),
  };
  const eventKeys = async () => (await store.list("e/")).blobs.map((b) => b.key).sort();
  return {
    async add(address, recipient, refundTo) {
      const now = Date.now();
      const known = (await store.get(`a/${address}`)) as { t: number } | null;
      if (known && now - known.t < REFRESH_MS) return true;
      if (!known && (await store.list("a/")).blobs.length >= MAX_ENTRIES) return false;
      const e = { t: now, address, recipient, refundTo };
      await store.setJSON(`a/${address}`, e);
      // One event per hand-out (and per reuse after the refresh window): the sweeper's feed.
      await store.setJSON(`e/${String(now).padStart(15, "0")}-${address}`, e);
      return true;
    },
    async feed(from) {
      const keys = await eventKeys();
      const entries = await Promise.all(keys.slice(from, from + 200).map((k) => store.get(k)));
      return { total: keys.length, entries: entries.filter(Boolean) };
    },
  };
}

let service: Service | null = null;
let startError = "";
try {
  service = loadService(env, { moonpaySecret: env("MOONPAY_SECRET_KEY"), cdpKey: env("COINBASE_CDP_KEY") }, blobRegistry(), createLimiter({ max: 10, windowMs: 600_000, globalMax: 600 }));
} catch (e) {
  startError = (e as Error).message;
}

function feedAllowed(path: string): boolean {
  const want = env("ONRAMP_FEED_SECRET");
  const m = path.match(/^\/api\/onramp-feed\/([^/]+)\/internal\/deposits\/?$/);
  if (!m || want.length < 24) return false;
  const a = Buffer.from(m[1]);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async (req: Request, context: { ip?: string }) => {
  const url = new URL(req.url);
  if (!service) {
    console.error(`onramp: not configured: ${startError}`);
    const health = url.pathname.endsWith("/health");
    return Response.json(health ? { ok: false, providers: [], moonpaySandbox: null, networks: [], manual: [] } : { error: "not_configured" }, { status: health ? 200 : 503 });
  }
  const r = await handle(service, {
    method: req.method,
    path: url.pathname,
    query: url.searchParams,
    origin: req.headers.get("origin"),
    selfOrigin: url.origin,
    ip: context.ip ?? null, // set by Netlify from the connection; clients can't forge it
    body: req.method === "POST" ? await req.text() : "",
    internal: feedAllowed(url.pathname),
  });
  return new Response(r.status === 204 ? null : r.body, { status: r.status, headers: r.headers });
};

export const config = { path: ["/api/onramp/*", "/api/onramp-feed/*"] };
