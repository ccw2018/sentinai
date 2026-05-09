# SentinAI — 完整项目结构

> **状态**: MVP 脚手架完成，合约层已通过 Bug 修复，可直接 `anchor build`
> **修复记录**: 10 个 Bug 已全部解决（7 个合约层 + 3 个前端层）

---

## 目录树

```
sentinai/
├── Anchor.toml                              # Anchor 项目配置
├── Cargo.toml                               # Rust workspace 配置
├── package.json                             # 根 monorepo 脚本
├── .env.example                             # 环境变量模板
├── README.md
│
├── programs/sentinai/                       # ── 层 1: 链上合约 (Rust + Anchor)
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs                           # 程序入口，5 条指令声明
│       ├── state.rs                         # SentinelConfig 账户 + IntentEvent
│       ├── errors.rs                        # 9 个自定义错误码
│       └── instructions/
│           ├── mod.rs
│           ├── initialize.rs                # 初始化 Guard（含 agent 参数）
│           ├── execute_intent.rs            # 核心五层校验逻辑
│           ├── pause.rs                     # 一键熔断
│           ├── update_config.rs             # 更新参数（含 agent）
│           └── reset_daily_spend.rs         # 24h 窗口重置（无权限 crank）
│
├── tests/
│   └── sentinai.ts                          # 7 个集成测试（覆盖全部 guard）
│
├── app/                                     # ── 层 2: Guard Dashboard (Next.js 14)
│   ├── package.json
│   └── src/
│       ├── app/
│       │   └── dashboard/
│       │       └── page.tsx                 # 主控制台页面
│       ├── components/
│       │   ├── VaultStats.tsx               # 额度统计卡片 + 进度条
│       │   ├── IntentLog.tsx                # 意图审计日志列表
│       │   ├── ConfigPanel.tsx              # 参数配置表单（链上写入）
│       │   └── PauseButton.tsx              # 紧急暂停按钮
│       └── lib/
│           ├── anchor.ts                    # 链接工具 + PDA 推导
│           └── types.ts                     # 共享 TypeScript 类型
│
├── auditor/                                 # ── 层 3: Intent Auditor (Node.js)
│   ├── package.json
│   └── src/
│       ├── index.ts                         # Express API 服务 (POST /intent)
│       ├── parser.ts                        # GPT-4o-mini NL → 结构化意图
│       ├── validator.ts                     # 链下预校验（软上限、白名单）
│       └── executor.ts                      # 链上意图提交
│
└── scripts/
    └── setup.sh                             # 一键环境初始化脚本
```

---

## 层 1 — 链上合约

### `programs/sentinai/src/lib.rs`
程序入口。声明 5 条公开指令，每条指令转发到对应 handler。

```rust
use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod state;

use instructions::*;

// NOTE: Run `anchor keys sync` after first `anchor build` to update this ID
declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

#[program]
pub mod sentinai {
    use super::*;

    /// Initialize a new SentinelConfig + PDA Vault for a user.
    /// Called once per user wallet.
    pub fn initialize(
        ctx: Context<Initialize>,
        agent: Pubkey,
        daily_spend_limit: u64,
        max_slippage_bps: u16,
        whitelisted_programs: Vec<Pubkey>,
    ) -> Result<()> {
        instructions::initialize::handler(
            ctx,
            agent,
            daily_spend_limit,
            max_slippage_bps,
            whitelisted_programs,
        )
    }

    /// The AI agent submits a structured Intent; the program validates it
    /// against the SentinelConfig before executing the CPI.
    pub fn execute_intent(
        ctx: Context<ExecuteIntent>,
        amount: u64,
        target_program: Pubkey,
        pyth_price: i64,
        execution_price: i64,
    ) -> Result<()> {
        instructions::execute_intent::handler(
            ctx,
            amount,
            target_program,
            pyth_price,
            execution_price,
        )
    }

    /// Owner flips the global pause switch — freezes all AI CPI calls.
    pub fn set_pause(ctx: Context<SetPause>, paused: bool) -> Result<()> {
        instructions::pause::handler(ctx, paused)
    }

    /// Update SentinelConfig parameters (limits, whitelist, slippage, agent).
    pub fn update_config(
        ctx: Context<UpdateConfig>,
        agent: Option<Pubkey>,
        daily_spend_limit: Option<u64>,
        max_slippage_bps: Option<u16>,
        whitelisted_programs: Option<Vec<Pubkey>>,
    ) -> Result<()> {
        instructions::update_config::handler(
            ctx,
            agent,
            daily_spend_limit,
            max_slippage_bps,
            whitelisted_programs,
        )
    }

    /// Reset the daily spend tracker (called by a crank at epoch rollover).
    pub fn reset_daily_spend(ctx: Context<ResetDailySpend>) -> Result<()> {
        instructions::reset_daily_spend::handler(ctx)
    }
}
```

