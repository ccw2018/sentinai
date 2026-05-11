use crate::state::SentinelConfig;
use anchor_lang::prelude::*;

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
    msg!(
        "SentinAI: Daily spend window reset for owner {}.",
        config.owner
    );
    Ok(())
}
