export interface SentinelConfigAccount {
  owner: string;
  agent: string;
  dailySpendLimit: number;
  dailySpentSoFar: number;
  windowStart: number;
  maxSlippageBps: number;
  whitelistedPrograms: string[];
  isPaused: boolean;
  totalIntentsExecuted: number;
  totalIntentsBlocked: number;
  bump: number;
}

export interface IntentEvent {
  owner: string;
  agent: string;
  amount: number;
  targetProgram: string;
  slippageBpsActual: number;
  blocked: boolean;
  blockReason: string | null;
  timestamp: number;
  txSignature?: string;
}

export type GuardStatus = "active" | "paused" | "uninitialized";

export interface OnChainWalletState {
  wallet: import("./anchor").AnchorWalletLike | null;
  owner: string | null;
  source: "metamask" | "window.solana" | "localStorage" | null;
}
