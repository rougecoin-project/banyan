// MoonPay checkout signing: pure logic (no network, no files). The runner is server.ts.
//
// The service never handles money, cards or customer accounts; MoonPay does. It only turns
// "this Banyan customer wants $X of USDC" into a signed MoonPay checkout URL that can deliver
// USDC on Base to one address: the customer's personal deposit address, which can only forward
// into RougeBridge for that customer (or refund to the customer's own refund address).
import { createHmac } from "node:crypto";
import { depositAddress, factoryRef, isEvmAddress, isRecipient, type FactoryRef } from "../../src/lib/deposit-address.ts";

export const MIN_USD = 20;
export const MAX_USD = 2500;
export const SANDBOX_ORIGIN = "https://buy-sandbox.moonpay.com";
export const LIVE_ORIGIN = "https://buy.moonpay.com";
/** MoonPay's code for USDC on Base (contract 0x833589fC…02913, the token RougeBridge accepts). */
export const CURRENCY = "usdc_base";

export type Network = "mainnet" | "testnet";

export interface Config {
  publishableKey: string;
  secretKey: string;
  factories: Partial<Record<Network, FactoryRef>>;
  /** Pass the buyer's IP to MoonPay (allowedIpAddress). MoonPay requires it to go live. */
  ipMatch: boolean;
  /** Banyan green for MoonPay's buttons. */
  colorCode: string;
  redirectUrl?: string;
}

export function isSandbox(cfg: Pick<Config, "publishableKey">): boolean {
  return cfg.publishableKey.startsWith("pk_test_");
}

/** MoonPay key checks (run only when MoonPay is configured). */
export function configProblems(c: { publishableKey?: string; secretKey?: string; factories: Partial<Record<Network, FactoryRef>> }): string[] {
  const p: string[] = [];
  const pk = c.publishableKey ?? "";
  const sk = c.secretKey ?? "";
  if (!/^pk_(test|live)_[A-Za-z0-9]+$/.test(pk)) p.push("MOONPAY_PUBLISHABLE_KEY must be a pk_test_… or pk_live_… key");
  if (!/^sk_(test|live)_[A-Za-z0-9]+$/.test(sk)) p.push("the MoonPay secret key must be an sk_test_… or sk_live_… key");
  if (pk.startsWith("pk_test_") !== sk.startsWith("sk_test_")) p.push("the publishable and secret keys must be from the same MoonPay environment");
  return p;
}

export function factoryMissing(factories: Partial<Record<Network, FactoryRef>>): boolean {
  return !factories.mainnet && !factories.testnet;
}

/** A public IP for Coinbase's clientIp; private, loopback and malformed addresses are refused. */
export function isPublicIp(ip: string | null): ip is string {
  if (!ip) return false;
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if ([v4[1], v4[2], v4[3], v4[4]].some((x) => Number(x) > 255)) return false;
    return !(a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) || a >= 224);
  }
  const l = ip.toLowerCase();
  return l.includes(":") && !(l === "::1" || l === "::" || l.startsWith("fe80:") || l.startsWith("fc") || l.startsWith("fd"));
}

export function parseFactory(v: string | undefined): FactoryRef | undefined {
  return isEvmAddress(v) ? factoryRef(v) : undefined;
}

export function parseUsd(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{1,5}(\.\d{1,2})?$/.test(v)) return null;
  const n = Number(v);
  return n >= MIN_USD && n <= MAX_USD ? n.toFixed(2) : null;
}

export type Provider = "moonpay" | "coinbase";
export type SessionRequest = { provider: Provider; network: Network; recipient: string; refundTo: string; amountUsd: string };

export function parseRequest(body: unknown): SessionRequest | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return null;
  const network = b.network === "mainnet" || b.network === "testnet" ? b.network : null;
  const provider = b.provider === undefined || b.provider === "moonpay" ? "moonpay" : b.provider === "coinbase" ? "coinbase" : null;
  const amountUsd = parseUsd(b.amountUsd);
  if (!provider || !network || !amountUsd || !isRecipient(b.recipient) || !isEvmAddress(b.refundTo)) return null;
  return { provider, network, recipient: b.recipient, refundTo: b.refundTo.toLowerCase(), amountUsd };
}

/** MoonPay URL signing: base64 HMAC-SHA256 of the query string, including the leading "?". */
export function sign(search: string, secretKey: string): string {
  return createHmac("sha256", secretKey).update(search).digest("base64");
}

export type Built = { ok: true; url: string; depositAddress: string; sandbox: boolean } | { ok: false; status: number; error: string };

export function buildCheckout(cfg: Config, req: SessionRequest, buyerIp: string | null): Built {
  const sandbox = isSandbox(cfg);
  // Real money must never be pointed at an address derived from the Base Sepolia factory.
  if (!sandbox && req.network !== "mainnet") return { ok: false, status: 400, error: "live_requires_mainnet" };
  const ref = cfg.factories[req.network];
  if (!ref) return { ok: false, status: 400, error: "network_not_configured" };
  if (cfg.ipMatch && !buyerIp) return { ok: false, status: 400, error: "no_ip" };

  const address = depositAddress(ref, req.recipient, req.refundTo);
  const params: [string, string][] = [
    ["apiKey", cfg.publishableKey],
    ["currencyCode", CURRENCY],
    ["walletAddress", address],
    ["baseCurrencyCode", "usd"],
    ["baseCurrencyAmount", req.amountUsd],
    ["showWalletAddressForm", "false"],
    ["colorCode", cfg.colorCode],
    ["theme", "light"],
  ];
  if (cfg.redirectUrl) params.push(["redirectURL", cfg.redirectUrl]);
  if (cfg.ipMatch && buyerIp) params.push(["allowedIpAddress", buyerIp]);
  const search = "?" + params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  const url = `${sandbox ? SANDBOX_ORIGIN : LIVE_ORIGIN}${search}&signature=${encodeURIComponent(sign(search, cfg.secretKey))}`;
  return { ok: true, url, depositAddress: address, sandbox };
}

/** The buyer's IP as nginx reports it (X-Real-IP), else the socket address. */
export function buyerIp(headers: Record<string, string | string[] | undefined>, socketIp: string | undefined, trustProxy: boolean): string | null {
  const h = headers["x-real-ip"];
  const ip = trustProxy ? (Array.isArray(h) ? h[0] : h) : socketIp;
  if (!ip) return null;
  const clean = ip.replace(/^::ffff:/, "").trim();
  return /^[0-9a-fA-F:.]{3,45}$/.test(clean) ? clean : null;
}

export function parseOrigins(v: string): Set<string> {
  return new Set(v.split(",").map((s) => s.trim()).filter(Boolean));
}

/** Fixed-window rate limiter: `max` per key per window, `globalMax` overall. */
export function createLimiter({ max, windowMs, globalMax, now = () => Date.now() }: { max: number; windowMs: number; globalMax: number; now?: () => number }) {
  let start = now();
  let total = 0;
  let counts = new Map<string, number>();
  return (key: string): boolean => {
    if (now() - start >= windowMs) { start = now(); total = 0; counts = new Map(); }
    const n = counts.get(key) ?? 0;
    if (n >= max || total >= globalMax) return false;
    counts.set(key, n + 1);
    total += 1;
    return true;
  };
}
