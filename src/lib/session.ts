import type { Wallet } from "@rougechain/sdk";
import type { Snapshot } from "./data";

export interface Session {
  mode: "live" | "demo";
  name: string;
  address: string;
  wallet?: Wallet;
  snapshot: Snapshot | null;
}

export type View = "accounts" | "transfer" | "receive" | "activity" | "security" | "harbor" | "addmoney" | "card";
