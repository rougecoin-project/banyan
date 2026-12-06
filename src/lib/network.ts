import { RougeChain, MAINNET_CHAIN_ID, TESTNET_CHAIN_ID } from "@rougechain/sdk";

export type NetworkId = "mainnet" | "testnet";

export const NETWORKS: Record<NetworkId, { label: string; api: string; chainId: string; explorer: string }> = {
  mainnet: {
    label: "Mainnet",
    api: "https://api.rougechain.io/api",
    chainId: MAINNET_CHAIN_ID,
    explorer: "https://explorer.rougechain.io",
  },
  testnet: {
    label: "Testnet",
    api: "https://testnet.rougechain.io/api",
    chainId: TESTNET_CHAIN_ID,
    explorer: "https://explorer.rougechain.io",
  },
};

const KEY = "banyan.network";

export function getNetwork(): NetworkId {
  const v = localStorage.getItem(KEY);
  return v === "testnet" ? "testnet" : "mainnet";
}

export function setNetwork(id: NetworkId) {
  localStorage.setItem(KEY, id);
  client = null;
}

let client: RougeChain | null = null;

/** SDK client bound to the selected network's chain id: every signature commits to one network. */
export function rc(): RougeChain {
  if (!client) {
    const n = NETWORKS[getNetwork()];
    client = new RougeChain(n.api, { chainId: n.chainId });
  }
  return client;
}

export async function rawGet<T>(path: string): Promise<T> {
  const res = await fetch(`${NETWORKS[getNetwork()].api}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}
