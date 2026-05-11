import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { expect, assert } from "chai";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";

describe("sentinai", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.Sentinai as Program;
  const owner = provider.wallet;
  const initialAgent = Keypair.generate();
  const replacementAgent = Keypair.generate();
  const whitelistedProgram = Keypair.generate().publicKey;
  const rogueProgram = Keypair.generate().publicKey;
  const dailyLimit = new anchor.BN(5 * LAMPORTS_PER_SOL);
  let activeAgent = initialAgent;

  const [configPDA] = PublicKey.findProgramAddressSync(
    [Buffer.from("sentinel_config"), owner.publicKey.toBuffer()],
    program.programId
  );

  async function expectProgramError(promise: Promise<unknown>, expected: string) {
    try {
      await promise;
      assert.fail(`Expected error containing ${expected}`);
    } catch (error) {
      expect(String(error)).to.include(expected);
    }
  }

  it("1. initializes sentinel config", async () => {
    await program.methods
      .initialize(initialAgent.publicKey, dailyLimit, 500, [whitelistedProgram])
      .accounts({
        sentinelConfig: configPDA,
        owner: owner.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const account = await (program.account as any).sentinelConfig.fetch(configPDA);
    expect(account.owner.toBase58()).to.equal(owner.publicKey.toBase58());
    expect(account.agent.toBase58()).to.equal(initialAgent.publicKey.toBase58());
    expect(account.dailySpendLimit.toString()).to.equal(dailyLimit.toString());
    expect(account.maxSlippageBps).to.equal(500);
    expect(account.isPaused).to.be.false;
  });

  it("2. sets the AI agent pubkey", async () => {
    await program.methods
      .updateConfig(replacementAgent.publicKey, null, null, null)
      .accounts({
        sentinelConfig: configPDA,
        owner: owner.publicKey,
      })
      .rpc();

    const account = await (program.account as any).sentinelConfig.fetch(configPDA);
    expect(account.agent.toBase58()).to.equal(replacementAgent.publicKey.toBase58());
    activeAgent = replacementAgent;
  });

  it("3. pauses and unpauses agent operations", async () => {
    await program.methods
      .setPause(true)
      .accounts({
        sentinelConfig: configPDA,
        owner: owner.publicKey,
      })
      .rpc();

    let account = await (program.account as any).sentinelConfig.fetch(configPDA);
    expect(account.isPaused).to.be.true;

    await expectProgramError(
      program.methods
        .executeIntent(
          new anchor.BN(1 * LAMPORTS_PER_SOL),
          whitelistedProgram,
          new anchor.BN(150_000_000),
          new anchor.BN(149_500_000)
        )
        .accounts({
          sentinelConfig: configPDA,
          agent: activeAgent.publicKey,
        })
        .signers([activeAgent])
        .rpc(),
      "AgentPaused"
    );

    await program.methods
      .setPause(false)
      .accounts({
        sentinelConfig: configPDA,
        owner: owner.publicKey,
      })
      .rpc();

    account = await (program.account as any).sentinelConfig.fetch(configPDA);
    expect(account.isPaused).to.be.false;
  });

  it("4. approves a valid intent within limits", async () => {
    await program.methods
      .executeIntent(
        new anchor.BN(1 * LAMPORTS_PER_SOL),
        whitelistedProgram,
        new anchor.BN(150_000_000),
        new anchor.BN(149_500_000)
      )
      .accounts({
        sentinelConfig: configPDA,
        agent: activeAgent.publicKey,
      })
      .signers([activeAgent])
      .rpc();

    const account = await (program.account as any).sentinelConfig.fetch(configPDA);
    expect(account.dailySpentSoFar.toString()).to.equal(
      new anchor.BN(1 * LAMPORTS_PER_SOL).toString()
    );
    expect(account.totalIntentsExecuted.toNumber()).to.equal(1);
  });

  it("5. rejects intent with excessive slippage", async () => {
    await expectProgramError(
      program.methods
        .executeIntent(
          new anchor.BN(1 * LAMPORTS_PER_SOL),
          whitelistedProgram,
          new anchor.BN(150_000_000),
          new anchor.BN(140_000_000)
        )
        .accounts({
          sentinelConfig: configPDA,
          agent: activeAgent.publicKey,
        })
        .signers([activeAgent])
        .rpc(),
      "SlippageExceeded"
    );
  });

  it("6. rejects intent exceeding daily spend limit", async () => {
    await expectProgramError(
      program.methods
        .executeIntent(
          new anchor.BN(10 * LAMPORTS_PER_SOL),
          whitelistedProgram,
          new anchor.BN(150_000_000),
          new anchor.BN(149_500_000)
        )
        .accounts({
          sentinelConfig: configPDA,
          agent: activeAgent.publicKey,
        })
        .signers([activeAgent])
        .rpc(),
      "DailyLimitExceeded"
    );
  });

  it("7. rejects intent targeting a non-whitelisted program", async () => {
    await expectProgramError(
      program.methods
        .executeIntent(
          new anchor.BN(1 * LAMPORTS_PER_SOL),
          rogueProgram,
          new anchor.BN(150_000_000),
          new anchor.BN(149_500_000)
        )
        .accounts({
          sentinelConfig: configPDA,
          agent: activeAgent.publicKey,
        })
        .signers([activeAgent])
        .rpc(),
      "ProgramNotWhitelisted"
    );

    const account = await (program.account as any).sentinelConfig.fetch(configPDA);
    expect(account.totalIntentsExecuted.toNumber()).to.equal(1);
    expect(account.totalIntentsBlocked.toNumber()).to.equal(4);
  });
});
