use crate::errors::SentinaiError;
use crate::state::SentinelConfig;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = owner,
        space = 8 + SentinelConfig::INIT_SPACE,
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
    require!(max_slippage_bps <= 10_000, SentinaiError::InvalidSlippageBps);

    let config = &mut ctx.accounts.sentinel_config;
    let clock = Clock::get()?;

    config.owner = ctx.accounts.owner.key();
    config.agent = agent;
    config.daily_spend_limit = daily_spend_limit;
    config.daily_spent_so_far = 0;
    config.window_start = clock.unix_timestamp;
    config.is_paused = false;
    config.max_slippage_bps = max_slippage_bps;
    config.whitelisted_programs = whitelisted_programs;
    config.total_intents_executed = 0;
    config.total_intents_blocked = 0;
    config.bump = ctx.bumps.sentinel_config;

    msg!(
        "SentinAI: Initialized sentinel config for owner {}. Agent: {}. Daily limit: {} lamports.",
        config.owner,
        config.agent,
        config.daily_spend_limit
    );

    Ok(())
}
