import test from "node:test";
import assert from "node:assert/strict";
import { depositAddress, factoryRef, implementationOf, saltFor, toHex } from "../../src/lib/deposit-address.ts";
import { buildCheckout, buyerIp, configProblems, parseRequest, sign, type Config } from "./lib.ts";
import { createRegistry } from "./registry.ts";

// Vectors from cyberdreadx/rougechain-node services/onramp/deposit-address.test.mjs (computed with ethers v6).
const CFG = { factory: "0x1111111111111111111111111111111111111111", implementation: "0x2222222222222222222222222222222222222222" };
const REFUND = "0xc0dca68efdcc63ad109b301585b4b8e38cae344e";

test("implementation is the factory's first CREATE", () => {
  assert.equal(implementationOf("0x1111111111111111111111111111111111111111"), "0x15452ec016c4dc8c549e7fe6ff4b26324ea8b7a4");
  assert.equal(implementationOf("0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0"), "0x75537828f2ce51be7289709686a69cbfdbb714f1");
});

test("salt and deposit address match the node's vectors", () => {
  const r1 = "ab".repeat(1952);
  const r2 = "00".repeat(1951) + "01";
  assert.equal(toHex(saltFor(r1, REFUND)), "0xcb767e852ac25472d22f5faf56a0f37bba188b3521ae66ef19f323aae9478da7");
  assert.equal(depositAddress(CFG, r1, REFUND), "0x6379f5876004d17c3c3d583c8baf45a01f16b44d");
  assert.equal(toHex(saltFor(r2, REFUND)), "0x5763d477410e29b8ddadb3f3e228094c88b8752222256d3091422d4c2073813b");
  assert.equal(depositAddress(CFG, r2, REFUND), "0xd61c2c130992bcfd243f81dbb77d78103ea5ac18");
});

test("signature matches MoonPay's published test vector", () => {
  const q = "?apiKey=pk_test_DocsVector00&currencyCode=eth&walletAddress=0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe";
  assert.equal(sign(q, "sk_test_DocsVector00"), "oIJxSghyzll/BLhUFdQZhkxf7DAS8REFaWr/ibO+K8Q=");
});

const base: Config = {
  publishableKey: "pk_test_abc",
  secretKey: "sk_test_xyz",
  factories: { testnet: factoryRef("0x1111111111111111111111111111111111111111"), mainnet: factoryRef("0x3333333333333333333333333333333333333333") },
  ipMatch: false,
  colorCode: "#1a7f4b",
};
const req = { provider: "moonpay" as const, network: "mainnet" as const, recipient: "ab".repeat(1952), refundTo: REFUND, amountUsd: "100.00" };

test("checkout pays only the derived deposit address, and the signature covers every param", () => {
  const b = buildCheckout(base, req, null);
  assert.ok(b.ok);
  const u = new URL(b.url);
  assert.equal(u.origin, "https://buy-sandbox.moonpay.com");
  assert.equal(u.searchParams.get("walletAddress"), depositAddress(base.factories.mainnet!, req.recipient, REFUND));
  assert.equal(u.searchParams.get("currencyCode"), "usdc_base");
  assert.equal(u.searchParams.get("baseCurrencyAmount"), "100.00");
  const sig = u.searchParams.get("signature")!;
  const signed = u.search.slice(0, u.search.indexOf("&signature="));
  assert.equal(sign(signed, base.secretKey), sig);
  assert.equal(b.sandbox, true);
});

test("live keys are refused for the testnet network, and live requires the buyer IP", () => {
  const live = { ...base, publishableKey: "pk_live_abc", secretKey: "sk_live_xyz", ipMatch: true };
  assert.deepEqual(buildCheckout(live, { ...req, network: "testnet" }, "1.2.3.4"), { ok: false, status: 400, error: "live_requires_mainnet" });
  assert.deepEqual(buildCheckout(live, req, null), { ok: false, status: 400, error: "no_ip" });
  const ok = buildCheckout(live, req, "1.2.3.4");
  assert.ok(ok.ok && new URL(ok.url).origin === "https://buy.moonpay.com" && new URL(ok.url).searchParams.get("allowedIpAddress") === "1.2.3.4");
});

