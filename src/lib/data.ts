import { rc, rawGet } from "./network";

export interface TokenInfo { symbol: string; name: string; decimals: number; image?: string | null; description?: string }

export interface Account {
  symbol: string;
  title: string;      // bank-style product name
  subtitle: string;   // plain-English explanation
  balance: number;    // human units
  usd: number | null; // estimated USD value
  priceUsd: number | null;
  color: string;
}

export interface Activity {
  id: string;
  direction: "in" | "out";
  kind: string;        // human label, e.g. "Transfer", "Swap"
  counterparty: string;
  symbol: string;
  amount: number | null;
  fee: number;
  time: number;
  height: number;
  status: "Completed" | "Pending";
}

export interface Snapshot {
  accounts: Account[];
  activity: Activity[];
  height: number;
  chainId: string;
  updatedAt: number;
  pricesNote: string;
  offline?: boolean;
}

/** Friendly, bank-style names for the assets listed on RougeChain. */
export const PRODUCT: Record<string, { title: string; subtitle: string; color: string; order: number }> = {
  qUSDC: { title: "Dollar Account", subtitle: "USDC, a digital dollar (qUSDC)", color: "#141416", order: 0 },
  XRGE: { title: "XRGE Account", subtitle: "RougeChain's native currency", color: "#FFFFFF", order: 1 },
  qBTC: { title: "Bitcoin Holdings", subtitle: "Bitcoin, held 1:1 (qBTC)", color: "#3A3A3F", order: 2 },
  qETH: { title: "Ethereum Holdings", subtitle: "Ether, bridged (qETH)", color: "#8A8A90", order: 3 },
};

export function productFor(t: TokenInfo) {
  return PRODUCT[t.symbol] ?? { title: `${t.name || t.symbol}`, subtitle: `${t.symbol} token on RougeChain`, color: "#5C5C62", order: 10 };
}

interface RawPool { pool_id: string; token_a?: string; token_b?: string; token_a_symbol?: string; token_b_symbol?: string; reserve_a: number; reserve_b: number }

/** Estimate USD prices from the on-chain AMM pools: XRGE via XRGE/qUSDC, other tokens via their XRGE pool. */
export function pricesFromPools(pools: RawPool[], dec: Record<string, number>): Record<string, number> {
  const human = (sym: string, raw: number) => (sym === "XRGE" ? raw : raw / 10 ** (dec[sym] ?? 0));
  const px: Record<string, number> = { qUSDC: 1 };
  const norm = pools.map(p => ({ a: p.token_a ?? p.token_a_symbol ?? "", b: p.token_b ?? p.token_b_symbol ?? "", ra: p.reserve_a, rb: p.reserve_b }));
  const usdcPool = norm.find(p => (p.a === "XRGE" && p.b === "qUSDC") || (p.a === "qUSDC" && p.b === "XRGE"));
  if (usdcPool) {
    const x = usdcPool.a === "XRGE" ? usdcPool.ra : usdcPool.rb;
    const u = usdcPool.a === "XRGE" ? human("qUSDC", usdcPool.rb) : human("qUSDC", usdcPool.ra);
    if (x > 0) px.XRGE = u / x;
  }
  if (px.XRGE) {
    for (const p of norm) {
      const other = p.a === "XRGE" ? p.b : p.b === "XRGE" ? p.a : null;
      if (!other || other === "qUSDC" || px[other]) continue;
      const rx = p.a === "XRGE" ? p.ra : p.rb;
      const ro = human(other, p.a === "XRGE" ? p.rb : p.ra);
      if (ro > 0) px[other] = (rx / ro) * px.XRGE;
    }
  }
  return px;
}

const KIND: Record<string, string> = {
  transfer: "Transfer", swap: "Exchange", create_token: "Token created", faucet: "Faucet",
  nft_mint: "Collectible", nft_create_collection: "Collectible", nft_transfer: "Collectible",
  add_liquidity: "Liquidity", remove_liquidity: "Liquidity", stake: "Staking", unstake: "Staking",
  shield: "Private transfer", unshield: "Private transfer", bridge_withdraw: "Bridge", contract_call: "App payment",
};

