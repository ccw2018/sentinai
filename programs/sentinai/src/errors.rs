use anchor_lang::prelude::*;

#[error_code]
pub enum SentinaiError {
    #[msg("SentinAI: Agent is not authorized for this vault.")]
    UnauthorizedAgent,
    #[msg("SentinAI: All AI operations are currently paused by the owner.")]
    AgentPaused,
    #[msg("SentinAI: This transaction would exceed the 24-hour spend limit.")]
    DailyLimitExceeded,
    #[msg("SentinAI: Slippage tolerance exceeded — possible MEV or low-liquidity pool.")]
    SlippageExceeded,
    #[msg("SentinAI: Target program is not in the whitelist.")]
    ProgramNotWhitelisted,
    #[msg("SentinAI: Oracle price is invalid or stale.")]
    InvalidOraclePrice,
    #[msg("SentinAI: Arithmetic overflow during calculation.")]
    ArithmeticOverflow,
    #[msg("SentinAI: Whitelist is full (max 16 programs).")]
    WhitelistFull,
    #[msg("SentinAI: Slippage must be between 0 and 10000 basis points.")]
    InvalidSlippageBps,
    #[msg("SentinAI: Only the owner can perform this action.")]
    Unauthorized,
    #[msg("SentinAI: Insufficient funds in vault (must keep rent-exempt balance).")]
    InsufficientFunds,
    #[msg("SentinAI: Math overflow occurred during calculation.")]
    Overflow,
}
