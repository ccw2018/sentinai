import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import { AnchorWalletLike } from "./anchor";
import { OnChainWalletState } from "./types";

type WindowWallet = {
  publicKey?: PublicKey;
  isPhantom?: boolean;
  isSolflare?: boolean;
  connect?: () => Promise<{ publicKey: PublicKey }>;
  signTransaction?: (tx: Transaction) => Promise<Transaction>;
  signAllTransactions?: (txs: Transaction[]) => Promise<Transaction[]>;
  on?: (event: string, cb: (...args: unknown[]) => void) => void;
};

type ReadyWindowWallet = {
  publicKey: PublicKey;
  signTransaction: (tx: Transaction) => Promise<Transaction>;
  signAllTransactions: (txs: Transaction[]) => Promise<Transaction[]>;
};

type WalletStandardAccount = {
  address: string;
  publicKey: Readonly<Uint8Array>;
};

type WalletStandardWallet = {
  accounts: readonly WalletStandardAccount[];
  features: Record<string, any>;
};

type WalletStandardConnectWallet = {
  accounts: readonly WalletStandardAccount[];
  features: {
    "standard:connect": {
      connect: (input?: { silent?: boolean }) => Promise<{ accounts: readonly WalletStandardAccount[] }>;
    };
    "solana:signTransaction": {
      signTransaction: (
        ...inputs: readonly {
          account: WalletStandardAccount;
          chain?: string;
          transaction: Uint8Array;
        }[]
      ) => Promise<readonly { signedTransaction: Uint8Array }[]>;
    };
    "solana:signAndSendTransaction"?: {
      signAndSendTransaction: (
        ...inputs: readonly {
          account: WalletStandardAccount;
          chain: string;
          transaction: Uint8Array;
          options?: {
            commitment?: "processed" | "confirmed" | "finalized";
            maxRetries?: number;
            skipPreflight?: boolean;
          };
        }[]
      ) => Promise<readonly { signature: Uint8Array }[]>;
    };
  };
};

type MultichainSession = {
  sessionScopes?: Record<string, { accounts?: string[] }>;
};

type MaybePromise<T> = T | Promise<T>;

type MultichainClientLike = {
  getSession: () => MaybePromise<MultichainSession | null>;
  createSession: (input: {
    optionalScopes: Record<string, { methods: string[]; notifications: string[] }>;
    sessionProperties?: Record<string, boolean | number | string | null>;
  }) => MaybePromise<MultichainSession>;
};

type MetaMaskWalletStandard = WalletStandardConnectWallet & {
  updateSession?: (session: MultichainSession, selectedAddress?: string) => void;
};

declare global {
  interface Window {
    solana?: WindowWallet;
    phantom?: { solana?: WindowWallet };
    solflare?: WindowWallet;
  }
}

export const SENTINAI_OWNER_STORAGE_KEY = "sentinai.owner";
const METAMASK_CHROME_EXTENSION_ID = "nkbihfbeogaeaoehlefnkodbefgpgknn";
const SOLANA_DEVNET_SCOPE = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const SOLANA_DEVNET_CHAIN = "solana:devnet";

export function getStoredOwner(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.localStorage.getItem(SENTINAI_OWNER_STORAGE_KEY);
}

export function setStoredOwner(owner: string | null) {
  if (typeof window === "undefined") {
    return;
  }
  if (owner) {
    window.localStorage.setItem(SENTINAI_OWNER_STORAGE_KEY, owner);
  } else {
    window.localStorage.removeItem(SENTINAI_OWNER_STORAGE_KEY);
  }
}

export function getWalletState(): OnChainWalletState {
  if (typeof window === "undefined") {
    return { wallet: null, owner: null, source: null };
  }

  const provider = getPreferredWalletProvider();
  if (
    provider?.publicKey &&
    provider.signTransaction &&
    provider.signAllTransactions
  ) {
    return {
      wallet: wrapWallet(provider as ReadyWindowWallet),
      owner: provider.publicKey.toBase58(),
      source: "window.solana",
    };
  }

  const storedOwner = getStoredOwner();
  return {
    wallet: null,
    owner: storedOwner,
    source: storedOwner ? "localStorage" : null,
  };
}