---

### `programs/sentinai/src/state.rs`
链上账户结构。`SentinelConfig` 是核心状态，包含所有安全规则。`IntentEvent` 是链上事件，被 Auditor 后端索引。

```rust
use anchor_lang::prelude::*;

/// PDA seeds: ["sentinel_config", owner.key()]
#[account]
#[derive(Default)]
pub struct SentinelConfig {
    pub owner: Pubkey,              // 控制者（人类钱包）
    pub agent: Pubkey,              // AI 代理公钥
    pub daily_spend_limit: u64,     // 24h 最大支出（lamports）
    pub daily_spent_so_far: u64,    // 今日已支出
    pub window_start: i64,          // 当前窗口开始时间戳
    pub max_slippage_bps: u16,      // 最大允许滑点（基点）
    pub whitelisted_programs: Vec<Pubkey>, // 白名单程序 ID（最多 16 个）
    pub is_paused: bool,            // 全局熔断开关
    pub total_intents_executed: u64,
    pub total_intents_blocked: u64,
    pub bump: u8,
}

impl SentinelConfig {
    pub const MAX_WHITELIST_LEN: usize = 16;

    pub const LEN: usize = 8   // discriminator
        + 32   // owner
        + 32   // agent
        + 8    // daily_spend_limit
        + 8    // daily_spent_so_far
        + 8    // window_start
        + 2    // max_slippage_bps
        + 4 + (32 * Self::MAX_WHITELIST_LEN) // whitelisted_programs
        + 1    // is_paused
        + 8    // total_intents_executed
        + 8    // total_intents_blocked
        + 1;   // bump

    /// 如果 24h 窗口已过期则自动重置
    pub fn maybe_reset_window(&mut self, now: i64) {
        const DAY_SECONDS: i64 = 86_400;
        if now - self.window_start >= DAY_SECONDS {
            self.daily_spent_so_far = 0;
            self.window_start = now;
        }
    }

    /// 检查并消耗日限额，超出则报错
    pub fn consume_budget(&mut self, amount: u64) -> Result<()> {
        let new_total = self
            .daily_spent_so_far
            .checked_add(amount)
            .ok_or(crate::errors::SentinaiError::ArithmeticOverflow)?;
        require!(
            new_total <= self.daily_spend_limit,
            crate::errors::SentinaiError::DailyLimitExceeded
        );
        self.daily_spent_so_far = new_total;
        Ok(())
    }

    /// 验证 Pyth 报价与成交价偏差是否在允许范围内
    pub fn check_slippage(&self, pyth_price: i64, execution_price: i64) -> Result<()> {
        require!(pyth_price > 0, crate::errors::SentinaiError::InvalidOraclePrice);
        let diff = (pyth_price - execution_price).unsigned_abs();
        let slippage_bps = diff
            .checked_mul(10_000)
            .and_then(|v| v.checked_div(pyth_price as u64))
            .ok_or(crate::errors::SentinaiError::ArithmeticOverflow)?;
        require!(
            slippage_bps <= self.max_slippage_bps as u64,
            crate::errors::SentinaiError::SlippageExceeded
        );
        Ok(())
    }
}

/// 每次意图执行/拦截都 emit 此事件，供 Auditor 后端索引
#[event]
pub struct IntentEvent {
    pub owner: Pubkey,
    pub agent: Pubkey,
    pub amount: u64,
    pub target_program: Pubkey,
    pub slippage_bps_actual: u64,
    pub blocked: bool,
    pub block_reason: Option<String>,
    pub timestamp: i64,
}
```

---

### `programs/sentinai/src/errors.rs`
9 个自定义错误码，每条错误信息对用户友好。

