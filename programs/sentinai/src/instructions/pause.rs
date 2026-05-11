use crate::errors::SentinaiError;
use crate::state::SentinelConfig;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct SetPause<'info> {
    #[account(
        mut,
        seeds = [b"sentinel_config", owner.key().as_ref()],
        bump = sentinel_config.bump,
        has_one = owner @ SentinaiError::Unauthorized,
    )]
    pub sentinel_config: Account<'info, SentinelConfig>,
    pub owner: Signer<'info>,
}

pub fn handler(ctx: Context<SetPause>, paused: bool) -> Result<()> {
    let config = &mut ctx.accounts.sentinel_config;
    config.is_paused = paused;
    if paused {
        msg!(
            "SentinAI: 🔴 EMERGENCY PAUSE activated by owner {}. All AI operations FROZEN.",
            config.owner
        );
    } else {
        msg!(
            "SentinAI: 🟢 PAUSE lifted by owner {}. AI operations RESUMED.",
            config.owner
        );
    }
    Ok(())
}
