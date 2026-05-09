use anchor_lang::prelude::*;
use crate::errors::SentinaiError;
use crate::state::{IntentEvent, SentinelConfig};

#[derive(Accounts)]
pub struct ExecuteIntent<'info> {
    #[account(
        mut,
        seeds = [b"sentinel_config", sentinel_config.owner.as_ref()],
        bump = sentinel_config.bump,
    )]
    pub sentinel_config: Account<'info, SentinelConfig>,
    pub agent: Signer<'info>,
}

pub fn handler(
    ctx: Context<ExecuteIntent>,
    amount: u64,
    target_program: Pubkey,
    pyth_price: i64,
    execution_price: i64,
) -> Result<()> {
    let config = &mut ctx.accounts.sentinel_config;
    let clock = Clock::get()?;

    // ── Guard 1: 身份校验 ────────────────────────────────
    require!(
        ctx.accounts.agent.key() == config.agent,
        SentinaiError::UnauthorizedAgent
    );

    // ── Guard 2: 全局熔断 ────────────────────────────────
    if config.is_paused {
        config.total_intents_blocked = config.total_intents_blocked.saturating_add(1);
        emit!(IntentEvent {
            owner: config.owner, agent: config.agent, amount,
            target_program, slippage_bps_actual: 0, blocked: true,
            block_reason: Some("AgentPaused".to_string()),
            timestamp: clock.unix_timestamp,
        });
        return Err(SentinaiError::AgentPaused.into());
    }

    // ── Guard 3: 白名单校验 ──────────────────────────────
    require!(
        config.whitelisted_programs.contains(&target_program),
        SentinaiError::ProgramNotWhitelisted
    );

    // ── Guard 4: 滑点校验（Pyth Oracle）─────────────────
    config.check_slippage(pyth_price, execution_price)?;

    let slippage_bps_actual = if pyth_price > 0 {
        let diff = (pyth_price - execution_price).unsigned_abs();
        diff.checked_mul(10_000)
            .and_then(|v| v.checked_div(pyth_price as u64))
            .unwrap_or(0)
    } else { 0 };

    // ── Guard 5: 日限额校验（自动重置窗口）──────────────
    config.maybe_reset_window(clock.unix_timestamp);
    config.consume_budget(amount)?;

    // ── 全部通过：批准意图 ────────────────────────────────
    config.total_intents_executed = config.total_intents_executed.saturating_add(1);
    emit!(IntentEvent {
        owner: config.owner, agent: config.agent, amount,
        target_program, slippage_bps_actual, blocked: false,
        block_reason: None, timestamp: clock.unix_timestamp,
    });
    msg!(
        "SentinAI: Intent APPROVED. Amount: {} lamports | Slippage: {} bps | Daily remaining: {} lamports",
        amount, slippage_bps_actual,
        config.daily_spend_limit.saturating_sub(config.daily_spent_so_far)
    );
    Ok(())
}