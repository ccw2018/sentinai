use crate::errors::SentinaiError;
use crate::state::SentinelConfig;
use anchor_lang::prelude::*;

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

    if let Some(a) = agent {
        config.agent = a;
        msg!("SentinAI: Agent updated to {}.", a);
    }
    if let Some(l) = daily_spend_limit {
        config.daily_spend_limit = l;
        msg!("SentinAI: Daily spend limit updated to {} lamports.", l);
    }
    if let Some(s) = max_slippage_bps {
        require!(s <= 10_000, SentinaiError::InvalidSlippageBps);
        config.max_slippage_bps = s;
        msg!("SentinAI: Max slippage updated to {} bps.", s);
    }
    if let Some(w) = whitelisted_programs {
        require!(
            w.len() <= SentinelConfig::MAX_WHITELIST_LEN,
            SentinaiError::WhitelistFull
        );
        config.whitelisted_programs = w;
        msg!(
            "SentinAI: Whitelist updated with {} programs.",
            config.whitelisted_programs.len()
        );
    }

    Ok(())
}