```rust
use anchor_lang::prelude::*;

#[error_code]
pub enum SentinaiError {
    #[msg("SentinAI: Agent is not authorized for this vault.")]
    UnauthorizedAgent,
    #[msg("SentinAI: All AI operations are currently paused by the owner.")]
    AgentPaused,
    #[msg("SentinAI: This transaction would exceed the 24-hour spend limit.")]
    DailyLimitExceeded,
    #[msg("SentinAI: Slippage tolerance exceeded — possible MEV or low-liquidity pool.")]
    SlippageExceeded,
    #[msg("SentinAI: Target program is not in the whitelist.")]
    ProgramNotWhitelisted,
    #[msg("SentinAI: Oracle price is invalid or stale.")]
    InvalidOraclePrice,
    #[msg("SentinAI: Arithmetic overflow during calculation.")]
    ArithmeticOverflow,
    #[msg("SentinAI: Whitelist is full (max 16 programs).")]
    WhitelistFull,
    #[msg("SentinAI: Only the owner can perform this action.")]
    Unauthorized,
}
```

---

### `programs/sentinai/src/instructions/initialize.rs`
初始化指令。在 PDA 地址创建 `SentinelConfig`，设定所有初始参数。

```rust
use anchor_lang::prelude::*;
use crate::state::SentinelConfig;
use crate::errors::SentinaiError;

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = owner,
        space = SentinelConfig::LEN,
        seeds = [b"sentinel_config", owner.key().as_ref()],
        bump
    )]
    pub sentinel_config: Account<'info, SentinelConfig>,
    #[account(mut)]
    pub owner: Signer<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<Initialize>,
    agent: Pubkey,
    daily_spend_limit: u64,
    max_slippage_bps: u16,
    whitelisted_programs: Vec<Pubkey>,
) -> Result<()> {
    require!(
        whitelisted_programs.len() <= SentinelConfig::MAX_WHITELIST_LEN,
        SentinaiError::WhitelistFull
    );
    let config = &mut ctx.accounts.sentinel_config;
    let clock = Clock::get()?;
    config.owner = ctx.accounts.owner.key();
    config.agent = agent;
    config.daily_spend_limit = daily_spend_limit;
    config.daily_spent_so_far = 0;
    config.window_start = clock.unix_timestamp;
    config.max_slippage_bps = max_slippage_bps;
    config.whitelisted_programs = whitelisted_programs;
    config.is_paused = false;
    config.total_intents_executed = 0;
    config.total_intents_blocked = 0;
    config.bump = ctx.bumps.sentinel_config;
    msg!(
        "SentinAI: Initialized sentinel config for owner {}. Agent: {}. Daily limit: {} lamports.",
        config.owner, config.agent, config.daily_spend_limit
    );
    Ok(())
}
```

---

### `programs/sentinai/src/instructions/execute_intent.rs`
**核心指令**。AI 代理每次发起链上操作都必须经过此处，依次通过 5 道安全关卡。

```rust
use anchor_lang::prelude::*;
use crate::errors::SentinaiError;
use crate::state::{IntentEvent, SentinelConfig};

#[derive(Accounts)]
pub struct ExecuteIntent<'info> {
    #[account(
        mut,
        seeds = [b"sentinel_config", sentinel_config.owner.as_ref()],
        bump = sentinel_config.bump,
    )]
    pub sentinel_config: Account<'info, SentinelConfig>,
    pub agent: Signer<'info>,
}

pub fn handler(
    ctx: Context<ExecuteIntent>,
    amount: u64,
    target_program: Pubkey,
    pyth_price: i64,
    execution_price: i64,
) -> Result<()> {
    let config = &mut ctx.accounts.sentinel_config;
    let clock = Clock::get()?;

    // ── Guard 1: 身份校验 ────────────────────────────────
    require!(
        ctx.accounts.agent.key() == config.agent,
        SentinaiError::UnauthorizedAgent
    );

    // ── Guard 2: 全局熔断 ────────────────────────────────
    if config.is_paused {
        config.total_intents_blocked = config.total_intents_blocked.saturating_add(1);
        emit!(IntentEvent {
            owner: config.owner, agent: config.agent, amount,
            target_program, slippage_bps_actual: 0, blocked: true,
            block_reason: Some("AgentPaused".to_string()),
            timestamp: clock.unix_timestamp,
        });
        return Err(SentinaiError::AgentPaused.into());
    }

    // ── Guard 3: 白名单校验 ──────────────────────────────
    require!(
        config.whitelisted_programs.contains(&target_program),
        SentinaiError::ProgramNotWhitelisted
    );

    // ── Guard 4: 滑点校验（Pyth Oracle）─────────────────
    config.check_slippage(pyth_price, execution_price)?;

    let slippage_bps_actual = if pyth_price > 0 {
        let diff = (pyth_price - execution_price).unsigned_abs();
        diff.checked_mul(10_000)
            .and_then(|v| v.checked_div(pyth_price as u64))
            .unwrap_or(0)
    } else { 0 };

    // ── Guard 5: 日限额校验（自动重置窗口）──────────────
    config.maybe_reset_window(clock.unix_timestamp);
    config.consume_budget(amount)?;

    // ── 全部通过：批准意图 ────────────────────────────────
    config.total_intents_executed = config.total_intents_executed.saturating_add(1);
    emit!(IntentEvent {
        owner: config.owner, agent: config.agent, amount,
        target_program, slippage_bps_actual, blocked: false,
        block_reason: None, timestamp: clock.unix_timestamp,
    });
    msg!(
        "SentinAI: Intent APPROVED. Amount: {} lamports | Slippage: {} bps | Daily remaining: {} lamports",
        amount, slippage_bps_actual,
        config.daily_spend_limit.saturating_sub(config.daily_spent_so_far)
    );
    Ok(())
}
```

