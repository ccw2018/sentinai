use crate::errors::SentinaiError;
use crate::state::{IntentEvent, SentinelConfig};
use anchor_lang::prelude::*;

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
    pyth_price: u64,
    exec_price: u64,
) -> Result<()> {
    let config = &mut ctx.accounts.sentinel_config;
    let current_time = Clock::get()?.unix_timestamp;

    config.maybe_reset_window(current_time);

    if ctx.accounts.agent.key() != config.agent {
        return block_intent(
            config,
            amount,
            target_program,
            0,
            "UnauthorizedAgent",
            SentinaiError::UnauthorizedAgent,
            current_time,
        );
    }

    if config.is_paused {
        return block_intent(
            config,
            amount,
            target_program,
            0,
            "AgentPaused",
            SentinaiError::AgentPaused,
            current_time,
        );
    }

    if !config.whitelisted_programs.contains(&target_program) {
        return block_intent(
            config,
            amount,
            target_program,
            0,
            "ProgramNotWhitelisted",
            SentinaiError::ProgramNotWhitelisted,
            current_time,
        );
    }

    let slippage_bps_actual = match compute_slippage_bps(pyth_price, exec_price) {
        Ok(value) => value,
        Err(err) => {
            let reason = match err {
                SentinaiError::InvalidOraclePrice => "InvalidOraclePrice",
                SentinaiError::ArithmeticOverflow => "ArithmeticOverflow",
                _ => "SlippageCheckFailed",
            };
            return block_intent(
                config,
                amount,
                target_program,
                0,
                reason,
                err,
                current_time,
            );
        }
    };

    if slippage_bps_actual > config.max_slippage_bps as u64 {
        return block_intent(
            config,
            amount,
            target_program,
            slippage_bps_actual,
            "SlippageExceeded",
            SentinaiError::SlippageExceeded,
            current_time,
        );
    }

    let new_total = match config.daily_spent_so_far.checked_add(amount) {
        Some(total) => total,
        None => {
            return block_intent(
                config,
                amount,
                target_program,
                slippage_bps_actual,
                "ArithmeticOverflow",
                SentinaiError::ArithmeticOverflow,
                current_time,
            );
        }
    };

    if new_total > config.daily_spend_limit {
        return block_intent(
            config,
            amount,
            target_program,
            slippage_bps_actual,
            "DailyLimitExceeded",
            SentinaiError::DailyLimitExceeded,
            current_time,
        );
    }

    config.daily_spent_so_far = new_total;

    config.total_intents_executed = config
        .total_intents_executed
        .saturating_add(1);

    emit!(IntentEvent {
        owner: config.owner,
        agent: config.agent,
        amount,
        target_program,
        slippage_bps_actual,
        blocked: false,
        block_reason: None,
        timestamp: current_time,
    });

    msg!(
        "SentinAI: Intent APPROVED. Amount: {} lamports | Slippage: {} bps | Daily remaining: {} lamports",
        amount,
        slippage_bps_actual,
        config.daily_spend_limit.saturating_sub(config.daily_spent_so_far)
    );

    Ok(())
}

fn block_intent(
    config: &mut SentinelConfig,
    amount: u64,
    target_program: Pubkey,
    slippage_bps_actual: u64,
    reason: &str,
    error: SentinaiError,
    timestamp: i64,
) -> Result<()> {
    config.total_intents_blocked = config.total_intents_blocked.saturating_add(1);

    emit!(IntentEvent {
        owner: config.owner,
        agent: config.agent,
        amount,
        target_program,
        slippage_bps_actual,
        blocked: true,
        block_reason: Some(reason.to_string()),
        timestamp,
    });

    Err(error.into())
}

fn compute_slippage_bps(
    pyth_price: u64,
    exec_price: u64,
) -> std::result::Result<u64, SentinaiError> {
    if pyth_price == 0 {
        return Err(SentinaiError::InvalidOraclePrice);
    }

    let diff = pyth_price.abs_diff(exec_price);

    diff.checked_mul(10_000)
        .and_then(|value| value.checked_div(pyth_price))
        .ok_or(SentinaiError::ArithmeticOverflow)
}
