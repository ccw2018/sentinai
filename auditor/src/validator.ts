import { PublicKey } from "@solana/web3.js";
import { StructuredIntent } from "./parser";

export interface ValidationPolicy {
  maxLamports: number;
  whitelistedPrograms: string[];
}

export function validateIntent(intent: StructuredIntent, policy: ValidationPolicy): void {
  new PublicKey(intent.target_program_id);

  if (intent.amount_lamports > policy.maxLamports) {
    throw new Error("Intent exceeds off-chain policy maxLamports");
  }

  if (!policy.whitelistedPrograms.includes(intent.target_program_id)) {
    throw new Error("Target program is not whitelisted by off-chain policy");
  }
}