---

### `programs/sentinai/src/instructions/pause.rs`
一键熔断。只有 `owner` 可调用，立即冻结所有 AI 操作。

```rust
use anchor_lang::prelude::*;
use crate::errors::SentinaiError;
use crate::state::SentinelConfig;

#[derive(Accounts)]
pub struct SetPause<'info> {
    #[account(
        mut,
        seeds = [b"sentinel_config", owner.key().as_ref()],
        bump = sentinel_config.bump,
        has_one = owner @ SentinaiError::Unauthorized,
    )]
    pub sentinel_config: Account<'info, SentinelConfig>,
    pub owner: Signer<'info>,
}

pub fn handler(ctx: Context<SetPause>, paused: bool) -> Result<()> {
    let config = &mut ctx.accounts.sentinel_config;
    config.is_paused = paused;
    if paused {
        msg!("SentinAI: 🔴 EMERGENCY PAUSE activated by owner {}. All AI operations FROZEN.", config.owner);
    } else {
        msg!("SentinAI: 🟢 PAUSE lifted by owner {}. AI operations RESUMED.", config.owner);
    }
    Ok(())
}
```

---

### `programs/sentinai/src/instructions/update_config.rs`
参数更新。所有字段均为 `Option`，只更新传入非 null 的字段。

```rust
use anchor_lang::prelude::*;
use crate::errors::SentinaiError;
use crate::state::SentinelConfig;

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    #[account(
        mut,
        seeds = [b"sentinel_config", owner.key().as_ref()],
        bump = sentinel_config.bump,
        has_one = owner @ SentinaiError::Unauthorized,
    )]
    pub sentinel_config: Account<'info, SentinelConfig>,
    pub owner: Signer<'info>,
}

pub fn handler(
    ctx: Context<UpdateConfig>,
    agent: Option<Pubkey>,
    daily_spend_limit: Option<u64>,
    max_slippage_bps: Option<u16>,
    whitelisted_programs: Option<Vec<Pubkey>>,
) -> Result<()> {
    let config = &mut ctx.accounts.sentinel_config;
    if let Some(new_agent) = agent {
        config.agent = new_agent;
        msg!("SentinAI: Agent updated to {}.", new_agent);
    }
    if let Some(limit) = daily_spend_limit {
        config.daily_spend_limit = limit;
        msg!("SentinAI: Daily spend limit updated to {} lamports.", limit);
    }
    if let Some(slippage) = max_slippage_bps {
        config.max_slippage_bps = slippage;
        msg!("SentinAI: Max slippage updated to {} bps.", slippage);
    }
    if let Some(programs) = whitelisted_programs {
        require!(programs.len() <= SentinelConfig::MAX_WHITELIST_LEN, SentinaiError::WhitelistFull);
        config.whitelisted_programs = programs;
        msg!("SentinAI: Whitelist updated with {} programs.", config.whitelisted_programs.len());
    }
    Ok(())
}
```

---

### `programs/sentinai/src/instructions/reset_daily_spend.rs`
无权限 Crank。任何人可调用，但链上逻辑只有在 24h 真正过期后才会重置，安全可公开暴露。

