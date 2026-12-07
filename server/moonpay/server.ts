// Banyan's MoonPay signing service.
//
//   POST /api/moonpay/session   { network, recipient, refundTo, amountUsd } -> { url, depositAddress, sandbox }
//   GET  /api/moonpay/health
//   GET  /internal/deposits?from=N   loopback-only feed for the deposit sweeper
//
// Listens on loopback only; put it behind nginx (proxy /api/moonpay/ and set X-Real-IP).
// Run: node server/moonpay/server.ts   (Node 22.18+ runs TypeScript directly)
//
// Secrets: the MoonPay secret key is read from a file (systemd credential `moonpay-secret`, or
// MOONPAY_SECRET_FILE), or from MOONPAY_SECRET_KEY. It is never logged or sent to the browser.
import http from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCheckout, buyerIp, configProblems, createLimiter, isSandbox, parseFactory, parseOrigins, parseRequest, type Config } from "./lib.ts";
import { createRegistry } from "./registry.ts";

const env = (k: string) => (process.env[k] ?? "").trim();

function readSecret(): string {
  if (env("MOONPAY_SECRET_KEY")) return env("MOONPAY_SECRET_KEY");
  const file = env("MOONPAY_SECRET_FILE") || join(env("CREDENTIALS_DIRECTORY"), "moonpay-secret");
  try { return readFileSync(file, "utf8").trim(); } catch { return ""; }
}

const factories = { mainnet: parseFactory(env("ONRAMP_FACTORY_MAINNET")), testnet: parseFactory(env("ONRAMP_FACTORY_TESTNET")) };
const publishableKey = env("MOONPAY_PUBLISHABLE_KEY");
const secretKey = readSecret();
const problems = configProblems({ publishableKey, secretKey, factories });
if (problems.length) {
  console.error(`moonpay: not starting: ${problems.join("; ")}`);
  process.exit(1);
}

const cfg: Config = {
  publishableKey,
  secretKey,
  factories,
  // MoonPay requires IP matching to go live; it is optional in sandbox.
  ipMatch: env("MOONPAY_IP_MATCH") ? env("MOONPAY_IP_MATCH") === "true" : !publishableKey.startsWith("pk_test_"),
  colorCode: env("MOONPAY_COLOR") || "#1a7f4b",
  redirectUrl: env("MOONPAY_REDIRECT_URL") || undefined,
};
const PORT = Number(env("MOONPAY_PORT") || 5320);
const ORIGINS = parseOrigins(env("MOONPAY_ALLOWED_ORIGINS") || "https://banyan.rougechain.io");
const TRUST_PROXY = env("MOONPAY_TRUST_PROXY") !== "false";
const registry = createRegistry({ file: env("STATE_DIRECTORY") ? join(env("STATE_DIRECTORY"), "deposits.jsonl") : (env("MOONPAY_REGISTRY_FILE") || null) });
const MAX_BODY = 8192; // a recipient public key is 3904 hex characters

// Per IP: 6 checkouts / 10 min. Whole service: 300 / 10 min.
const perIp = createLimiter({ max: 6, windowMs: 600_000, globalMax: 300 });

function send(res: http.ServerResponse, status: number, body: unknown, origin: string | null) {
  const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" };
  if (origin) { headers["access-control-allow-origin"] = origin; headers.vary = "Origin"; }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error("too large")); req.destroy(); } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const originHdr = req.headers.origin ?? "";
  const origin = ORIGINS.has(originHdr) ? originHdr : null;
  const url = new URL(req.url ?? "/", "http://x");

  if (req.method === "GET" && url.pathname === "/api/moonpay/health") return send(res, 200, { ok: true, sandbox: isSandbox(cfg), networks: Object.keys(factories).filter((k) => factories[k as keyof typeof factories]) }, origin);

  // Loopback-only feed for the sweeper. nginx never proxies this path, and a proxied request
  // always carries X-Real-IP, so its presence means the call did not come from this machine.
  if (req.method === "GET" && url.pathname === "/internal/deposits") {
    if (req.headers["x-real-ip"] !== undefined || req.headers.origin !== undefined) return send(res, 404, { error: "not_found" }, null);
    const from = Number(url.searchParams.get("from") ?? 0);
    if (!Number.isSafeInteger(from) || from < 0) return send(res, 400, { error: "from" }, null);
    const f = factories.mainnet ?? factories.testnet!;
    return send(res, 200, { total: registry.total(), factory: f.factory, implementation: f.implementation, verified: true, entries: registry.since(from).slice(0, 200) }, null);
  }

  if (url.pathname !== "/api/moonpay/session") return send(res, 404, { error: "not_found" }, origin);
  if (req.method === "OPTIONS") {
    if (!origin) return send(res, 403, { error: "origin" }, null);
    res.writeHead(204, { "access-control-allow-origin": origin, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "600", vary: "Origin" });
    return res.end();
  }
  if (req.method !== "POST") return send(res, 405, { error: "method" }, origin);
  if (!origin) return send(res, 403, { error: "origin" }, null);

  const ip = buyerIp(req.headers, req.socket.remoteAddress, TRUST_PROXY);
  if (!perIp(ip ?? "unknown")) return send(res, 429, { error: "rate_limited" }, origin);

  let body: unknown;
  try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: "body" }, origin); }
  const parsed = parseRequest(body);
  if (!parsed) return send(res, 400, { error: "invalid" }, origin);

  const built = buildCheckout(cfg, parsed, ip);
  if (!built.ok) return send(res, built.status, { error: built.error }, origin);
  // Only the network the sweeper watches gets registered (mainnet when configured).
  const watched = factories.mainnet ? "mainnet" : "testnet";
  if (parsed.network === watched && !registry.add(built.depositAddress, parsed.recipient, parsed.refundTo)) return send(res, 503, { error: "busy" }, origin);
  return send(res, 200, { url: built.url, depositAddress: built.depositAddress, sandbox: built.sandbox }, origin);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e: Error) => {
    console.error(`moonpay: request failed (${e.message})`);
    if (!res.headersSent) send(res, 500, { error: "internal" }, null);
    else res.destroy();
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`moonpay: listening on 127.0.0.1:${PORT}, ${isSandbox(cfg) ? "SANDBOX" : "LIVE"}, origins: ${[...ORIGINS].join(", ")}, ip match: ${cfg.ipMatch}, ${registry.size()} deposit addresses known`);
});