export async function loadLive(publicKey: string, address: string): Promise<Snapshot> {
  const client = rc();
  const [tokensRes, bal, poolsRes, health, txRes] = await Promise.all([
    rawGet<{ tokens: TokenInfo[] }>("/tokens"),
    client.getBalance(publicKey),
    rawGet<{ pools: RawPool[] }>("/pools").catch(() => ({ pools: [] })),
    client.getHealth(),
    rawGet<{ transactions: any[] }>(`/address/${encodeURIComponent(address)}/transactions?limit=50`).catch(() => ({ transactions: [] })),
  ]);
  const tokens = tokensRes.tokens ?? [];
  const dec: Record<string, number> = {};
  for (const t of tokens) dec[t.symbol] = t.decimals ?? 0;
  const px = pricesFromPools(poolsRes.pools ?? [], dec);

  const rows: { t: TokenInfo; bal: number }[] = [];
  for (const t of tokens) {
    let b = 0;
    if (t.symbol === "XRGE") b = bal.balance ?? 0;
    else b = (bal.token_balances?.[t.symbol] ?? 0) / 10 ** (t.decimals ?? 0);
    const core = !!PRODUCT[t.symbol];
    if (core || b > 0) rows.push({ t, bal: b });
  }
  const accounts: Account[] = rows
    .sort((x, y) => productFor(x.t).order - productFor(y.t).order)
    .map(({ t, bal: b }) => {
      const p = productFor(t);
      const price = px[t.symbol] ?? null;
      return { symbol: t.symbol, title: p.title, subtitle: p.subtitle, color: p.color, balance: b, priceUsd: price, usd: price != null ? b * price : null };
    });

  const activity: Activity[] = (txRes.transactions ?? []).map((r: any) => {
    const tx = r.tx ?? {};
    const pl = tx.payload ?? {};
    const sym = pl.token_symbol || "XRGE";
    const rawAmt = pl.amount;
    const amount = rawAmt == null ? null : sym === "XRGE" ? Number(rawAmt) : Number(rawAmt) / 10 ** (dec[sym] ?? 0);
    const out = r.direction === "out";
    return {
      id: r.txId,
      direction: out ? "out" : "in",
      kind: KIND[tx.tx_type] ?? (tx.tx_type ?? "Activity").replace(/_/g, " "),
      counterparty: out ? (pl.to_pub_key_hex ?? "") : (tx.from_pub_key ?? ""),
      symbol: sym,
      amount,
      fee: Number(tx.fee ?? 0),
      time: r.blockTime,
      height: r.blockHeight,
      status: "Completed",
    } as Activity;
  });

  return { accounts, activity, height: health.height, chainId: health.chain_id, updatedAt: Date.now(), pricesNote: "Estimated from RougeChain's on-chain exchange pools." };
}

/** Shown when the network can't be reached: the account still works (number, Receive), balances unknown. */
export function offlineSnapshot(): Snapshot {
  const accounts = Object.entries(PRODUCT).sort((a, b) => a[1].order - b[1].order)
    .map(([symbol, p]) => ({ symbol, title: p.title, subtitle: p.subtitle, color: p.color, balance: 0, usd: null, priceUsd: null }));
  return { accounts, activity: [], height: 0, chainId: "", updatedAt: Date.now(), pricesNote: "Balances will appear once Banyan reconnects to RougeChain.", offline: true };
}

/* ---------------- Demo data (clearly labeled in the UI) ---------------- */

export function demoSnapshot(): Snapshot {
  const now = Date.now();
  const H = 3600_000, D = 24 * H;
  const acc = (symbol: string, balance: number, priceUsd: number): Account => {
    const p = PRODUCT[symbol] ?? { title: symbol, subtitle: `${symbol} token`, color: "#5C5C62" };
    return { symbol, title: p.title, subtitle: p.subtitle, color: p.color, balance, priceUsd, usd: balance * priceUsd };
  };
  const cp = ["rouge1gtk0r3qh5wjrc8839qa0azm70w7pwawc49aa89yxc2yckpcvpn8shglytl", "rouge1mx9j2ctluu9mk0sjsffr7lmwkrfw89mewvlz9xmgduwtpj6dhkvsjkammt", "rouge19ajz4apygm3fl6lx5y6gtrnntajtxd02qntahj5at50uf5j6x7uqv7y536"];
  const act = (i: number, direction: "in" | "out", kind: string, symbol: string, amount: number, t: number, c = 0): Activity =>
    ({ id: `demo${i}`, direction, kind, counterparty: cp[c], symbol, amount, fee: 1, time: now - t, height: 282 - i, status: i === 0 ? "Pending" : "Completed" });
  return {
    accounts: [acc("qUSDC", 4218.55, 1), acc("XRGE", 125_400, 0.0182), acc("qBTC", 0.0215, 97_850), acc("qETH", 1.204, 3_410)],
    activity: [
      act(0, "out", "Transfer", "qUSDC", 120.0, 0.2 * H, 0),
      act(1, "in", "Transfer", "qUSDC", 1850.0, 5 * H, 1),
      act(2, "out", "Exchange", "XRGE", 5000, 1.2 * D, 2),
      act(3, "in", "Transfer", "XRGE", 25000, 2.4 * D, 1),
      act(4, "out", "Transfer", "qUSDC", 64.32, 3.1 * D, 2),
      act(5, "in", "Transfer", "qBTC", 0.005, 5.5 * D, 0),
      act(6, "out", "Transfer", "qETH", 0.25, 8 * D, 1),
      act(7, "in", "Transfer", "qUSDC", 1850.0, 14 * D, 1),
    ],
    height: 282,
    chainId: "rougechain-mainnet-1",
    updatedAt: now,
    pricesNote: "Demo balances and prices for preview only.",
  };
}

/* ---------------- Formatting ---------------- */

export const usd = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export function fmtAmount(n: number | null, symbol: string) {
  if (n == null) return "—";
  const max = symbol === "qBTC" ? 8 : symbol === "XRGE" ? 0 : symbol === "qUSDC" ? 2 : 6;
  return `${n.toLocaleString("en-US", { maximumFractionDigits: max, minimumFractionDigits: symbol === "qUSDC" ? 2 : 0 })} ${symbol}`;
}

export function shortAddr(a: string) {
  if (!a) return "—";
  if (a.length <= 20) return a;
  return `${a.slice(0, 10)}…${a.slice(-6)}`;
}

export function lastFour(a: string) { return a ? a.slice(-4).toUpperCase() : "0000"; }

export function fmtDate(t: number) {
  const d = new Date(t);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  if (sameDay) return `Today, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}
