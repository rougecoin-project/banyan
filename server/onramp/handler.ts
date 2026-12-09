// The on-ramp API, independent of where it runs. server.ts (Node behind nginx) and
// netlify/functions/onramp.ts (Netlify Functions) both call handle().
//
//   POST /api/onramp/session          { provider, network, recipient, refundTo, amountUsd } -> { provider, url, depositAddress, sandbox }
//   POST /api/onramp/deposit-address  { network, recipient, refundTo } -> { depositAddress }
//   GET  /api/onramp/health           -> { ok, providers, moonpaySandbox, networks, manual }
//   GET  .../internal/deposits?from=N -> sweeper feed (only when the caller marks the request internal)
import { depositAddress, isEvmAddress, isRecipient, type FactoryRef } from "../../src/lib/deposit-address.ts";
import { buildCheckout, configProblems, factoryMissing, isPublicIp, isSandbox, parseFactory, parseOrigins, parseRequest, type Config, type Network } from "./lib.ts";
import { createSessionToken, parseCdpKey, payUrl, type CdpKey } from "./coinbase.ts";

export interface Registry {
  /** Record a hand-out. false = full (refuse the request). */
  add(address: string, recipient: string, refundTo: string): Promise<boolean>;
  feed(from: number): Promise<{ total: number; entries: unknown[] }>;
}

export interface Service {
  factories: Partial<Record<Network, FactoryRef>>;
  moonpay: Config | null;
  coinbase: CdpKey | null;
  origins: Set<string>;
  /** The network whose deposit addresses the sweeper watches. */
  watched: Network;
  registry: Registry;
  limiter: (key: string) => boolean;
  fetchImpl?: typeof fetch;
}

export interface Req {
  method: string;
  /** Path ending in /health, /session, /deposit-address or /internal/deposits. */
  path: string;
  query: URLSearchParams;
  origin: string | null;
  /** The request's own origin (scheme + host), so same-origin calls are always allowed. */
  selfOrigin: string | null;
  ip: string | null;
  body: string;
  /** True only when the platform has established the caller is the sweeper. */
  internal: boolean;
}

export interface Res { status: number; headers: Record<string, string>; body: string }

/** Read config from environment-style values. Throws with every problem found. */
export function loadService(env: (k: string) => string, secrets: { moonpaySecret: string; cdpKey: string }, registry: Registry, limiter: (key: string) => boolean): Service {
  const factories = { mainnet: parseFactory(env("ONRAMP_FACTORY_MAINNET")), testnet: parseFactory(env("ONRAMP_FACTORY_TESTNET")) };
  if (factoryMissing(factories)) throw new Error("set ONRAMP_FACTORY_MAINNET and/or ONRAMP_FACTORY_TESTNET (DepositForwarderFactory addresses)");
  let moonpay: Config | null = null;
  const pk = env("MOONPAY_PUBLISHABLE_KEY");
  if (pk) {
    const problems = configProblems({ publishableKey: pk, secretKey: secrets.moonpaySecret, factories });
    if (problems.length) throw new Error(problems.join("; "));
    moonpay = {
      publishableKey: pk,
      secretKey: secrets.moonpaySecret,
      factories,
      ipMatch: env("MOONPAY_IP_MATCH") ? env("MOONPAY_IP_MATCH") === "true" : !pk.startsWith("pk_test_"),
      colorCode: env("MOONPAY_COLOR") || "#1a7f4b",
      redirectUrl: env("MOONPAY_REDIRECT_URL") || undefined,
    };
  }
  let coinbase: CdpKey | null = null;
  if (secrets.cdpKey) {
    coinbase = parseCdpKey(secrets.cdpKey);
    if (!factories.mainnet) throw new Error("Coinbase needs ONRAMP_FACTORY_MAINNET");
  }
  return {
    factories,
    moonpay,
    coinbase,
    origins: parseOrigins(env("ONRAMP_ALLOWED_ORIGINS") || "https://banyan.rougechain.io"),
    watched: factories.mainnet ? "mainnet" : "testnet",
    registry,
    limiter,
  };
}

export const providers = (s: Service) => [...(s.coinbase ? ["coinbase"] : []), ...(s.moonpay ? ["moonpay"] : [])];