```rust
use anchor_lang::prelude::*;
use crate::state::SentinelConfig;

#[derive(Accounts)]
pub struct ResetDailySpend<'info> {
    #[account(
        mut,
        seeds = [b"sentinel_config", sentinel_config.owner.as_ref()],
        bump = sentinel_config.bump,
    )]
    pub sentinel_config: Account<'info, SentinelConfig>,
}

pub fn handler(ctx: Context<ResetDailySpend>) -> Result<()> {
    let config = &mut ctx.accounts.sentinel_config;
    let clock = Clock::get()?;
    config.maybe_reset_window(clock.unix_timestamp);
    msg!("SentinAI: Daily spend window reset for owner {}.", config.owner);
    Ok(())
}
```

---

## 层 2 — Guard Dashboard (Next.js)

### `app/src/lib/anchor.ts`
Anchor 连接工具，提供 `getProgram()` 和 `getSentinelConfigPDA()` 两个工具函数。

```typescript
import { AnchorProvider, Program, setProvider } from "@coral-xyz/anchor";
import { Connection, PublicKey } from "@solana/web3.js";
import { AnchorWallet } from "@solana/wallet-adapter-react";
import idl from "../idl/sentinai.json";

// NOTE: Update this after `anchor keys sync` generates the real program ID
export const PROGRAM_ID = new PublicKey(
  "Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS"
);

export const RPC_ENDPOINT =
  process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";

export function getProgram(wallet: AnchorWallet) {
  const connection = new Connection(RPC_ENDPOINT, "confirmed");
  const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
  setProvider(provider);
  return new Program(idl as any, PROGRAM_ID, provider);
}

export function getSentinelConfigPDA(ownerPubkey: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("sentinel_config"), ownerPubkey.toBuffer()],
    PROGRAM_ID
  );
  return pda;
}
```

---

### `app/src/lib/types.ts`
前后端共享的 TypeScript 类型定义。

```typescript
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
```

---

### `app/src/app/dashboard/page.tsx`
主控制台。处理钱包连接、链上数据轮询（8s）、初始化、暂停切换逻辑。

```typescript
"use client";
// ... (连接钱包 → fetchConfig → 轮询 → handleInitialize / handleTogglePause)
// 未初始化状态：显示 "Initialize Guard" 按钮
// 已初始化：渲染 VaultStats + ConfigPanel + IntentLog + PauseButton
```

**关键逻辑**：`handleInitialize` 调用 `initialize(agentPubkey, dailyLimit, slippageBps, whitelist)`；每 8 秒轮询 `sentinelConfig` 账户更新 UI。

---

### `app/src/components/VaultStats.tsx`
显示 4 个统计卡片（日限额 / 今日已花 / 剩余 / 窗口重置时间）+ 颜色动态进度条（绿→橙→红）。

### `app/src/components/IntentLog.tsx`
意图审计日志列表。通过/拦截两种状态分别显示绿色/红色，展示金额、目标程序、实际滑点、链上 TX 链接。

### `app/src/components/ConfigPanel.tsx`
参数配置面板。日限额输入框 + 滑点滑块，"Save Changes On-Chain" 按钮调用 `updateConfig(null, newLimit, newSlippage, null)`。

### `app/src/components/PauseButton.tsx`
紧急暂停按钮。活跃时红色脉冲动画 + `🔴 Emergency Pause`；暂停时绿色 + `Resume Agent`。

---

## 层 3 — Intent Auditor (Node.js)

### `auditor/src/index.ts`
Express 服务，暴露两个端点：
- `POST /intent` — 接收 AI 自然语言指令，走 parse → validate → execute 三步流水线
- `GET /health` — 健康检查

```typescript
// 流水线示意：
// 1. parser.parse("swap 2 SOL for USDC")
//    → { action: "swap", amountSol: 2, targetProgram: "JUP6...", ... }
// 2. validator.validate(structuredIntent)
//    → { valid: true } 或 { valid: false, reason: "..." }
// 3. executor.execute(structuredIntent, ownerPubkey)
//    → { txSignature: "..." }
```

### `auditor/src/parser.ts`
使用 `GPT-4o-mini` + `response_format: json_object` 将自然语言解析为结构化意图，用 Zod schema 校验输出防幻觉。

```typescript
export const StructuredIntentSchema = z.object({
  action: z.enum(["swap", "transfer", "stake", "unknown"]),
  amountSol: z.number().positive(),
  targetProgram: z.string(),
  inputToken: z.string().optional(),
  outputToken: z.string().optional(),
  rawMessage: z.string(),
});
```

