## 中文说明

SentinAI Guard 是一个面向 Solana AI Agent 的安全防护原型。项目由三部分组成：Anchor 链上合约、Next.js 控制台，以及 Node.js 意图审计服务。它的目标是在 AI Agent 提交链上操作前，先经过 owner 配置的安全策略校验。

## 功能概览

- 为每个 owner 创建独立的 `SentinelConfig` PDA，用来保存 owner、授权 agent、每日额度、最大滑点、白名单、暂停状态和审计计数。
- 每次 agent 提交 intent 时，链上会校验 agent 身份、暂停状态、目标程序白名单、滑点和每日额度。
- 合规 intent 会被批准并计入 `total_intents_executed`。
- 被拦截 intent 会计入 `total_intents_blocked`，并通过 `IntentEvent` 记录拦截原因。
- 前端控制台支持读取 guard 状态、初始化配置、更新策略、紧急暂停和查看最近事件。
- auditor 服务支持把自然语言 prompt 解析成结构化 intent，并在链下做一层预校验后提交到链上。

## 项目结构

```text
sentinai/
├── programs/sentinai/        # Anchor/Rust 链上合约
├── tests/                    # Anchor 集成测试
├── app/                      # Next.js Guard 控制台
├── auditor/                  # Node.js Intent Auditor 服务
├── scripts/                  # 辅助脚本
├── Anchor.toml               # Anchor 配置
├── Cargo.toml                # Rust workspace 配置
├── package.json              # 根目录脚本
└── .env.example              # 环境变量模板
```

## 链上合约

合约位于 `programs/sentinai`，主要提供 5 个指令：

- `initialize`：为 owner 初始化 `SentinelConfig`。
- `execute_intent`：校验并记录 AI Agent 的 intent。
- `update_config`：更新 agent、每日额度、最大滑点和白名单。
- `set_pause`：开启或关闭紧急暂停。
- `reset_daily_spend`：在 24 小时窗口过期后重置每日花费。

核心账户是 `SentinelConfig`，包含：

- `owner`：人类控制者钱包。
- `agent`：被授权的 AI Agent 签名钱包。
- `daily_spend_limit`：24 小时最大支出额度，单位为 lamports。
- `daily_spent_so_far`：当前窗口已用额度。
- `max_slippage_bps`：最大允许滑点，单位为 bps。
- `whitelisted_programs`：允许调用的目标程序 ID。
- `is_paused`：全局熔断开关。
- `total_intents_executed` / `total_intents_blocked`：执行和拦截计数。

## 前端控制台

前端位于 `app`。控制台可以连接浏览器注入的钱包，读取 owner 对应的 `SentinelConfig` PDA，初始化 guard，更新策略，暂停或恢复 agent，并展示最近的 intent 事件。

如果没有连接签名钱包，也可以通过手动设置 owner 公钥进入只读模式，用于查看链上状态。

启动前端：

```bash
npm run dev:app
```

## Auditor 服务

auditor 位于 `auditor`，提供两个接口：

- `GET /health`：健康检查。
- `POST /api/intent`：接收 prompt 和 owner 地址，执行 parse -> validate -> execute 流程。

当 `OPENAI_API_KEY` 已设置时，parser 会调用 OpenAI 解析自然语言；未设置时，会使用确定性的本地 fallback，方便开发调试。

启动 auditor：

```bash
npm run dev:auditor
```

提交 intent 示例：

```bash
curl -X POST http://localhost:3001/api/intent \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "transfer 0.1 SOL to 11111111111111111111111111111111",
    "ownerAddress": "OWNER_PUBLIC_KEY"
  }'
```

## 安装与配置

安装依赖：

```bash
npm install
cd app && npm install
cd ../auditor && npm install
cd ..
```

复制环境变量模板：

```bash
cp .env.example .env
```

关键环境变量：

```env
SOLANA_RPC_URL=https://api.devnet.solana.com
OPENAI_API_KEY=
AGENT_KEYPAIR_PATH=./agent-keypair.json
PORT=3001
MAX_INTENT_LAMPORTS=1000000000
WHITELISTED_PROGRAMS=11111111111111111111111111111111

NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com
NEXT_PUBLIC_PROGRAM_ID=9KL446bEapS2hMCNJLeVs1ohFN8fy6LmsuhWgT4XcCEz
```

## 验证命令

本地 Rust 检查：

```bash
cargo check -p sentinai
```

TypeScript 检查：

```bash
./node_modules/.bin/tsc --noEmit --project tsconfig.json
cd app && npm run typecheck
cd ../auditor && npm run typecheck
```

Anchor 构建和测试：

```bash
npm run build
npm test
```

`anchor build` 和 `anchor test` 依赖 Solana SBF 构建工具。如果遇到 `no such command: build-sbf`，需要先安装或修复 Solana/Anchor 的 SBF 工具链。

## 当前状态

当前仓库是 MVP 状态，合约、前端、auditor 和集成测试已经连通。生产使用前还需要补充真实 oracle 集成、agent 密钥管理、安全审计、部署流程，以及在完整 Solana SBF 工具链环境下跑通 `anchor build` 和 `anchor test`。

# SentinAI Guard

SentinAI Guard is a Solana AI-agent safety guardrail prototype. It combines an Anchor on-chain program, a Next.js dashboard, and a Node.js intent auditor so an AI agent can submit structured intents only after owner-defined policy checks pass.

## What It Does