export async function handle(s: Service, req: Req): Promise<Res> {
  const allowed = req.origin && (s.origins.has(req.origin) || req.origin === req.selfOrigin) ? req.origin : null;
  const json = (status: number, body: unknown, cors = true): Res => {
    const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" };
    if (cors && allowed) { headers["access-control-allow-origin"] = allowed; headers.vary = "Origin"; }
    return { status, headers, body: JSON.stringify(body) };
  };
  const p = req.path.replace(/\/+$/, "");

  if (req.method === "GET" && p.endsWith("/health")) {
    return json(200, { ok: true, providers: providers(s), moonpaySandbox: s.moonpay ? isSandbox(s.moonpay) : null, networks: (Object.keys(s.factories) as Network[]).filter((k) => s.factories[k]), manual: [s.watched] });
  }

  if (p.endsWith("/internal/deposits")) {
    if (!req.internal || req.method !== "GET") return json(404, { error: "not_found" }, false);
    const from = Number(req.query.get("from") ?? 0);
    if (!Number.isSafeInteger(from) || from < 0) return json(400, { error: "from" }, false);
    const f = s.factories[s.watched]!;
    const feed = await s.registry.feed(from);
    return json(200, { total: feed.total, factory: f.factory, implementation: f.implementation, verified: true, entries: feed.entries.slice(0, 200) }, false);
  }

  const isSession = p.endsWith("/session");
  const isManual = p.endsWith("/deposit-address");
  if (!isSession && !isManual) return json(404, { error: "not_found" });
  if (req.method === "OPTIONS") {
    if (!allowed) return json(403, { error: "origin" }, false);
    return { status: 204, headers: { "access-control-allow-origin": allowed, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "600", vary: "Origin" }, body: "" };
  }
  if (req.method !== "POST") return json(405, { error: "method" });
  if (!allowed) return json(403, { error: "origin" }, false);
  if (!s.limiter(req.ip ?? "unknown")) return json(429, { error: "rate_limited" });
  if (req.body.length > 8192) return json(413, { error: "too_large" });

  let body: Record<string, unknown>;
  try { body = JSON.parse(req.body) as Record<string, unknown>; } catch { return json(400, { error: "body" }); }

  // Manual deposits: hand out (and register) the deposit address so the sweeper watches it.
  if (isManual) {
    if (body?.network !== s.watched || !isRecipient(body.recipient) || !isEvmAddress(body.refundTo)) return json(400, { error: "invalid" });
    const refundTo = body.refundTo.toLowerCase();
    const address = depositAddress(s.factories[s.watched]!, body.recipient, refundTo);
    if (!(await s.registry.add(address, body.recipient, refundTo))) return json(503, { error: "busy" });
    return json(200, { depositAddress: address });
  }

  const parsed = parseRequest(body);
  if (!parsed) return json(400, { error: "invalid" });

  let out: { url: string; depositAddress: string; sandbox: boolean };
  if (parsed.provider === "coinbase") {
    if (!s.coinbase) return json(400, { error: "provider_not_configured" });
    if (parsed.network !== "mainnet") return json(400, { error: "live_requires_mainnet" });
    if (!isPublicIp(req.ip)) return json(400, { error: "no_ip" });
    const address = depositAddress(s.factories.mainnet!, parsed.recipient, parsed.refundTo);
    let token: string;
    try { token = await createSessionToken(s.coinbase, address, req.ip, s.fetchImpl); } catch (e) {
      console.error(`onramp: ${(e as Error).message}`);
      return json(502, { error: "provider" });
    }
    out = { url: payUrl(token, parsed.amountUsd), depositAddress: address, sandbox: false };
  } else {
    if (!s.moonpay) return json(400, { error: "provider_not_configured" });
    const built = buildCheckout(s.moonpay, parsed, req.ip);
    if (!built.ok) return json(built.status, { error: built.error });
    out = built;
  }
  if (parsed.network === s.watched && !(await s.registry.add(out.depositAddress, parsed.recipient, parsed.refundTo))) return json(503, { error: "busy" });
  return json(200, { provider: parsed.provider, ...out });
}