test("requests are validated strictly", () => {
  assert.ok(parseRequest(req));
  for (const bad of [{ ...req, amountUsd: "5" }, { ...req, amountUsd: "9999" }, { ...req, amountUsd: 100 }, { ...req, recipient: "AB".repeat(1952) }, { ...req, refundTo: "0x" + "0".repeat(40) }, { ...req, network: "devnet" }, null]) {
    assert.equal(parseRequest(bad), null);
  }
});

test("config checks catch mixed or missing keys", () => {
  assert.deepEqual(configProblems({ publishableKey: "pk_test_a", secretKey: "sk_test_b", factories: base.factories }), []);
  assert.ok(configProblems({ publishableKey: "pk_test_a", secretKey: "sk_live_b", factories: base.factories }).length > 0);
  assert.ok(configProblems({ publishableKey: "pk_test_a", secretKey: "sk_test_b", factories: {} }).length === 0);
});

test("buyer IP comes from X-Real-IP behind nginx", () => {
  assert.equal(buyerIp({ "x-real-ip": "203.0.113.9" }, "127.0.0.1", true), "203.0.113.9");
  assert.equal(buyerIp({}, "::ffff:198.51.100.2", false), "198.51.100.2");
  assert.equal(buyerIp({ "x-real-ip": "<script>" }, "127.0.0.1", true), null);
});

test("registry feed records each address once and re-announces reuse after the refresh window", () => {
  let t = 1_000_000;
  const r = createRegistry({ file: null, refreshMs: 1000, now: () => t });
  assert.ok(r.add("0xa", "rec", REFUND));
  assert.ok(r.add("0xa", "rec", REFUND));
  assert.equal(r.total(), 1);
  t += 2000;
  r.add("0xa", "rec", REFUND);
  assert.equal(r.total(), 2);
  assert.equal(r.size(), 1);
});

import { generateKeyPairSync, verify, createPublicKey } from "node:crypto";
import { buildJwt, parseCdpKey, payUrl, tokenRequest } from "./coinbase.ts";
import { isPublicIp } from "./lib.ts";

test("Coinbase: CDP Ed25519 key parses and signs a JWT bound to the token endpoint", () => {
  const { privateKey } = generateKeyPairSync("ed25519");
  const jwk = privateKey.export({ format: "jwk" }) as { d: string; x: string };
  const secret = Buffer.concat([Buffer.from(jwk.d, "base64url"), Buffer.from(jwk.x, "base64url")]).toString("base64");
  const k = parseCdpKey(JSON.stringify({ id: "key-123", privateKey: secret }));
  const jwt = buildJwt(k, "POST", "/onramp/v1/token", 1_800_000_000, "n");
  const [h, b, sig] = jwt.split(".");
  assert.equal(JSON.parse(Buffer.from(h, "base64url").toString()).alg, "EdDSA");
  const body = JSON.parse(Buffer.from(b, "base64url").toString());
  assert.equal(body.uri, "POST api.developer.coinbase.com/onramp/v1/token");
  assert.equal(body.exp - body.nbf, 120);
  assert.ok(verify(null, Buffer.from(`${h}.${b}`), createPublicKey(privateKey), Buffer.from(sig, "base64url")));
  assert.throws(() => parseCdpKey(JSON.stringify({ id: "x", privateKey: "-----BEGIN EC PRIVATE KEY-----" })), /Ed25519/);
});

test("Coinbase: session is USDC on Base to the deposit address only", () => {
  assert.deepEqual(tokenRequest("0xabc", "203.0.113.9"), { addresses: [{ address: "0xabc", blockchains: ["base"] }], assets: ["USDC"], clientIp: "203.0.113.9" });
  const u = new URL(payUrl("tok", "100.00"));
  assert.equal(u.origin, "https://pay.coinbase.com");
  assert.equal(u.searchParams.get("sessionToken"), "tok");
  assert.equal(u.searchParams.get("defaultNetwork"), "base");
  assert.equal(u.searchParams.get("presetFiatAmount"), "100.00");
});