- Creates a per-owner `SentinelConfig` PDA that stores the human owner, authorized AI agent, daily spend limit, max slippage, whitelist, pause state, and audit counters.
- Validates every agent intent through identity, pause, whitelist, slippage, and daily spend checks.
- Emits `IntentEvent` records for approved and blocked intents.
- Provides a dashboard for reading guard state, initializing a guard, updating policy, toggling emergency pause, and reviewing recent intent events.
- Provides an auditor service that parses natural-language prompts into structured intents, applies off-chain policy, and submits accepted intents on chain.

## Repository Layout

```text
sentinai/
├── programs/sentinai/        # Anchor/Rust on-chain program
├── tests/                    # Anchor integration tests
├── app/                      # Next.js guard dashboard
├── auditor/                  # Node.js intent auditor API
├── scripts/                  # Setup helper scripts
├── Anchor.toml               # Anchor workspace config
├── Cargo.toml                # Rust workspace config
├── package.json              # Root monorepo scripts
└── .env.example              # Runtime configuration template
```

## Architecture

### On-Chain Program

The Anchor program lives in `programs/sentinai`. It exposes five instructions:

- `initialize`: creates the `SentinelConfig` account for an owner.
- `execute_intent`: validates and records an AI-agent intent.
- `update_config`: updates agent, daily limit, slippage, and whitelist settings.
- `set_pause`: enables or disables emergency pause.
- `reset_daily_spend`: resets the spend window after the 24-hour period has elapsed.

Core state is stored in `SentinelConfig`:

- `owner`: human controller wallet.
- `agent`: authorized AI-agent signer.
- `daily_spend_limit`: maximum lamports allowed per 24-hour window.
- `daily_spent_so_far`: current window usage.
- `max_slippage_bps`: max allowed slippage in basis points.
- `whitelisted_programs`: allowed target program IDs.
- `is_paused`: emergency stop flag.
- `total_intents_executed` and `total_intents_blocked`: audit counters.

### Dashboard

The dashboard lives in `app`. It can connect to an injected Solana wallet, read the owner PDA, initialize a guard, update policy, pause/resume the agent, and list recent intent events.

If no signing wallet is connected, the dashboard can still operate in read-only mode by setting an owner public key.

### Auditor

The auditor service lives in `auditor`. It exposes:

- `GET /health`: service health check.
- `POST /api/intent`: parse, validate, and submit an intent.

The parser uses OpenAI when `OPENAI_API_KEY` is set. If it is not set, it falls back to deterministic parsing for local development.

## Requirements

- Node.js 20+
- npm
- Rust toolchain
- Solana CLI
- Anchor CLI `0.30.1`
- Solana SBF build tooling for `anchor build` and `anchor test`

The project pins Rust through `rust-toolchain.toml` and configures Anchor in `Anchor.toml`.

## Environment

Create a local env file from the template:

```bash
cp .env.example .env
```

Available variables:

```env
SOLANA_RPC_URL=https://api.devnet.solana.com
OPENAI_API_KEY=
AGENT_KEYPAIR_PATH=./agent-keypair.json
PORT=3001
MAX_INTENT_LAMPORTS=1000000000
WHITELISTED_PROGRAMS=11111111111111111111111111111111

NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com
NEXT_PUBLIC_PROGRAM_ID=9KL446bEapS2hMCNJLeVs1ohFN8fy6LmsuhWgT4XcCEz
```

## Install

Install dependencies at the root and in both app packages:

```bash
npm install
cd app && npm install
cd ../auditor && npm install
cd ..
```

## Development

Run the dashboard:

```bash
npm run dev:app
```

Run the auditor service:

```bash
npm run dev:auditor
```

Run local Rust validation:

```bash
cargo check -p sentinai
```

Run TypeScript validation:

```bash
./node_modules/.bin/tsc --noEmit --project tsconfig.json
cd app && npm run typecheck
cd ../auditor && npm run typecheck
```

## Build And Test

Build the Anchor program:

```bash
npm run build
```

Run Anchor integration tests:

```bash
npm test
```

These commands require the Solana SBF build toolchain. If `anchor build` fails with `no such command: build-sbf`, install or repair the Solana/Anchor SBF tooling before running full Anchor builds.

## Program ID And IDL

Current localnet program ID:

```text
9KL446bEapS2hMCNJLeVs1ohFN8fy6LmsuhWgT4XcCEz
```

After changing the deployed program key, sync the ID in:

- `Anchor.toml`
- `programs/sentinai/src/lib.rs`
- `.env`
- `app/src/idl/sentinai.json`

After a successful Anchor build, refresh the dashboard IDL:

```bash
cp target/idl/sentinai.json app/src/idl/sentinai.json
```

## Auditor API

Health check:

```bash
curl http://localhost:3001/health
```

Submit an intent:

```bash
curl -X POST http://localhost:3001/api/intent \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "transfer 0.1 SOL to 11111111111111111111111111111111",
    "ownerAddress": "OWNER_PUBLIC_KEY"
  }'
```

The auditor validates `MAX_INTENT_LAMPORTS` and `WHITELISTED_PROGRAMS` before submitting to the on-chain guard.

## Safety Model

SentinAI uses layered checks:

- The transaction must be signed by the configured AI agent.
- The guard must not be paused.
- The target program must be whitelisted.
- Execution price must stay within configured slippage.
- The intent amount must stay within the daily spend window.

Blocked intents increment `total_intents_blocked` and emit an event with a block reason. Approved intents increment `total_intents_executed` and update daily spend usage.

## Current Status

This repository is an MVP implementation. The program, dashboard, auditor, and integration tests are wired together, but production deployment still needs real oracle integration, wallet/key management hardening, and full `anchor build` / `anchor test` validation in an environment with the Solana SBF build toolchain installed.
