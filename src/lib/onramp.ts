/**
 * "Add money": card purchases through Coinbase Onramp or MoonPay, and manual USDC deposits.
 *
 * Flow:
 *  1. Banyan derives the customer's personal USDC deposit address on Base (deposit-address.ts).
 *     Its refund address is an Ethereum-style address derived from the customer's own 24-word
 *     recovery phrase, so even a refund stays in the customer's control.
 *  2. Banyan asks its on-ramp service (server/onramp) for a checkout. The service derives the
 *     same deposit address itself and returns a signed MoonPay URL or a single-use Coinbase
 *     session, locked to USDC on Base at that address. Provider secrets never reach the browser.
 *     For manual deposits the service only registers the address and the customer sends USDC
 *     on Base to it from any wallet or exchange.
 *  3. The provider (or the customer) delivers USDC on Base to the deposit address.
 *  4. The deposit sweeper moves it into RougeBridge for the customer; the node credits qUSDC to
 *     their Dollar Account.
 */
import { mnemonicToSeedSync } from "@scure/bip39";
import { HDKey } from "@scure/bip32";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { depositAddress, factoryRef, isEvmAddress, isRecipient, toHex, type FactoryRef } from "./deposit-address";
import type { NetworkId } from "./network";

export const MIN_USD = 20;
export const MAX_USD = 2500;
export const PRESETS_USD = [50, 100, 250] as const;

const env = import.meta.env as Record<string, string | undefined>;

/** Banyan's on-ramp service (server/onramp). Unset: adding money is not set up in this build. */
export function signerUrl(): string | null {
  const u = (env.VITE_ONRAMP_SERVICE_URL ?? "").trim().replace(/\/+$/, "");
  return u || null;
}

export type Provider = "coinbase" | "moonpay";

export interface OnrampHealth { providers: Provider[]; moonpaySandbox: boolean | null; manual: NetworkId[] }

