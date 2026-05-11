use anchor_lang::prelude::*;

/// PDA seeds: ["sentinel_config", owner.key()]
#[account]
#[derive(InitSpace)] // 自动计算空间，解决 INIT_SPACE 报错
pub struct SentinelConfig {
    pub owner: Pubkey,           // 控制者（人类钱包）
    pub agent: Pubkey,           // AI 代理公钥
    pub daily_spend_limit: u64,  // 24h 最大支出（lamports）
    pub daily_spent_so_far: u64, // 今日已支出
    pub window_start: i64,       // 当前窗口开始时间戳
    pub max_slippage_bps: u16,   // 最大允许滑点（基点）

    #[max_len(16)] // 必须指定 Vec 最大长度，InitSpace 才能计算空间
    pub whitelisted_programs: Vec<Pubkey>,

    pub is_paused: bool, // 全局熔断开关
    pub total_intents_executed: u64,
    pub total_intents_blocked: u64,
    pub bump: u8,
}

impl SentinelConfig {
    pub const MAX_WHITELIST_LEN: usize = 16;

    /// 注意：现在 initialize.rs 中可以直接使用 SentinelConfig::INIT_SPACE
    /// 这里的逻辑保持不变，但确保引用了正确的错误枚举 SentinaiError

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
    pub fn check_slippage(&self, pyth_price: u64, execution_price: u64) -> Result<u64> {
        require!(
            pyth_price > 0,
            crate::errors::SentinaiError::InvalidOraclePrice
        );

        let diff = pyth_price.abs_diff(execution_price);

        let slippage_bps = diff
            .checked_mul(10_000)
            .and_then(|v| v.checked_div(pyth_price))
            .ok_or(crate::errors::SentinaiError::ArithmeticOverflow)?;

        require!(
            slippage_bps <= self.max_slippage_bps as u64,
            crate::errors::SentinaiError::SlippageExceeded
        );
        Ok(slippage_bps)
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
    // 注意：String 在 Event 中会占用较多空间，但在事件中是允许的
    pub block_reason: Option<String>,
    pub timestamp: i64,
}
