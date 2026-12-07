// Node runner for the on-ramp API (handler.ts), for a server behind nginx.
// On Netlify, netlify/functions/onramp.ts runs the same API instead.
//
// Listens on loopback only; nginx proxies /api/onramp/ and sets X-Real-IP. The sweeper feed is
// GET /internal/deposits, which nginx must never proxy.
// Run: node server/onramp/server.ts   (Node 22.18+ runs TypeScript directly)
import http from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buyerIp, createLimiter, isSandbox } from "./lib.ts";
import { handle, loadService, providers, type Registry, type Service } from "./handler.ts";
import { createRegistry } from "./registry.ts";

const env = (k: string) => (process.env[k] ?? "").trim();
const credential = (name: string) => join(env("CREDENTIALS_DIRECTORY"), name);
function readFirst(...files: string[]): string {
  for (const f of files) {
    if (!f) continue;
    try { return readFileSync(f, "utf8").trim(); } catch { /* try the next */ }
  }
  return "";
}

const fileRegistry = createRegistry({ file: env("STATE_DIRECTORY") ? join(env("STATE_DIRECTORY"), "deposits.jsonl") : (env("ONRAMP_REGISTRY_FILE") || null) });
const registry: Registry = {
  add: async (a, r, f) => fileRegistry.add(a, r, f),
  feed: async (from) => ({ total: fileRegistry.total(), entries: fileRegistry.since(from) }),
};

let service: Service;
try {
  service = loadService(env, {
    moonpaySecret: env("MOONPAY_SECRET_KEY") || readFirst(env("MOONPAY_SECRET_FILE"), credential("moonpay-secret")),
    cdpKey: env("COINBASE_CDP_KEY") || readFirst(env("COINBASE_CDP_KEY_FILE"), credential("cdp-key")),
  }, registry, createLimiter({ max: 10, windowMs: 600_000, globalMax: 600 }));
} catch (e) {
  console.error(`onramp: not starting: ${(e as Error).message}`);
  process.exit(1);
}

const PORT = Number(env("ONRAMP_PORT") || 5320);
const TRUST_PROXY = env("ONRAMP_TRUST_PROXY") !== "false";

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > 8192) { reject(new Error("too large")); req.destroy(); } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://x");
    const r = await handle(service, {
      method: req.method ?? "GET",
      path: url.pathname,
      query: url.searchParams,
      origin: req.headers.origin ?? null,
      selfOrigin: null,
      ip: buyerIp(req.headers, req.socket.remoteAddress, TRUST_PROXY),
      body: req.method === "POST" ? await readBody(req) : "",
      // A request through nginx always carries X-Real-IP; the sweeper calls loopback directly.
      internal: req.headers["x-real-ip"] === undefined && req.headers.origin === undefined,
    });
    res.writeHead(r.status, r.headers);
    res.end(r.body);
  } catch (e) {
    console.error(`onramp: request failed (${(e as Error).message})`);
    if (!res.headersSent) { res.writeHead(500, { "content-type": "application/json" }); res.end('{"error":"internal"}'); } else res.destroy();
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`onramp: listening on 127.0.0.1:${PORT}; providers: ${providers(service).join(", ") || "none (manual deposits only)"}${service.moonpay ? ` (MoonPay ${isSandbox(service.moonpay) ? "SANDBOX" : "LIVE"})` : ""}; origins: ${[...service.origins].join(", ")}`);
});