/** Which providers the service has turned on. null when the service can't be reached. */
export async function fetchHealth(): Promise<OnrampHealth | null> {
  const base = signerUrl();
  if (!base) return null;
  try {
    const r = await fetch(`${base}/health`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const j = (await r.json()) as Record<string, unknown>;
    const providers = Array.isArray(j.providers) ? j.providers.filter((p): p is Provider => p === "coinbase" || p === "moonpay") : [];
    const manual = Array.isArray(j.manual) ? j.manual.filter((n): n is NetworkId => n === "mainnet" || n === "testnet") : [];
    return { providers, moonpaySandbox: typeof j.moonpaySandbox === "boolean" ? j.moonpaySandbox : null, manual };
  } catch {
    return null;
  }
}

/** DepositForwarderFactory on Base (mainnet network) or Base Sepolia (testnet network). */
export function depositFactory(network: NetworkId): FactoryRef | null {
  const f = network === "mainnet" ? env.VITE_ONRAMP_FACTORY_MAINNET : env.VITE_ONRAMP_FACTORY_TESTNET;
  return isEvmAddress(f) ? factoryRef(f) : null;
}

export function onrampReady(network: NetworkId): boolean {
  return !!signerUrl() && !!depositFactory(network);
}

/**
 * The customer's refund address: the first Ethereum account (m/44'/60'/0'/0/0) of their own
 * recovery phrase. Any standard wallet restored from the phrase controls it.
 */
export function refundAddressFromMnemonic(mnemonic: string): string {
  const key = HDKey.fromMasterSeed(mnemonicToSeedSync(mnemonic)).derive("m/44'/60'/0'/0/0");
  if (!key.privateKey) throw new Error("Could not derive the refund address.");
  const pub = secp256k1.getPublicKey(key.privateKey, false); // 65 bytes, 0x04 prefix
  return toHex(keccak_256(pub.slice(1)).slice(12));
}

export type UsdInput = { ok: true; value: number } | { ok: false; reason: string };

export function parseUsd(input: string): UsdInput {
  const s = input.trim();
  if (!s) return { ok: false, reason: "Enter an amount." };
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return { ok: false, reason: "Enter a dollar amount, like 100 or 100.50." };
  const n = Number(s);
  if (n < MIN_USD) return { ok: false, reason: `The smallest card purchase is $${MIN_USD}.` };
  if (n > MAX_USD) return { ok: false, reason: `You can add up to $${MAX_USD.toLocaleString()} at a time.` };
  return { ok: true, value: n };
}

const MOONPAY_ORIGINS = new Set(["https://buy.moonpay.com", "https://buy-sandbox.moonpay.com"]);
const COINBASE_ORIGIN = "https://pay.coinbase.com";

export interface Checkout {
  provider: Provider;
  url: string;
  depositAddress: string;
  sandbox: boolean;
}

async function post(path: string, payload: Record<string, string>): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(`${signerUrl()}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  } catch {
    throw new Error("We couldn't reach our payment partner. Check your connection and try again.");
  }
  if (res.status === 429) throw new Error("Too many attempts. Please wait a few minutes and try again.");
  if (!res.ok) throw new Error("This is unavailable right now. Please try again later.");
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

function checkInputs(network: NetworkId, recipient: string, refundTo: string) {
  const ref = depositFactory(network);
  if (!signerUrl() || !ref) throw new Error("Adding money isn't set up yet.");
  if (!isRecipient(recipient) || !isEvmAddress(refundTo)) throw new Error("Your account details look wrong. Sign out and back in, then try again.");
  return depositAddress(ref, recipient, refundTo);
}

/**
 * Manual deposits: the customer's USDC-on-Base deposit address, derived on this device. The service
 * is told about it so the deposit sweeper watches it; its answer must match.
 */
export async function requestManualAddress(opts: { network: NetworkId; recipient: string; refundTo: string }): Promise<string> {
  const expected = checkInputs(opts.network, opts.recipient, opts.refundTo);
  const body = await post("/deposit-address", { network: opts.network, recipient: opts.recipient, refundTo: opts.refundTo.toLowerCase() });
  if (typeof body.depositAddress !== "string" || body.depositAddress.toLowerCase() !== expected) throw new Error("Your deposit address didn't check out, so we stopped. Please try again later.");
  return expected;
}

/**
 * Ask the service for a checkout. The answer is accepted only if it is the chosen provider's
 * checkout and pays exactly the deposit address this device derived itself. (A Coinbase URL
 * carries a session token instead of the address, so for Coinbase the service's echoed address
 * is checked and the address is shown to the customer to compare.)
 */
export async function requestCheckout(opts: { provider: Provider; network: NetworkId; recipient: string; refundTo: string; amountUsd: number }): Promise<Checkout> {
  const expected = checkInputs(opts.network, opts.recipient, opts.refundTo);
  const body = await post("/session", { provider: opts.provider, network: opts.network, recipient: opts.recipient, refundTo: opts.refundTo.toLowerCase(), amountUsd: opts.amountUsd.toFixed(2) });
  const odd = new Error("Our payment partner sent an unexpected answer.");
  let u: URL;
  try { u = new URL(typeof body.url === "string" ? body.url : ""); } catch { throw odd; }
  if (typeof body.depositAddress !== "string" || body.depositAddress.toLowerCase() !== expected) throw new Error("The checkout didn't match your deposit address, so we stopped. Nothing was charged.");
  if (opts.provider === "moonpay") {
    if (!MOONPAY_ORIGINS.has(u.origin) || u.searchParams.get("currencyCode") !== "usdc_base") throw odd;
    if ((u.searchParams.get("walletAddress") ?? "").toLowerCase() !== expected) throw new Error("The checkout didn't match your deposit address, so we stopped. Nothing was charged.");
    return { provider: "moonpay", url: u.toString(), depositAddress: expected, sandbox: u.origin === "https://buy-sandbox.moonpay.com" };
  }
  if (u.origin !== COINBASE_ORIGIN || !u.searchParams.get("sessionToken")) throw odd;
  return { provider: "coinbase", url: u.toString(), depositAddress: expected, sandbox: false };
}
