// Coinbase Onramp: pure helpers (no network). Session tokens come from the CDP REST API
// (POST https://api.developer.coinbase.com/onramp/v1/token), authenticated with a short-lived
// JWT signed by a CDP Secret API key (Ed25519). The token is single-use and expires in 5 minutes,
// and it locks the purchase to USDC on Base at one address: the customer's deposit address.
// Same approach as cyberdreadx/rougechain-node services/onramp.
import { createPrivateKey, randomBytes, sign, type KeyObject } from "node:crypto";

export const CDP_HOST = "api.developer.coinbase.com";
export const TOKEN_PATH = "/onramp/v1/token";
export const PAY_URL = "https://pay.coinbase.com/buy/select-asset";
export const PAY_ORIGIN = "https://pay.coinbase.com";

export interface CdpKey { id: string; key: KeyObject }

const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const b64u = (b: string | Buffer) => Buffer.from(b).toString("base64url");

/** CDP Secret API key as downloaded ({"id","privateKey"} or {"name","privateKey"}; older files use "secret"). Ed25519 only. */
export function parseCdpKey(text: string): CdpKey {
  let j: Record<string, unknown>;
  try { j = JSON.parse(text) as Record<string, unknown>; } catch { throw new Error("CDP key file is not JSON"); }
  const id = (j.id ?? j.name) as unknown;
  const secret = (j.privateKey ?? j.secret) as unknown;
  if (typeof id !== "string" || !id || typeof secret !== "string" || !secret) throw new Error('CDP key file needs "id" and "privateKey"');
  if (secret.includes("BEGIN EC PRIVATE KEY")) throw new Error("this is an ECDSA key; create an Ed25519 CDP Secret API key instead");
  const raw = Buffer.from(secret, "base64");
  if (raw.length !== 64) throw new Error("CDP key secret must decode to 64 bytes (Ed25519)");
  return { id, key: createPrivateKey({ key: Buffer.concat([ED25519_PKCS8_PREFIX, raw.subarray(0, 32)]), format: "der", type: "pkcs8" }) };
}

/** Bearer JWT for one CDP REST call (valid 2 minutes, bound to method + host + path). */
export function buildJwt(k: CdpKey, method: string, path: string, nowSec = Math.floor(Date.now() / 1000), nonce = randomBytes(16).toString("hex")): string {
  const head = { alg: "EdDSA", typ: "JWT", kid: k.id, nonce };
  const body = { iss: "cdp", sub: k.id, aud: ["cdp_service"], nbf: nowSec, exp: nowSec + 120, uri: `${method} ${CDP_HOST}${path}` };
  const data = `${b64u(JSON.stringify(head))}.${b64u(JSON.stringify(body))}`;
  return `${data}.${b64u(sign(null, Buffer.from(data), k.key))}`;
}

/** Session-token request: USDC on Base, to the deposit address only. */
export function tokenRequest(address: string, clientIp: string) {
  return { addresses: [{ address, blockchains: ["base"] }], assets: ["USDC"], clientIp };
}

/** The Coinbase-hosted checkout for a session token. */
export function payUrl(token: string, usd: string): string {
  const u = new URL(PAY_URL);
  u.searchParams.set("sessionToken", token);
  u.searchParams.set("defaultAsset", "USDC");
  u.searchParams.set("defaultNetwork", "base");
  u.searchParams.set("presetFiatAmount", usd);
  u.searchParams.set("fiatCurrency", "USD");
  return u.toString();
}

/** Ask Coinbase for a session token. */
export async function createSessionToken(k: CdpKey, address: string, clientIp: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const r = await fetchImpl(`https://${CDP_HOST}${TOKEN_PATH}`, {
    method: "POST",
    headers: { authorization: `Bearer ${buildJwt(k, "POST", TOKEN_PATH)}`, "content-type": "application/json" },
    body: JSON.stringify(tokenRequest(address, clientIp)),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`coinbase ${r.status}`);
  const j = (await r.json()) as { token?: unknown };
  if (typeof j?.token !== "string" || !j.token) throw new Error("coinbase: no token");
  return j.token;
}