export async function connectInjectedWallet(): Promise<OnChainWalletState> {
  const metaMaskWallet = await connectMetaMaskSolana();
  if (metaMaskWallet) {
    return metaMaskWallet;
  }

  const provider = getPreferredWalletProvider();
  if (!provider?.connect) {
    throw new Error("No supported Solana wallet found. Install or enable MetaMask, Phantom, or Solflare; or use Set Owner for read-only mode.");
  }

  let result: { publicKey: PublicKey };
  try {
    result = await provider.connect();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Wallet connection rejected.";
    throw new Error(message);
  }

  if (!provider.signTransaction || !provider.signAllTransactions) {
    throw new Error("Injected wallet does not expose signing methods.");
  }

  const owner = result.publicKey.toBase58();
  setStoredOwner(owner);

  return {
    wallet: wrapWallet(provider as ReadyWindowWallet),
    owner,
    source: "window.solana",
  };
}

async function connectMetaMaskSolana(): Promise<OnChainWalletState | null> {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const [{ getExternallyConnectableTransport, getMultichainClient }, { getWalletStandard }] = await Promise.all([
      import("@metamask/multichain-api-client"),
      import("@metamask/solana-wallet-standard"),
    ]);

    const transport = getExternallyConnectableTransport({
      extensionId: METAMASK_CHROME_EXTENSION_ID,
      defaultTimeout: 60_000,
      warmupTimeout: 1_000,
    });
    await transport.connect();

    const client = getMultichainClient({ transport });
    const wallet = getWalletStandard({ client, walletName: "MetaMask" }) as unknown as MetaMaskWalletStandard;
    const signFeature = wallet.features["solana:signTransaction"];

    if (!signFeature?.signTransaction) {
      return null;
    }

    await connectMetaMaskDevnetSession(client, wallet);
    const account = wallet.accounts[0];
    if (!account) {
      throw new Error("MetaMask did not return a Devnet Solana account.");
    }

    const publicKey = new PublicKey(account.publicKey);
    const owner = publicKey.toBase58();
    setStoredOwner(owner);

    return {
      wallet: wrapWalletStandard(wallet, account),
      owner,
      source: "metamask",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isMetaMaskUnavailableError(message)) {
      return null;
    }
    throw new Error(message);
  }
}

async function connectMetaMaskDevnetSession(client: MultichainClientLike, wallet: MetaMaskWalletStandard) {
  if (typeof wallet.updateSession !== "function") {
    const connectFeature = wallet.features["standard:connect"];
    await connectFeature.connect();
    return;
  }

  const existingSession = await getExistingMetaMaskSession(client);
  if (hasDevnetAccount(existingSession)) {
    wallet.updateSession(getDevnetOnlySession(existingSession), getFirstDevnetAddress(existingSession));
    return;
  }

  const session = await client.createSession({
    optionalScopes: {
      [SOLANA_DEVNET_SCOPE]: {
        methods: [],
        notifications: [],
      },
    },
    sessionProperties: {
      solana_accountChanged_notifications: true,
    },
  });
  wallet.updateSession(getDevnetOnlySession(session), getFirstDevnetAddress(session));
}

async function getExistingMetaMaskSession(client: MultichainClientLike) {
  try {
    return await client.getSession();
  } catch {
    return null;
  }
}

function hasDevnetAccount(session: MultichainSession | null | undefined): session is MultichainSession {
  return Boolean(session?.sessionScopes?.[SOLANA_DEVNET_SCOPE]?.accounts?.length);
}

function getDevnetOnlySession(session: MultichainSession): MultichainSession {
  return {
    ...session,
    sessionScopes: {
      [SOLANA_DEVNET_SCOPE]: session.sessionScopes?.[SOLANA_DEVNET_SCOPE] ?? {},
    },
  };
}

