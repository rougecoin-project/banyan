// Banyan's on-ramp service: card checkouts (MoonPay, Coinbase) and manual USDC deposits.
//
//   POST /api/onramp/session          { provider, network, recipient, refundTo, amountUsd } -> { provider, url, depositAddress, sandbox }
//   POST /api/onramp/deposit-address  { network, recipient, refundTo } -> { depositAddress }
//   GET  /api/onramp/health           -> { ok, providers, moonpaySandbox, networks }
//   GET  /internal/deposits?from=N    loopback-only feed for the deposit sweeper
//
// Listens on loopback only; put it behind nginx (proxy /api/onramp/ and set X-Real-IP).
// Run: node server/onramp/server.ts   (Node 22.18+ runs TypeScript directly)
//
// Each provider is optional; at least one deposit factory is required. Secrets are read from
// files (systemd credentials) or env vars, and are never logged or sent to the browser.
import http from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { depositAddress, isEvmAddress, isRecipient } from "../../src/lib/deposit-address.ts";
import { buildCheckout, buyerIp, configProblems, createLimiter, factoryMissing, isPublicIp, isSandbox, parseFactory, parseOrigins, parseRequest, type Config, type Network } from "./lib.ts";
import { createSessionToken, parseCdpKey, payUrl, type CdpKey } from "./coinbase.ts";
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
function fail(msg: string): never {
  console.error(`onramp: not starting: ${msg}`);
  process.exit(1);
}

const factories = { mainnet: parseFactory(env("ONRAMP_FACTORY_MAINNET")), testnet: parseFactory(env("ONRAMP_FACTORY_TESTNET")) };
if (factoryMissing(factories)) fail("set ONRAMP_FACTORY_MAINNET and/or ONRAMP_FACTORY_TESTNET (DepositForwarderFactory addresses)");

// MoonPay (optional): on when MOONPAY_PUBLISHABLE_KEY is set.
let moonpay: Config | null = null;
if (env("MOONPAY_PUBLISHABLE_KEY")) {
  const publishableKey = env("MOONPAY_PUBLISHABLE_KEY");
  const secretKey = env("MOONPAY_SECRET_KEY") || readFirst(env("MOONPAY_SECRET_FILE"), credential("moonpay-secret"));
  const problems = configProblems({ publishableKey, secretKey, factories });
  if (problems.length) fail(problems.join("; "));
  moonpay = {
    publishableKey,
    secretKey,
    factories,
    // MoonPay requires IP matching to go live; it is optional in sandbox.
    ipMatch: env("MOONPAY_IP_MATCH") ? env("MOONPAY_IP_MATCH") === "true" : !publishableKey.startsWith("pk_test_"),
    colorCode: env("MOONPAY_COLOR") || "#1a7f4b",
    redirectUrl: env("MOONPAY_REDIRECT_URL") || undefined,
  };
}

// Coinbase (optional): on when a CDP key file is found. Mainnet only (Coinbase sells real USDC on Base).
let coinbase: CdpKey | null = null;
const cdpText = env("COINBASE_CDP_KEY") || readFirst(env("COINBASE_CDP_KEY_FILE"), credential("cdp-key"));
if (cdpText) {
  try { coinbase = parseCdpKey(cdpText); } catch (e) { fail(`Coinbase key: ${(e as Error).message}`); }
  if (!factories.mainnet) fail("Coinbase needs ONRAMP_FACTORY_MAINNET");
}

const PORT = Number(env("ONRAMP_PORT") || 5320);
const ORIGINS = parseOrigins(env("ONRAMP_ALLOWED_ORIGINS") || "https://banyan.rougechain.io");
const TRUST_PROXY = env("ONRAMP_TRUST_PROXY") !== "false";
const registry = createRegistry({ file: env("STATE_DIRECTORY") ? join(env("STATE_DIRECTORY"), "deposits.jsonl") : (env("ONRAMP_REGISTRY_FILE") || null) });
// The sweeper watches one factory: mainnet when configured.
const WATCHED: Network = factories.mainnet ? "mainnet" : "testnet";
const MAX_BODY = 8192; // a recipient public key is 3904 hex characters

// Per IP: 10 requests / 10 min. Whole service: 600 / 10 min.
const perIp = createLimiter({ max: 10, windowMs: 600_000, globalMax: 600 });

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

