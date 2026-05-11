# SentinAI Guard 测试链演示操作文档

本文档用于录制 SentinAI Guard 的演示视频。演示目标是在 Solana Devnet 测试链上展示：连接钱包、初始化 Guard、更新安全策略、紧急暂停/恢复，以及通过 Auditor 提交 intent 后在界面查看审计结果。

## 1. 演示前准备

### 1.1 使用测试链

建议统一使用 Solana Devnet：

```bash
solana config set -u devnet
solana config get
```

确认输出中的 `RPC URL` 指向 Devnet。

准备测试 SOL：

```bash
solana airdrop 2
solana balance
```

浏览器钱包也需要切换到 Devnet。以 Phantom 为例：

- 打开 Phantom 设置。
- 找到 Developer Settings。
- 将 Network 切换为 Devnet。
- 确认当前钱包有 Devnet SOL。

### 1.2 部署合约到 Devnet

演示前必须确保链上程序已经部署到 Devnet，并且前端使用的 Program ID 与部署 ID 一致。

构建并部署：

```bash
npm run build
anchor deploy --provider.cluster devnet
```

如果 `npm run build` 报错 `no such command: build-sbf`，说明当前机器缺少 Solana SBF 构建工具，需要先修复 Solana/Anchor 工具链后再部署。

部署完成后，确认 Program ID，并同步到以下位置：

- `programs/sentinai/src/lib.rs`
- `Anchor.toml`
- `.env`
- `app/src/idl/sentinai.json`

同步 IDL 到前端：

```bash
cp target/idl/sentinai.json app/src/idl/sentinai.json
```

### 1.3 配置环境变量

复制环境变量模板：

```bash
cp .env.example .env
```

Devnet 演示建议配置：

```env
SOLANA_RPC_URL=https://api.devnet.solana.com
OPENAI_API_KEY=
AGENT_KEYPAIR_PATH=./agent-keypair.json
PORT=3001
MAX_INTENT_LAMPORTS=1000000000
WHITELISTED_PROGRAMS=11111111111111111111111111111111

NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com
NEXT_PUBLIC_PROGRAM_ID=部署到 Devnet 的 Program ID
```

`WHITELISTED_PROGRAMS` 需要和前端初始化时填写的白名单保持一致。为了演示方便，可以先使用系统程序：

```text
11111111111111111111111111111111
```

### 1.4 启动服务

启动前端：

```bash
npm run dev:app
```

默认访问：

```text
http://localhost:3000
```

启动 Auditor：

```bash
npm run dev:auditor
```

默认接口：

```text
http://localhost:3001
```

检查 Auditor 是否正常：

```bash
curl http://localhost:3001/health
```

## 2. 录屏建议流程

录屏建议分 5 段，每段控制在 30 到 60 秒，视频整体节奏会更清楚。

### 2.1 开场：展示项目目标

画面：

- 打开 `http://localhost:3000`。
- 页面标题显示 `SentinAI Guard`。
- 顶部可看到 `Set Owner`、`Connect Wallet`、`Emergency Pause` 按钮。

讲解要点：

- SentinAI Guard 是给 Solana AI Agent 使用的链上安全控制台。
- 人类 owner 可以配置授权 agent、每日额度、最大滑点和目标程序白名单。
- AI Agent 的每次链上 intent 都必须经过链上 guard 校验。

### 2.2 连接 Devnet 钱包

操作步骤：

1. 确认浏览器钱包已切换到 Devnet。
2. 点击页面右上角 `Connect Wallet`。
3. 在钱包弹窗中确认连接。
4. 页面上方 `Owner` 显示当前钱包地址。
5. `Mode` 显示 `Wallet signer connected`。
6. 顶部按钮从 `Connect Wallet` 变为 `Wallet Ready`。

讲解要点：

- 当前 owner 钱包是 guard 的控制者。
- 只有 owner 可以初始化配置、更新配置和执行紧急暂停。

备用只读操作：

如果不想连接钱包，可以点击 `Set Owner`，输入 owner 公钥。此时页面进入只读模式，只能查看链上状态，不能提交交易。

### 2.3 初始化 Guard 配置

操作步骤：

1. 在 `Guard Configuration` 面板中填写 `Agent public key`。
2. 在 `Daily limit (SOL)` 填写演示额度，例如：

```text
1
```

3. 在 `Max slippage (bps)` 填写最大滑点，例如：

```text
500
```

4. 在 `Whitelisted programs` 填写白名单程序 ID，例如：

```text
11111111111111111111111111111111
```

5. 点击 `Initialize Guard`。
6. 在钱包中确认交易。
7. 等待页面状态变为 `Loaded active guard from chain.`。
8. 页面出现统计面板，展示每日额度、已用额度、执行次数和拦截次数。

讲解要点：

- `Agent public key` 是被授权提交 intent 的 AI Agent 钱包。
- `Daily limit` 限制 24 小时内最多可以消耗多少 SOL。
- `Max slippage` 用 bps 表示，`500` 代表 5%。
- `Whitelisted programs` 限制 agent 只能调用指定目标程序。

注意事项：

- `Agent public key` 必须是合法 Solana 公钥。
- 如果点击初始化后钱包拒绝或交易失败，检查钱包是否在 Devnet、是否有 Devnet SOL、Program ID 是否已部署到 Devnet。

### 2.4 更新策略配置

操作步骤：

