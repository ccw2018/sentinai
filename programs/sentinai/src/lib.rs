pub mod errors;
pub mod instructions;
pub mod state;

pub use instructions::*;

use anchor_lang::prelude::*;
use crate::errors::SentinaiError;

declare_id!("9KL446bEapS2hMCNJLeVs1ohFN8fy6LmsuhWgT4XcCEz");

#[program]
pub mod sentinai {
    use super::*;
    use crate::instructions::execute_intent::ExecuteIntent;
    use crate::instructions::initialize::Initialize;
    use crate::instructions::pause::SetPause;
    use crate::instructions::reset_daily_spend::ResetDailySpend;
    use crate::instructions::update_config::UpdateConfig;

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

    pub fn execute_intent(
        ctx: Context<ExecuteIntent>,
        amount: u64,
        target_program: Pubkey,
        pyth_price: i64,
        execution_price: i64,
    ) -> Result<()> {
        let p_price: u64 = pyth_price
            .try_into()
            .map_err(|_| error!(SentinaiError::InvalidOraclePrice))?;
        let e_price: u64 = execution_price
            .try_into()
            .map_err(|_| error!(SentinaiError::ArithmeticOverflow))?;
        instructions::execute_intent::handler(ctx, amount, target_program, p_price, e_price)
    }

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

    pub fn set_pause(ctx: Context<SetPause>, paused: bool) -> Result<()> {
        instructions::pause::handler(ctx, paused)
    }

    pub fn reset_daily_spend(ctx: Context<ResetDailySpend>) -> Result<()> {
        instructions::reset_daily_spend::handler(ctx)
    }
}