function getFirstDevnetAddress(session: MultichainSession): string | undefined {
  const account = session.sessionScopes?.[SOLANA_DEVNET_SCOPE]?.accounts?.[0];
  return account?.startsWith(`${SOLANA_DEVNET_SCOPE}:`)
    ? account.slice(SOLANA_DEVNET_SCOPE.length + 1)
    : undefined;
}

function isMetaMaskUnavailableError(message: string) {
  return [
    "MetaMask extension not found",
    "No extension found",
    "Failed to connect to MetaMask",
    "chrome is not defined",
    "chrome.runtime",
  ].some((item) => message.includes(item));
}

function getPreferredWalletProvider(): WindowWallet | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }

  const candidates = [
    window.phantom?.solana,
    window.solflare,
    window.solana?.isPhantom || window.solana?.isSolflare ? window.solana : undefined,
  ];

  return candidates.find(
    (provider) =>
      provider?.connect &&
      provider.signTransaction &&
      provider.signAllTransactions
  );
}

function wrapWalletStandard(wallet: WalletStandardWallet, account: WalletStandardAccount): AnchorWalletLike {
  const publicKey = new PublicKey(account.publicKey);
  const signTransaction = wallet.features["solana:signTransaction"].signTransaction;
  const signAndSendTransaction = wallet.features["solana:signAndSendTransaction"]?.signAndSendTransaction;

  return {
    publicKey,
    async signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T> {
      if (tx instanceof VersionedTransaction) {
        throw new Error("Versioned transactions are not supported by this MetaMask bridge yet.");
      }

      const [output] = await signTransaction({
        account,
        chain: SOLANA_DEVNET_CHAIN,
        transaction: tx.serialize({
          requireAllSignatures: false,
          verifySignatures: false,
        }),
      });

      return Transaction.from(Buffer.from(output.signedTransaction)) as T;
    },
    async signAndSendTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<string> {
      if (!signAndSendTransaction) {
        throw new Error("MetaMask does not expose sign-and-send for Solana.");
      }
      if (tx instanceof VersionedTransaction) {
        throw new Error("Versioned transactions are not supported by this MetaMask bridge yet.");
      }

      const [output] = await signAndSendTransaction({
        account,
        chain: SOLANA_DEVNET_CHAIN,
        transaction: tx.serialize({
          requireAllSignatures: false,
          verifySignatures: false,
        }),
        options: {
          commitment: "confirmed",
          maxRetries: 3,
          skipPreflight: false,
        },
      });

      return bs58.encode(Buffer.from(output.signature));
    },
    async signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]> {
      const outputs = await signTransaction(
        ...txs.map((tx) => {
          if (tx instanceof VersionedTransaction) {
            throw new Error("Versioned transactions are not supported by this MetaMask bridge yet.");
          }
          return {
            account,
            chain: SOLANA_DEVNET_CHAIN,
            transaction: tx.serialize({
              requireAllSignatures: false,
              verifySignatures: false,
            }),
          };
        })
      );

      return outputs.map((output: { signedTransaction: Uint8Array }) =>
        Transaction.from(Buffer.from(output.signedTransaction))
      ) as T[];
    },
  };
}

function wrapWallet(provider: ReadyWindowWallet): AnchorWalletLike {
  return {
    publicKey: provider.publicKey,
    async signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T> {
      if (tx instanceof VersionedTransaction) {
        throw new Error("Versioned transactions are not supported by this minimal wallet bridge.");
      }
      return provider.signTransaction(tx) as Promise<T>;
    },
    async signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]> {
      if (txs.some((tx) => tx instanceof VersionedTransaction)) {
        throw new Error("Versioned transactions are not supported by this minimal wallet bridge.");
      }
      return provider.signAllTransactions(txs as Transaction[]) as Promise<T[]>;
    },
  };
}
