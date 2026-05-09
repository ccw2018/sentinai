import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Sentinai } from "../target/types/sentinai";
import { expect } from "chai";
import { 
  PublicKey, 
  SystemProgram, 
  Keypair, 
  LAMPORTS_PER_SOL 
} from "@solana/web3.js";
const mockProgramId = Keypair.generate().publicKey;
describe("sentinai", () => {
  // 配置 Provider 指向本地节点
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.Sentinai as Program<Sentinai>;
  const owner = provider.wallet;
  
  // 模拟 AI Agent 密钥对
  const agent = Keypair.generate();
  
  // 计算 SentinelConfig PDA 地址
  const [configPDA] = PublicKey.findProgramAddressSync(
    [Buffer.from("sentinel_config"), owner.publicKey.toBuffer()],
    program.programId
  );

  // 设置初始限制：每天 1 SOL (1,000,000,000 Lamports)
  const dailyLimit = new anchor.BN(1 * LAMPORTS_PER_SOL);

  it("1. 初始化 SentinAI 配置 (Initialize)", async () => {
    // 修正后的调用：补齐 max_slippage_bps 和 whitelisted_programs
    const tx = await program.methods
      .initialize(
        agent.publicKey,           // agent
        dailyLimit,                // daily_spend_limit
        500,                       // max_slippage_bps (例如 5%)
        [mockProgramId]                         // whitelisted_programs (空数组)
      )
      .accounts({
        sentinelConfig: configPDA, // 确保这个 Key 名与 IDL 一致
        owner: owner.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    console.log("Initialize Tx Signature:", tx);

    const account = await program.account.sentinelConfig.fetch(configPDA);
    expect(account.owner.toBase58()).to.equal(owner.publicKey.toBase58());
    expect(account.agent.toBase58()).to.equal(agent.publicKey.toBase58());
    expect(account.dailySpendLimit.toString()).to.equal(dailyLimit.toString());
    expect(account.isPaused).to.be.false;
  });

  it("2. 执行合规意图 (Execute Intent)", async () => {
    // 模拟一次 0.1 SOL 的操作
    const spendAmount = new anchor.BN(0.1 * LAMPORTS_PER_SOL);
    const pythPrice = new anchor.BN(150_000_000); // 假设价格 $150.00
    const execPrice = new anchor.BN(149_500_000); // 实际成交价（滑点极小）

    const tx = await program.methods
      .executeIntent(spendAmount, mockProgramId, pythPrice, execPrice)
      .accounts({
        sentinelConfig: configPDA,
        agent: agent.publicKey,
      })
      .signers([agent]) // 必须由 Agent 签名确认
      .rpc();

    const account = await program.account.sentinelConfig.fetch(configPDA);
    expect(account.dailySpentSoFar.toNumber()).to.equal(spendAmount.toNumber());
    expect(account.totalIntentsExecuted.toNumber()).to.equal(1);
  });

  it("3. 拦截超限意图 (Block Over-limit)", async () => {
    // 尝试执行一个超过每日限额的意图 (2 SOL)
    const bigAmount = new anchor.BN(2 * LAMPORTS_PER_SOL);
    
    try {
      await program.methods
        .executeIntent(bigAmount, mockProgramId, new anchor.BN(1), new anchor.BN(1))
        .accounts({
          sentinelConfig: configPDA,
          agent: agent.publicKey,
        })
        .signers([agent])
        .rpc();
      expect.fail("意图超限但未被拦截");
    } catch (err: any) {
      // 这里的错误码应对应 errors.rs 中的 DailyLimitExceeded (6002)
      expect(err.toString()).to.include("DailyLimitExceeded");
    }
  });

  it("4. 紧急熔断测试 (Pause/Resume)", async () => {
    // 暂停 Agent
    await program.methods
      .setPause(true)
      .accounts({
        sentinelConfig: configPDA,
        owner: owner.publicKey,
      })
      .rpc();

    let account = await program.account.sentinelConfig.fetch(configPDA);
    expect(account.isPaused).to.be.true;

    // 尝试在暂停状态下执行
    try {
      await program.methods
        .executeIntent(new anchor.BN(100), Keypair.generate().publicKey, new anchor.BN(1), new anchor.BN(1))
        .accounts({
          sentinelConfig: configPDA,
          agent: agent.publicKey,
        })
        .signers([agent])
        .rpc();
      expect.fail("熔断状态下不应允许执行");
    } catch (err: any) {
      expect(err.toString()).to.include("AgentPaused");
    }
  });
});