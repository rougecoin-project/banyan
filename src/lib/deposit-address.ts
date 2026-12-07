/**
 * Personal USDC deposit addresses on Base, for buying dollars with a card.
 *
 * RougeChain's bridge credits qUSDC for USDC deposited into RougeBridge on Base. A card provider
 * (MoonPay) can only send plain USDC to an address, so each Banyan customer gets a personal
 * deposit address: the CREATE2 address of a DepositForwarder clone made by the
 * DepositForwarderFactory (cyberdreadx/rougechain-node, contracts/contracts/DepositForwarder.sol).
 *
 * USDC sent there can only be:
 *   - swept into RougeBridge for the one RougeChain recipient the address was derived from, or
 *   - taken back by the one refund address it was derived from.
 * No key controls it. Sweeping is permissionless (the node's deposit sweeper does it).
 *
 * This file is shared by the app and the signing service (server/moonpay), so both derive the
 * address the same way. It uses only erasable TypeScript so Node can run it directly.
 */
import { keccak_256 } from "@noble/hashes/sha3.js";

/** ML-DSA-65 public key as lowercase hex (1952 bytes): exactly the string the node credits. */
export const RECIPIENT_HEX_LEN = 3904;

export interface FactoryRef {
  factory: string;
  implementation: string;
}

export function isRecipient(v: unknown): v is string {
  return typeof v === "string" && v.length === RECIPIENT_HEX_LEN && /^[0-9a-f]+$/.test(v);
}

export function isEvmAddress(v: unknown): v is string {
  return typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v) && !/^0x0{40}$/.test(v);
}

function fromHex(h: string): Uint8Array {
  const s = h.startsWith("0x") ? h.slice(2) : h;
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function toHex(b: Uint8Array): string {
  let s = "0x";
  for (const x of b) s += x.toString(16).padStart(2, "0");
  return s;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const last20 = (h: Uint8Array) => toHex(h.slice(12));

/** The factory's `implementation()`: the contract its constructor created (its nonce-1 CREATE). */
export function implementationOf(factory: string): string {
  // keccak256(rlp([factory, 1])): 0xd6 = list of 22 bytes, 0x94 = 20-byte string, 0x01 = nonce 1.
  return last20(keccak_256(concat(Uint8Array.of(0xd6, 0x94), fromHex(factory), Uint8Array.of(0x01))));
}

export function factoryRef(factory: string): FactoryRef {
  return { factory: factory.toLowerCase(), implementation: implementationOf(factory) };
}

/** DepositForwarderFactory.saltFor(recipient, refundTo) = keccak256(abi.encode(keccak256(bytes(recipient)), refundTo)). */
export function saltFor(recipient: string, refundTo: string): Uint8Array {
  return keccak_256(concat(keccak_256(new TextEncoder().encode(recipient)), new Uint8Array(12), fromHex(refundTo)));
}

/** EIP-1167 clone creation code (OpenZeppelin Clones). */
function cloneInitCode(implementation: string): Uint8Array {
  return fromHex(`3d602d80600a3d3981f3363d3d373d3d3d363d73${implementation.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3`);
}

/** DepositForwarderFactory.forwarderFor(recipient, refundTo), lowercase. */
export function depositAddress(ref: FactoryRef, recipient: string, refundTo: string): string {
  const initHash = keccak_256(cloneInitCode(ref.implementation));
  return last20(keccak_256(concat(Uint8Array.of(0xff), fromHex(ref.factory), saltFor(recipient, refundTo), initHash)));
}
