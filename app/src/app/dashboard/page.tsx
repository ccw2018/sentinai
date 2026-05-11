"use client";

import { BN } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { useEffect, useMemo, useState } from "react";
import { ConfigFormValue, ConfigPanel } from "../../components/ConfigPanel";
import { IntentLog } from "../../components/IntentLog";
import { PauseButton } from "../../components/PauseButton";
import { VaultStats } from "../../components/VaultStats";
import {
  assertProgramDeployed,
  describeTransactionError,
  fetchRecentIntentEvents,
  fetchSentinelConfig,
  getConnection,
  getProgram,
  getSentinelConfigPDA,
} from "../../lib/anchor";
import { IntentEvent, SentinelConfigAccount } from "../../lib/types";
import {
  connectInjectedWallet,
  getStoredOwner,
  getWalletState,
  setStoredOwner,
} from "../../lib/wallet";
import { AnchorWalletLike } from "../../lib/anchor";

const MOCK_PROGRAM = "11111111111111111111111111111111";

const initialConfig = (owner = "Connect wallet to load owner"): SentinelConfigAccount => ({
  owner,
  agent: "",
  dailySpendLimit: 1_000_000_000,
  dailySpentSoFar: 0,
  windowStart: Math.floor(Date.now() / 1000),
  maxSlippageBps: 500,
  whitelistedPrograms: [MOCK_PROGRAM],
  isPaused: false,
  totalIntentsExecuted: 0,
  totalIntentsBlocked: 0,
  bump: 0,
});

function configToFormValue(config: SentinelConfigAccount): ConfigFormValue {
  return {
    agent: config.agent,
    dailyLimitSol: (config.dailySpendLimit / 1e9).toString(),
    maxSlippageBps: config.maxSlippageBps.toString(),
    whitelist: config.whitelistedPrograms.join("\n"),
  };
}