const providers = () => [...(coinbase ? ["coinbase"] : []), ...(moonpay ? ["moonpay"] : [])];
const networks = () => (Object.keys(factories) as Network[]).filter((k) => factories[k]);

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const originHdr = req.headers.origin ?? "";
  const origin = ORIGINS.has(originHdr) ? originHdr : null;
  const url = new URL(req.url ?? "/", "http://x");

  if (req.method === "GET" && url.pathname === "/api/onramp/health") {
    return send(res, 200, { ok: true, providers: providers(), moonpaySandbox: moonpay ? isSandbox(moonpay) : null, networks: networks(), manual: [WATCHED] }, origin);
  }

  // Loopback-only feed for the sweeper. nginx never proxies this path, and a proxied request
  // always carries X-Real-IP, so its presence means the call did not come from this machine.
  if (req.method === "GET" && url.pathname === "/internal/deposits") {
    if (req.headers["x-real-ip"] !== undefined || req.headers.origin !== undefined) return send(res, 404, { error: "not_found" }, null);
    const from = Number(url.searchParams.get("from") ?? 0);
    if (!Number.isSafeInteger(from) || from < 0) return send(res, 400, { error: "from" }, null);
    const f = factories[WATCHED]!;
    return send(res, 200, { total: registry.total(), factory: f.factory, implementation: f.implementation, verified: true, entries: registry.since(from).slice(0, 200) }, null);
  }

  if (url.pathname !== "/api/onramp/session" && url.pathname !== "/api/onramp/deposit-address") return send(res, 404, { error: "not_found" }, origin);
  if (req.method === "OPTIONS") {
    if (!origin) return send(res, 403, { error: "origin" }, null);
    res.writeHead(204, { "access-control-allow-origin": origin, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "600", vary: "Origin" });
    return res.end();
  }
  if (req.method !== "POST") return send(res, 405, { error: "method" }, origin);
  if (!origin) return send(res, 403, { error: "origin" }, null);

  const ip = buyerIp(req.headers, req.socket.remoteAddress, TRUST_PROXY);
  if (!perIp(ip ?? "unknown")) return send(res, 429, { error: "rate_limited" }, origin);

  let body: Record<string, unknown>;
  try { body = JSON.parse(await readBody(req)) as Record<string, unknown>; } catch { return send(res, 400, { error: "body" }, origin); }

  // Manual deposits: hand out (and register) the deposit address so the sweeper watches it.
  if (url.pathname === "/api/onramp/deposit-address") {
    if (body?.network !== WATCHED || !isRecipient(body.recipient) || !isEvmAddress(body.refundTo)) return send(res, 400, { error: "invalid" }, origin);
    const refundTo = body.refundTo.toLowerCase();
    const address = depositAddress(factories[WATCHED]!, body.recipient, refundTo);
    if (!registry.add(address, body.recipient, refundTo)) return send(res, 503, { error: "busy" }, origin);
    return send(res, 200, { depositAddress: address }, origin);
  }

  const parsed = parseRequest(body);
  if (!parsed) return send(res, 400, { error: "invalid" }, origin);

  let out: { url: string; depositAddress: string; sandbox: boolean };
  if (parsed.provider === "coinbase") {
    if (!coinbase) return send(res, 400, { error: "provider_not_configured" }, origin);
    if (parsed.network !== "mainnet") return send(res, 400, { error: "live_requires_mainnet" }, origin);
    if (!isPublicIp(ip)) return send(res, 400, { error: "no_ip" }, origin);
    const address = depositAddress(factories.mainnet!, parsed.recipient, parsed.refundTo);
    let token: string;
    try { token = await createSessionToken(coinbase, address, ip); } catch (e) {
      console.error(`onramp: ${(e as Error).message}`);
      return send(res, 502, { error: "provider" }, origin);
    }
    out = { url: payUrl(token, parsed.amountUsd), depositAddress: address, sandbox: false };
  } else {
    if (!moonpay) return send(res, 400, { error: "provider_not_configured" }, origin);
    const built = buildCheckout(moonpay, parsed, ip);
    if (!built.ok) return send(res, built.status, { error: built.error }, origin);
    out = built;
  }
  if (parsed.network === WATCHED && !registry.add(out.depositAddress, parsed.recipient, parsed.refundTo)) return send(res, 503, { error: "busy" }, origin);
  return send(res, 200, { provider: parsed.provider, ...out }, origin);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e: Error) => {
    console.error(`onramp: request failed (${e.message})`);
    if (!res.headersSent) send(res, 500, { error: "internal" }, null);
    else res.destroy();
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`onramp: listening on 127.0.0.1:${PORT}; providers: ${providers().join(", ") || "none (manual deposits only)"}${moonpay ? ` (MoonPay ${isSandbox(moonpay) ? "SANDBOX" : "LIVE"})` : ""}; networks: ${networks().join(", ")}; origins: ${[...ORIGINS].join(", ")}; ${registry.size()} deposit addresses known`);
});

