use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod state;

// 关键修复：将账户结构体直接导出到 crate 根部
pub use instructions::initialize::*;
pub use instructions::execute_intent::*;
pub use instructions::pause::*;
pub use instructions::update_config::*;
pub use instructions::reset_daily_spend::*;

declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

#[program]
pub mod sentinai {
    use super::*;

    pub fn initialize(
        ctx: Context<Initialize>, // 这里直接使用短名称
        agent: Pubkey,
        daily_spend_limit: u64,
        max_slippage_bps: u16,
        whitelisted_programs: Vec<Pubkey>,
    ) -> Result<()> {
        instructions::initialize::handler(ctx, agent, daily_spend_limit, max_slippage_bps, whitelisted_programs)
    }

    pub fn execute_intent(
        ctx: Context<ExecuteIntent>,
        amount: u64,
        target_program: Pubkey,
        pyth_price: i64,
        execution_price: i64,
    ) -> Result<()> {
        instructions::execute_intent::handler(ctx, amount, target_program, pyth_price, execution_price)
    }

    pub fn set_pause(ctx: Context<SetPause>, paused: bool) -> Result<()> {
        instructions::pause::handler(ctx, paused)
    }

    pub fn update_config(
        ctx: Context<UpdateConfig>,
        agent: Option<Pubkey>,
        daily_spend_limit: Option<u64>,
        max_slippage_bps: Option<u16>,
        whitelisted_programs: Option<Vec<Pubkey>>,
    ) -> Result<()> {
        instructions::update_config::handler(ctx, agent, daily_spend_limit, max_slippage_bps, whitelisted_programs)
    }

    pub fn reset_daily_spend(ctx: Context<ResetDailySpend>) -> Result<()> {
        instructions::reset_daily_spend::handler(ctx)
    }
}