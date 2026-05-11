import { AnchorProvider, BorshCoder, EventParser, Program, setProvider } from "@coral-xyz/anchor";
import { ConfirmedSignatureInfo, Connection, PublicKey, Transaction } from "@solana/web3.js";
import idl from "../idl/sentinai.json";
import { IntentEvent, SentinelConfigAccount } from "./types";

export const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PROGRAM_ID || "9KL446bEapS2hMCNJLeVs1ohFN8fy6LmsuhWgT4XcCEz"
);

export const RPC_ENDPOINT =
  process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";

export const SENTINAI_IDL = idl as any;

export interface AnchorWalletLike {
  publicKey: PublicKey;
  signTransaction: AnchorProvider["wallet"]["signTransaction"];
  signAllTransactions: AnchorProvider["wallet"]["signAllTransactions"];
  signAndSendTransaction?: (tx: Transaction) => Promise<string>;
}

export function getConnection() {
  return new Connection(RPC_ENDPOINT, "confirmed");
}

export async function assertProgramDeployed() {
  const account = await getConnection().getAccountInfo(PROGRAM_ID);

  if (!account) {
    throw new Error(
      `Program ${PROGRAM_ID.toBase58()} is not deployed on ${RPC_ENDPOINT}. Deploy the Anchor program to this RPC or update NEXT_PUBLIC_PROGRAM_ID / NEXT_PUBLIC_RPC_URL.`
    );
  }

  if (!account.executable) {
    throw new Error(
      `Program account ${PROGRAM_ID.toBase58()} exists on ${RPC_ENDPOINT}, but it is not executable. Check NEXT_PUBLIC_PROGRAM_ID.`
    );
  }
}

export async function describeTransactionError(error: unknown): Promise<string> {
  const details = error as {
    message?: string;
    transactionMessage?: string;
    logs?: string[];
    transactionLogs?: string[];
    cause?: { message?: string; logs?: string[] };
    error?: { message?: string; logs?: string[] };
    getLogs?: (connection: Connection) => Promise<string[] | null>;
  };

  const messages = [
    details?.transactionMessage,
    details?.message,
    details?.cause?.message,
    details?.error?.message,
  ].filter(Boolean) as string[];

  const logs = [
    ...(Array.isArray(details?.logs) ? details.logs : []),
    ...(Array.isArray(details?.transactionLogs) ? details.transactionLogs : []),
    ...(Array.isArray(details?.cause?.logs) ? details.cause.logs : []),
    ...(Array.isArray(details?.error?.logs) ? details.error.logs : []),
  ];

  if (!logs.length && typeof details?.getLogs === "function") {
    try {
      const fetchedLogs = await details.getLogs(getConnection());
      if (Array.isArray(fetchedLogs)) {
        logs.push(...fetchedLogs);
      }
    } catch {
      // Some wallet adapters throw before a signature exists, so logs may be unavailable.
    }
  }

  const message =
    [...new Set(messages)].join(" ") ||
    (typeof error === "string" ? error : "Transaction failed.");

  if (!logs.length) {
    return message;
  }

  return `${message} Logs: ${logs.slice(-8).join(" | ")}`;
}

export function getProgram(wallet: AnchorWalletLike) {
  const connection = getConnection();
  const provider = new AnchorProvider(connection, wallet, {
    commitment: "confirmed",
  });
  setProvider(provider);
  return new Program(SENTINAI_IDL, provider) as any;
}

export function getReadOnlyProgram() {
  return new Program(SENTINAI_IDL, {
    connection: getConnection(),
  } as AnchorProvider) as any;
}

export function getSentinelConfigPDA(ownerPubkey: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("sentinel_config"), ownerPubkey.toBuffer()],
    PROGRAM_ID
  );
  return pda;
}

export async function fetchSentinelConfig(owner: PublicKey): Promise<SentinelConfigAccount | null> {
  const program = getReadOnlyProgram();
  const pda = getSentinelConfigPDA(owner);

  try {
    const account = await program.account["sentinelConfig"].fetch(pda);
    return mapSentinelConfigAccount(account);
  } catch {
    return null;
  }
}

export async function fetchRecentIntentEvents(owner: PublicKey, limit = 12): Promise<IntentEvent[]> {
  const connection = getConnection();
  const pda = getSentinelConfigPDA(owner);
  const signatures = await connection.getSignaturesForAddress(pda, { limit });
  if (!signatures.length) {
    return [];
  }

  const coder = new BorshCoder(getEventParserIdl());
  const parser = new EventParser(PROGRAM_ID, coder);
  const transactions = await Promise.all(
    signatures.map((signature) =>
      connection.getTransaction(signature.signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      })
    )
  );

  const events: IntentEvent[] = [];
  transactions.forEach((tx, index) => {
    if (!tx?.meta?.logMessages) {
      return;
    }

    for (const event of parser.parseLogs(tx.meta.logMessages)) {
      if (event.name.toLowerCase() !== "intentevent") {
        continue;
      }
      const data = event.data as {
        owner: PublicKey;
        agent: PublicKey;
        amount: bigint;
        targetProgram: PublicKey;
        slippageBpsActual: bigint;
        blocked: boolean;
        blockReason: string | null;
        timestamp: bigint;
      };
      events.push({
        owner: data.owner.toBase58(),
        agent: data.agent.toBase58(),
        amount: Number(data.amount),
        targetProgram: data.targetProgram.toBase58(),
        slippageBpsActual: Number(data.slippageBpsActual),
        blocked: data.blocked,
        blockReason: data.blockReason ?? null,
        timestamp: Number(data.timestamp),
        txSignature: signatures[index]?.signature,
      });
    }
  });

  return events.sort((a, b) => b.timestamp - a.timestamp);
}

export async function fetchRecentSignatures(owner: PublicKey, limit = 12): Promise<ConfirmedSignatureInfo[]> {
  const connection = getConnection();
  const pda = getSentinelConfigPDA(owner);
  return connection.getSignaturesForAddress(pda, { limit });
}

function getEventParserIdl() {
  const types = SENTINAI_IDL.types ?? [];

  return {
    ...SENTINAI_IDL,
    events: (SENTINAI_IDL.events ?? []).map((event: { name: string }) => {
      if (types.some((type: { name: string }) => type.name === event.name)) {
        return event;
      }

      const matchingType = types.find(
        (type: { name: string }) => type.name.toLowerCase() === event.name.toLowerCase()
      );
      return matchingType ? { ...event, name: matchingType.name } : event;
    }),
  };
}

function mapSentinelConfigAccount(account: any): SentinelConfigAccount {
  return {
    owner: account.owner.toBase58(),
    agent: account.agent.toBase58(),
    dailySpendLimit: Number(account.dailySpendLimit),
    dailySpentSoFar: Number(account.dailySpentSoFar),
    windowStart: Number(account.windowStart),
    maxSlippageBps: account.maxSlippageBps,
    whitelistedPrograms: account.whitelistedPrograms.map((item: PublicKey) => item.toBase58()),
    isPaused: account.isPaused,
    totalIntentsExecuted: Number(account.totalIntentsExecuted),
    totalIntentsBlocked: Number(account.totalIntentsBlocked),
    bump: account.bump,
  };
}