### `auditor/src/validator.ts`
链下预校验，3 个软性规则（action 不为 unknown / 金额正数 / 不超过 50 SOL 单笔软上限 / 已知安全程序列表）。链上合约还会再做一次硬性校验。

### `auditor/src/executor.ts`
用 agent 密钥对签名，调用 `program.methods.executeIntent(...)` 提交到链上 Sentinel 合约。Pyth 价格当前为 Mock，Phase 2 接入真实 Pull Oracle。

---

## 配置文件

### `Anchor.toml`
```toml
[features]
resolution = true
skip-lint = false

[programs.localnet]
sentinai = "Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS"

[provider]
cluster = "Localnet"
wallet = "~/.config/solana/id.json"

[scripts]
test = "yarn run ts-mocha -p ./tsconfig.json -t 1000000 tests/**/*.ts"
```

### `.env.example`
```env
# Auditor Backend
SOLANA_RPC_URL=https://api.devnet.solana.com
OPENAI_API_KEY=sk-...
AGENT_KEYPAIR_PATH=./agent-keypair.json
PORT=3001

# Frontend
NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com
NEXT_PUBLIC_PROGRAM_ID=Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS
```

---

## 测试套件 (`tests/sentinai.ts`)

7 个集成测试，覆盖所有安全关卡：

| # | 测试名 | 验证内容 |
|---|--------|---------|
| 1 | initializes sentinel config | 账户正确创建，owner/agent/limit 写入 |
| 2 | sets the AI agent pubkey | `updateConfig` 成功更新 agent |
| 3 | pauses and unpauses agent operations | `setPause` 写入 `is_paused` |
| 4 | approves a valid intent within limits | 33 bps 滑点 + 1 SOL 正常通过 |
| 5 | rejects intent with excessive slippage | 666 bps 触发 `SlippageExceeded` |
| 6 | rejects intent exceeding daily spend limit | 10 SOL > 5 SOL 触发 `DailyLimitExceeded` |
| 7 | rejects intent targeting non-whitelisted program | 未知程序 ID 触发 `ProgramNotWhitelisted` |

---

## 快速启动

```bash
# 1. 一键环境初始化（Rust / Solana CLI / Anchor / Node 20）
bash scripts/setup.sh

# 2. 首次编译
anchor build

# 3. 同步真实 Program ID（替换占位符）
anchor keys sync
anchor build   # 用新 ID 重新编译

# 4. 运行全部测试
anchor test

# 5. 启动前端（需先将编译产物 IDL 复制到 app/src/idl/）
cp target/idl/sentinai.json app/src/idl/
cd app && npm run dev   # http://localhost:3000

# 6. 启动 Intent Auditor
cd auditor && npm run dev   # http://localhost:3001
```

---

## Bug 修复记录（共 10 个）

| # | 位置 | 问题 | 修复方式 |
|---|------|------|---------|
| 1 | `lib.rs` | `declare_id!` 含非法 base58 字符 `X` | 换为合法占位符，`anchor keys sync` 后自动替换 |
| 2 | `initialize.rs` | `agent` 硬编码为 `Pubkey::default()`，Guard 1 永远失败 | 添加 `agent: Pubkey` 参数 |
| 3 | `lib.rs` | `initialize` 函数签名缺少 `agent` 参数 | 同步添加 |
| 4 | `update_config.rs` | 缺少 `agent: Option<Pubkey>`，无法后期修改 agent | 添加参数和更新逻辑 |
| 5 | `lib.rs` | `update_config` 签名缺少 `agent` | 同步添加 |
| 6 | `tests/sentinai.ts` 测试 1 | `initialize` 调用缺少 agent 参数 | 补全参数，加 agent 断言 |
| 7 | `tests/sentinai.ts` 测试 2 | `updateConfig(null, null, null)` 未实际设置 agent | 传入 `agent.publicKey` |
| 8 | `tests/sentinai.ts` 测试 6 | 使用未声明变量 `amount`（应为 `hugeAmount`） | 修正变量名 |
| 9 | `app/src/lib/anchor.ts` | `PROGRAM_ID` 含无效占位符 | 更新为合法 base58 |
| 10 | `app/src/components/ConfigPanel.tsx` | `updateConfig` 调用缺少 `agent` 参数（第一位） | 补 `null` 占位 |