export default function DashboardPage() {
  const [ownerAddress, setOwnerAddress] = useState<string | null>(null);
  const [walletState, setWalletState] = useState<{
    wallet: AnchorWalletLike | null;
    owner: string | null;
    source: "metamask" | "window.solana" | "localStorage" | null;
  }>({ wallet: null, owner: null, source: null });
  const [hydrated, setHydrated] = useState(false);
  const [config, setConfig] = useState<SentinelConfigAccount>(initialConfig());
  const [events, setEvents] = useState<IntentEvent[]>([]);
  const [status, setStatus] = useState("Waiting for owner address.");
  const [busy, setBusy] = useState(false);
  const [connectedWallet, setConnectedWallet] = useState<AnchorWalletLike | null>(null);
  const [formValue, setFormValue] = useState<ConfigFormValue>(() => configToFormValue(initialConfig()));
  const [formDirty, setFormDirty] = useState(false);

  const activeWallet = hydrated ? connectedWallet ?? walletState.wallet : null;
  const currentOwner = hydrated ? ownerAddress ?? walletState.owner : null;
  const canSign = hydrated && Boolean(activeWallet);
  const isInitialized = hydrated && Boolean(config.agent);

  const chainFormValue = useMemo(() => configToFormValue(config), [config]);

  useEffect(() => {
    if (!formDirty) {
      setFormValue(chainFormValue);
    }
  }, [chainFormValue, formDirty]);

  useEffect(() => {
    setHydrated(true);
    const nextWalletState = getWalletState();
    setWalletState(nextWalletState);
    setOwnerAddress(nextWalletState.owner ?? getStoredOwner());
  }, []);

  useEffect(() => {
    if (!currentOwner) {
      setConfig(initialConfig());
      setEvents([]);
      return;
    }

    let disposed = false;

    async function load() {
      try {
        const owner = new PublicKey(currentOwner);
        await assertProgramDeployed();
        const [nextConfig, nextEvents] = await Promise.all([
          fetchSentinelConfig(owner),
          fetchRecentIntentEvents(owner),
        ]);

        if (disposed) {
          return;
        }

        if (nextConfig) {
          setConfig(nextConfig);
          setStatus(`Loaded ${nextConfig.isPaused ? "paused" : "active"} guard from chain.`);
        } else {
          setConfig(initialConfig(currentOwner));
          setStatus("Guard not initialized on chain yet.");
        }
        setEvents(nextEvents);
      } catch (error) {
        if (!disposed) {
          setStatus(error instanceof Error ? error.message : "Failed to load guard state.");
        }
      }
    }

    load();
    const timer = window.setInterval(load, 8000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [currentOwner]);

  async function connectWallet() {
    setBusy(true);
    try {
      const next = await connectInjectedWallet();
      setOwnerAddress(next.owner);
      setConnectedWallet(next.wallet);
      setStatus(`Connected injected wallet ${next.owner}.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Wallet connection failed.");
    } finally {
      setBusy(false);
    }
  }

  function useStoredOwnerAddress() {
    const nextOwner = window.prompt("Owner public key", currentOwner ?? "")?.trim();
    if (!nextOwner) {
      return;
    }
    try {
      new PublicKey(nextOwner);
      setStoredOwner(nextOwner);
      setOwnerAddress(nextOwner);
      setConnectedWallet(null);
      setStatus(`Using read-only owner ${nextOwner}.`);
    } catch {
      setStatus("Invalid owner public key.");
    }
  }

  function updateFormValue(value: ConfigFormValue) {
    setFormDirty(true);
    setFormValue(value);
  }

  async function submitProgramTransaction(builder: any) {
    if (!activeWallet) {
      throw new Error("Wallet signer is required.");
    }

    if (activeWallet.signAndSendTransaction) {
      const connection = getConnection();
      const tx = await builder.transaction();
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.feePayer = activeWallet.publicKey;
      tx.recentBlockhash = blockhash;

      const signature = await activeWallet.signAndSendTransaction(tx);
      await connection.confirmTransaction(
        {
          signature,
          blockhash,
          lastValidBlockHeight,
        },
        "confirmed"
      );
      return signature;
    }

    return builder.rpc();
  }

  async function saveConfig(value: ConfigFormValue) {
    setBusy(true);
    try {
      if (!currentOwner) {
        throw new Error("Owner address is required.");
      }

      const whitelist = value.whitelist
        .split(/\s+/)
        .map((item) => item.trim())
        .filter(Boolean);

      const agent = new PublicKey(value.agent);
      whitelist.forEach((programId) => new PublicKey(programId));
      const dailyLimit = Number(value.dailyLimitSol);
      const slippage = Number(value.maxSlippageBps);

      if (!Number.isFinite(dailyLimit) || dailyLimit < 0) {
        throw new Error("Invalid daily limit");
      }
      if (!Number.isInteger(slippage) || slippage < 0 || slippage > 10_000) {
        throw new Error("Invalid slippage bps");
      }

      if (!activeWallet) {
        setConfig((current) => ({
          ...current,
          owner: currentOwner,
          agent: agent.toBase58(),
          dailySpendLimit: Math.round(dailyLimit * 1e9),
          maxSlippageBps: slippage,
          whitelistedPrograms: whitelist,
        }));
        setStatus("Read-only mode: values updated locally. Connect a wallet to submit on chain.");
        return;
      }

      const program = getProgram(activeWallet) as any;
      const owner = new PublicKey(currentOwner);
      const sentinelConfig = getSentinelConfigPDA(owner);
      const dailySpendLimit = new BN(Math.round(dailyLimit * 1e9));

      await assertProgramDeployed();

      if (isInitialized) {
        await submitProgramTransaction(
          program.methods
          .updateConfig(agent, dailySpendLimit, slippage, whitelist.map((item) => new PublicKey(item)))
          .accounts({
            sentinelConfig,
            owner,
          })
        );
        setStatus("Configuration updated on chain.");
      } else {
        await submitProgramTransaction(
          program.methods
          .initialize(agent, dailySpendLimit, slippage, whitelist.map((item) => new PublicKey(item)))
          .accounts({
            sentinelConfig,
            owner,
            systemProgram: SystemProgram.programId,
          })
        );
        setStatus("Guard initialized on chain.");
      }

      const refreshed = await fetchSentinelConfig(owner);
      if (refreshed) {
        setConfig(refreshed);
        setFormValue(configToFormValue(refreshed));
        setFormDirty(false);
      }
    } catch (error) {
      setStatus(await describeTransactionError(error));
    } finally {
      setBusy(false);
    }
  }

  async function togglePause() {
    setBusy(true);
    try {
      if (!currentOwner) {
        throw new Error("Owner address is required.");
      }
      if (!activeWallet) {
        setConfig((current) => ({ ...current, isPaused: !current.isPaused }));
        setStatus(config.isPaused ? "Read-only mode: resumed locally." : "Read-only mode: paused locally.");
        return;
      }

      const program = getProgram(activeWallet) as any;
      const owner = new PublicKey(currentOwner);
      await assertProgramDeployed();
      await submitProgramTransaction(
        program.methods
          .setPause(!config.isPaused)
          .accounts({
            sentinelConfig: getSentinelConfigPDA(owner),
            owner,
          })
      );

      const refreshed = await fetchSentinelConfig(owner);
      if (refreshed) {
        setConfig(refreshed);
      }
      setStatus(!config.isPaused ? "Emergency pause submitted on chain." : "Agent resumed on chain.");
    } catch (error) {
      setStatus(await describeTransactionError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <div className="shell">
        <header className="topbar">
          <div>
            <h1 className="title">SentinAI Guard</h1>
            <p className="subtitle">Policy controls and audit trail for a Solana AI agent vault.</p>
          </div>
          <div className="row">
            <button type="button" className="button secondary" onClick={useStoredOwnerAddress} disabled={busy}>
              Set Owner
            </button>
            <button type="button" className="button secondary" onClick={connectWallet} disabled={busy}>
              {canSign ? "Wallet Ready" : "Connect Wallet"}
            </button>
            <PauseButton isPaused={config.isPaused} disabled={!hydrated || !currentOwner || busy} onToggle={togglePause} />
          </div>
        </header>

        <div className="panel">
          <div className="row">
            <span className="muted">Owner</span>
            <span className="mono">{currentOwner ?? "Not set"}</span>
          </div>
          <div className="row">
            <span className="muted">Mode</span>
            <span>{canSign ? "Wallet signer connected" : "Read-only"}</span>
          </div>
        </div>

        {isInitialized ? <VaultStats config={config} /> : null}

        <p className="muted">{status}</p>

        <div className="grid">
          <ConfigPanel
            value={formValue}
            disabled={!hydrated || !currentOwner || busy}
            submitLabel={isInitialized ? "Save Changes On-Chain" : "Initialize Guard"}
            onChange={updateFormValue}
            onSubmit={saveConfig}
          />
          <IntentLog events={events} />
        </div>
      </div>
    </main>
  );
}