test("provider is parsed, and Coinbase only gets a public client IP", () => {
  assert.equal(parseRequest({ ...req, provider: "coinbase" })?.provider, "coinbase");
  assert.equal(parseRequest({ ...req, provider: "paypal" }), null);
  assert.ok(isPublicIp("203.0.113.9"));
  for (const bad of ["10.0.0.1", "127.0.0.1", "192.168.1.5", "::1", "fd00::1", "999.1.1.1", null]) assert.equal(isPublicIp(bad), false);
});

import { handle, type Service } from "./handler.ts";

function svc(overrides: Partial<Service> = {}): Service {
  const events: unknown[] = [];
  return {
    factories: { mainnet: factoryRef("0x1111111111111111111111111111111111111111") },
    moonpay: { ...base, factories: { mainnet: factoryRef("0x1111111111111111111111111111111111111111") } },
    coinbase: null,
    origins: new Set(["https://banyan.rougechain.io"]),
    watched: "mainnet",
    registry: { add: async (address, recipient, refundTo) => { events.push({ t: 1, address, recipient, refundTo }); return true; }, feed: async (from) => ({ total: events.length, entries: events.slice(from) }) },
    limiter: () => true,
    ...overrides,
  };
}
const R = (o: Partial<Parameters<typeof handle>[1]>) => ({ method: "POST", path: "/api/onramp/session", query: new URLSearchParams(), origin: "https://banyan.rougechain.io", selfOrigin: null, ip: "203.0.113.9", body: "", internal: false, ...o });

test("handler: manual deposit address is registered and shows up in the internal feed only", async () => {
  const s = svc();
  const r = await handle(s, R({ path: "/api/onramp/deposit-address", body: JSON.stringify({ network: "mainnet", recipient: req.recipient, refundTo: REFUND }) }));
  assert.equal(r.status, 200);
  assert.equal(JSON.parse(r.body).depositAddress, depositAddress(s.factories.mainnet!, req.recipient, REFUND));
  assert.equal((await handle(s, R({ method: "GET", path: "/api/onramp-feed/x/internal/deposits" }))).status, 404);
  const feed = JSON.parse((await handle(s, R({ method: "GET", path: "/api/onramp-feed/x/internal/deposits", internal: true }))).body);
  assert.equal(feed.total, 1);
});

test("handler: origin rules, same-origin allowed, unknown refused", async () => {
  const s = svc();
  const body = JSON.stringify(req);
  assert.equal((await handle(s, R({ body, origin: "https://evil.example" }))).status, 403);
  assert.equal((await handle(s, R({ body, origin: "https://deploy-preview-6--banyan-bank.netlify.app", selfOrigin: "https://deploy-preview-6--banyan-bank.netlify.app" }))).status, 200);
});

test("handler: Coinbase session uses the deposit address and the buyer IP", async () => {
  const { privateKey } = generateKeyPairSync("ed25519");
  const jwk = privateKey.export({ format: "jwk" }) as { d: string; x: string };
  const coinbase = parseCdpKey(JSON.stringify({ id: "k", privateKey: Buffer.concat([Buffer.from(jwk.d, "base64url"), Buffer.from(jwk.x, "base64url")]).toString("base64") }));
  let sent: { url: string; body: unknown } | null = null;
  const fetchImpl = (async (url: string, init: RequestInit) => { sent = { url, body: JSON.parse(String(init.body)) }; return new Response(JSON.stringify({ token: "tok123" })); }) as unknown as typeof fetch;
  const s = svc({ coinbase, fetchImpl });
  const r = await handle(s, R({ body: JSON.stringify({ ...req, provider: "coinbase" }) }));
  assert.equal(r.status, 200);
  const out = JSON.parse(r.body);
  assert.equal(new URL(out.url).searchParams.get("sessionToken"), "tok123");
  assert.equal(sent!.url, "https://api.developer.coinbase.com/onramp/v1/token");
  assert.deepEqual(sent!.body, { addresses: [{ address: out.depositAddress, blockchains: ["base"] }], assets: ["USDC"], clientIp: "203.0.113.9" });
  assert.equal((await handle(s, R({ body: JSON.stringify({ ...req, provider: "coinbase" }), ip: "10.0.0.2" }))).status, 400);
});