1. 在 `Daily limit (SOL)` 中把 `1` 改成 `0.5` 或 `2`。
2. 在 `Max slippage (bps)` 中把 `500` 改成 `300`。
3. 保持白名单不变，或者新增一个合法程序 ID。
4. 点击 `Save Changes On-Chain`。
5. 在钱包中确认交易。
6. 等待页面刷新，确认状态显示 `Configuration updated on chain.` 或重新加载为 active guard。

讲解要点：

- owner 可以随时调整 agent 的风险边界。
- 降低 daily limit 可以限制 agent 的最大损失。
- 调整 slippage 可以控制低流动性或异常价格执行风险。

### 2.5 演示紧急暂停和恢复

操作步骤：

1. 点击右上角 `Emergency Pause`。
2. 在钱包中确认交易。
3. 等待页面状态更新。
4. 统计面板中系统状态变为 `Emergency Paused`。
5. 按钮变为 `Resume Agent`。
6. 再点击 `Resume Agent`。
7. 在钱包中确认交易。
8. 系统状态恢复为 `Agent Active`。

讲解要点：

- 紧急暂停是 owner 的熔断开关。
- pause 打开后，agent 的 intent 会被链上拒绝。
- 这适合演示“人类 owner 对 AI Agent 仍保留最终控制权”。

### 2.6 通过 Auditor 提交 Intent

当前界面主要负责 guard 配置和审计展示，提交 intent 通过 Auditor API 完成。

在另一个终端提交一个合规 intent：

```bash
curl -X POST http://localhost:3001/api/intent \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "transfer 0.1 SOL to 11111111111111111111111111111111",
    "ownerAddress": "你的 owner 钱包地址"
  }'
```

提交后回到页面：

1. 等待最多 8 秒自动刷新。
2. 查看 `Intent Audit Log` 是否出现新记录。
3. 查看统计面板中的 `Executed` 或 `Blocked` 是否变化。

讲解要点：

- Auditor 负责把自然语言 prompt 转成结构化 intent。
- 链下会先执行软校验，例如单笔额度和白名单。
- 链上仍会执行硬校验，确保 agent 不能绕过 guard。

演示拦截场景：

- 把 prompt 中金额改大，例如 `transfer 10 SOL ...`，触发额度限制。
- 把目标地址改成不在白名单内的程序 ID，触发白名单限制。
- 在页面先点击 `Emergency Pause`，再提交 intent，触发暂停限制。

## 3. 推荐演示脚本

可以按下面顺序录制：

1. 打开页面，说明 SentinAI Guard 的定位。
2. 连接 Devnet 钱包，展示 owner 地址和 signer 模式。
3. 填写 agent、daily limit、slippage、whitelist，点击 `Initialize Guard`。
4. 展示初始化后的统计面板。
5. 修改 daily limit 或 slippage，点击 `Save Changes On-Chain`。
6. 点击 `Emergency Pause`，展示系统进入 paused 状态。
7. 点击 `Resume Agent`，展示系统恢复 active。
8. 使用 Auditor API 提交一个 intent。
9. 回到界面查看 `Intent Audit Log` 和计数变化。
10. 总结：owner 通过链上策略限制 AI Agent 的权限和风险。

## 4. 视频中建议强调的风险控制点

- 身份控制：只有配置过的 agent 能提交 intent。
- 熔断控制：owner 可以一键暂停所有 AI 操作。
- 额度控制：每日 spend limit 限制资金风险。
- 滑点控制：防止异常价格或低流动性执行。
- 白名单控制：agent 只能调用 owner 允许的目标程序。
- 审计控制：执行和拦截都会形成事件记录。

## 5. 常见问题

### 页面显示 Read-only

原因：

- 没有连接浏览器钱包。
- 只通过 `Set Owner` 设置了 owner 公钥。

处理：

- 点击 `Connect Wallet`。
- 确认钱包插件已安装并切换到 Devnet。

### 点击 Initialize Guard 后失败

检查：

- 钱包是否在 Devnet。
- owner 钱包是否有 Devnet SOL。
- `NEXT_PUBLIC_PROGRAM_ID` 是否和 Devnet 部署的程序 ID 一致。
- `app/src/idl/sentinai.json` 是否是最新 IDL。

### Auditor 提交失败

检查：

- `npm run dev:auditor` 是否正在运行。
- `ownerAddress` 是否是页面中的 owner 地址。
- `WHITELISTED_PROGRAMS` 是否包含 prompt 中的目标程序。
- `MAX_INTENT_LAMPORTS` 是否大于 prompt 中的转账金额。
- agent 钱包是否和链上 `SentinelConfig.agent` 一致。

### 审计日志没有立刻出现

页面默认每 8 秒刷新一次。可以等待几秒，或者刷新浏览器页面。如果仍然没有出现，检查交易是否真的在 Devnet 成功确认。

## 6. 录制前检查清单

- Devnet 钱包有 SOL。
- 合约已部署到 Devnet。
- `.env` 中 `NEXT_PUBLIC_RPC_URL` 指向 Devnet。
- `.env` 中 `NEXT_PUBLIC_PROGRAM_ID` 是 Devnet 程序 ID。
- `app/src/idl/sentinai.json` 已同步最新 IDL。
- `npm run dev:app` 正常运行。
- `npm run dev:auditor` 正常运行。
- 浏览器钱包网络已切换到 Devnet。
- 演示用的 agent 公钥已准备好。
- 演示用的白名单程序 ID 已准备好。
