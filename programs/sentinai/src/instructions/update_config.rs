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