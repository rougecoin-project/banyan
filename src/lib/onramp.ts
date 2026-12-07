/**
 * "Add money" with a debit or credit card, through MoonPay.
 *
 * Flow:
 *  1. Banyan derives the customer's personal USDC deposit address on Base (deposit-address.ts).
 *     Its refund address is an Ethereum-style address derived from the customer's own 24-word
 *     recovery phrase, so even a refund stays in the customer's control.
 *  2. Banyan asks the signing service (server/moonpay) for a MoonPay checkout URL. The service
 *     derives the same deposit address itself, builds the URL (USDC on Base, to that address
 *     only) and signs it with the MoonPay secret key. The secret never reaches the browser.
 *  3. The customer pays in MoonPay's checkout. MoonPay delivers USDC on Base to the deposit address.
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

/** The signing service. Unset: card purchases are not set up in this build. */
export function signerUrl(): string | null {
  const u = (env.VITE_MOONPAY_SIGNER_URL ?? "").trim().replace(/\/+$/, "");
  return u || null;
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

const PAY_ORIGINS = new Set(["https://buy.moonpay.com", "https://buy-sandbox.moonpay.com"]);

export interface Checkout {
  url: string;
  depositAddress: string;
  sandbox: boolean;
}

/**
 * Ask the signing service for a MoonPay checkout. The answer is accepted only if the URL is a
 * MoonPay checkout that pays exactly the deposit address this device derived itself.
 */
export async function requestCheckout(opts: { network: NetworkId; recipient: string; refundTo: string; amountUsd: number }): Promise<Checkout> {
  const base = signerUrl();
  const ref = depositFactory(opts.network);
  if (!base || !ref) throw new Error("Card purchases aren't set up yet.");
  if (!isRecipient(opts.recipient) || !isEvmAddress(opts.refundTo)) throw new Error("Your account details look wrong. Sign out and back in, then try again.");
  const expected = depositAddress(ref, opts.recipient, opts.refundTo);

  let res: Response;
  try {
    res = await fetch(`${base}/session`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ network: opts.network, recipient: opts.recipient, refundTo: opts.refundTo.toLowerCase(), amountUsd: opts.amountUsd.toFixed(2) }),
    });
  } catch {
    throw new Error("We couldn't reach our payment partner. Check your connection and try again.");
  }
  if (res.status === 429) throw new Error("Too many attempts. Please wait a few minutes and try again.");
  if (!res.ok) throw new Error("Card purchases are unavailable right now. Please try again later.");
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const url = typeof body.url === "string" ? body.url : "";
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new Error("Our payment partner sent an unexpected answer."); }
  if (!PAY_ORIGINS.has(parsed.origin)) throw new Error("Our payment partner sent an unexpected answer.");
  if ((parsed.searchParams.get("walletAddress") ?? "").toLowerCase() !== expected) throw new Error("The checkout didn't match your deposit address, so we stopped. Nothing was charged.");
  if (parsed.searchParams.get("currencyCode") !== "usdc_base") throw new Error("Our payment partner sent an unexpected answer.");
  return { url, depositAddress: expected, sandbox: parsed.origin === "https://buy-sandbox.moonpay.com" };
}
