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