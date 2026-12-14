use anchor_lang::prelude::*;
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::{self, CloseAccount, Mint, Token, TokenAccount, TransferChecked};

declare_id!("EqdNkDenDoG3RKofP5o5rDA1yVY6LrRt5Fn7R8JqcQ4N");
#[cfg(not(feature = "devnet"))] const USDC: Pubkey = pubkey!("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");

#[program]
pub mod arunika {
    use super::*;
    pub fn create_pool(
        ctx: Context<CreatePool>,
        id: u64,
        goal: u64,
        deadline: i64,
        recipient: Pubkey,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(
            goal > 0 && deadline > now && deadline <= now + 180 * 86400 && recipient.is_on_curve(),
            Fault::Invalid
        );
        ctx.accounts.pool.set_inner(Pool {
            creator: ctx.accounts.creator.key(),
            recipient,
            id,
            goal,
            raised: 0,
            deadline,
            bump: ctx.bumps.pool,
            state: State::Open,
        });
        Ok(())
    }
    pub fn contribute(ctx: Context<Contribute>, amount: u64) -> Result<()> {
        let p = &mut ctx.accounts.pool;
        require!(
            p.state == State::Open && Clock::get()?.unix_timestamp < p.deadline && amount > 0,
            Fault::Closed
        );
        let c = &mut ctx.accounts.contribution;
        c.amount = c.amount.checked_add(amount).ok_or(Fault::Invalid)?;
        p.raised = p.raised.checked_add(amount).ok_or(Fault::Invalid)?;
        token::transfer_checked(
            CpiContext::new(
                token::ID,
                TransferChecked {
                    authority: ctx.accounts.contributor.to_account_info(),
                    from: ctx.accounts.source.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                },
            ),
            amount,
            6,
        )
    }
    pub fn cancel(ctx: Context<Manage>) -> Result<()> {
        let p = &mut ctx.accounts.pool;
        require!(p.state == State::Open, Fault::Closed);
        p.state = State::Cancelled;
        Ok(())
    }
    pub fn release(ctx: Context<Release>) -> Result<()> {
        let p = &mut ctx.accounts.pool;
        // The creator can release once the goal is met. After the deadline anyone can, so a
        // funded pool never waits on the creator's keys. The payout only goes to the recipient.
        require!(
            p.state == State::Open
                && p.raised >= p.goal
                && (ctx.accounts.caller.key() == p.creator
                    || Clock::get()?.unix_timestamp >= p.deadline),
            Fault::NotReady
        );
        p.state = State::Released;
        payout(
            p,
            &ctx.accounts.vault,
            &ctx.accounts.destination,
            &ctx.accounts.mint,
            ctx.accounts.vault.amount,
        )
    }
    pub fn refund(ctx: Context<Refund>) -> Result<()> {
        let p = &ctx.accounts.pool;
        require!(
            p.state == State::Cancelled
                || (p.state == State::Open
                    && Clock::get()?.unix_timestamp >= p.deadline
                    && p.raised < p.goal),
            Fault::NotReady
        );
        let c = &mut ctx.accounts.contribution;
        require!(!c.refunded && c.amount > 0, Fault::Closed);
        c.refunded = true;
        payout(
            p,
            &ctx.accounts.vault,
            &ctx.accounts.destination,
            &ctx.accounts.mint,
            c.amount,
        )
    }
    pub fn close_pool(ctx: Context<ClosePool>) -> Result<()> {
        let p = &ctx.accounts.pool;
        require!(
            ctx.accounts.vault.amount == 0
                && (p.state != State::Open || Clock::get()?.unix_timestamp >= p.deadline),
            Fault::NotReady
        );
        let id = p.id.to_le_bytes();
        let seeds: &[&[u8]] = &[b"pool", p.creator.as_ref(), &id, &[p.bump]];
        token::close_account(CpiContext::new_with_signer(
            token::ID,
            CloseAccount {
                account: ctx.accounts.vault.to_account_info(),
                destination: ctx.accounts.creator.to_account_info(),
                authority: p.to_account_info(),
            },
            &[seeds],
        ))
    }
}

fn payout<'info>(
    pool: &Account<'info, Pool>,
    vault: &Account<'info, TokenAccount>,
    destination: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    amount: u64,
) -> Result<()> {
    let id = pool.id.to_le_bytes();
    let seeds: &[&[u8]] = &[b"pool", pool.creator.as_ref(), &id, &[pool.bump]];
    token::transfer_checked(
        CpiContext::new_with_signer(
            token::ID,
            TransferChecked {
                authority: pool.to_account_info(),
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: destination.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        6,
    )
}
#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub creator: Pubkey,
    pub recipient: Pubkey,
    pub id: u64,
    pub goal: u64,
    pub raised: u64,
    pub deadline: i64,
    pub bump: u8,
    pub state: State,
}
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum State {
    Open,
    Released,
    Cancelled,
}
#[account]
#[derive(InitSpace)]
pub struct Contribution {
    pub amount: u64,
    pub refunded: bool,
}

#[derive(Accounts)]
#[instruction(id:u64)]
pub struct CreatePool<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(address=USDC)]
    pub mint: Account<'info, Mint>,
    #[account(init,payer=creator,space=8+Pool::INIT_SPACE,seeds=[b"pool",creator.key().as_ref(),id.to_le_bytes().as_ref()],bump)]
    pub pool: Account<'info, Pool>,
    #[account(init,payer=creator,token::mint=mint,token::authority=pool,seeds=[b"vault",pool.key().as_ref()],bump)]
    pub vault: Account<'info, TokenAccount>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Contribute<'info> {
    #[account(mut)]
    pub contributor: Signer<'info>,
    #[account(mut)]
    pub pool: Account<'info, Pool>,
    #[account(address=USDC)]
    pub mint: Account<'info, Mint>,
    #[account(mut,seeds=[b"vault",pool.key().as_ref()],bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut,token::mint=mint,token::authority=contributor)]
    pub source: Account<'info, TokenAccount>,
    #[account(init_if_needed,payer=contributor,space=8+Contribution::INIT_SPACE,seeds=[b"contribution",pool.key().as_ref(),contributor.key().as_ref()],bump)]
    pub contribution: Account<'info, Contribution>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}
#[derive(Accounts)]
pub struct Manage<'info> {
    pub creator: Signer<'info>,
    #[account(mut,has_one=creator)]
    pub pool: Account<'info, Pool>,
}
#[derive(Accounts)]
pub struct Release<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub pool: Account<'info, Pool>,
    #[account(address=USDC)]
    pub mint: Account<'info, Mint>,
    #[account(mut,seeds=[b"vault",pool.key().as_ref()],bump)]
    pub vault: Account<'info, TokenAccount>,
    // Anyone may call release, so pay only the recipient's associated USDC account.
    #[account(mut,address=get_associated_token_address(&pool.recipient,&mint.key()))]
    pub destination: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}
#[derive(Accounts)]
pub struct Refund<'info> {
    pub contributor: Signer<'info>,
    pub pool: Account<'info, Pool>,
    #[account(address=USDC)]
    pub mint: Account<'info, Mint>,
    #[account(mut,seeds=[b"vault",pool.key().as_ref()],bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut,token::mint=mint,token::authority=contributor)]
    pub destination: Account<'info, TokenAccount>,
    #[account(mut,seeds=[b"contribution",pool.key().as_ref(),contributor.key().as_ref()],bump)]
    pub contribution: Account<'info, Contribution>,
    pub token_program: Program<'info, Token>,
}
#[derive(Accounts)]
pub struct ClosePool<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    // Retain the PDA to prevent old contributions from being reused for a new goal.
    #[account(has_one=creator)]
    pub pool: Account<'info, Pool>,
    #[account(mut,seeds=[b"vault",pool.key().as_ref()],bump)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}
#[error_code]
pub enum Fault {
    #[msg("Invalid amount, recipient or deadline")]
    Invalid,
    #[msg("Action no longer available")]
    Closed,
    #[msg("Release or refund conditions are not met")]
    NotReady,
}
// Devnet test USDC (6 decimals, deployer is mint authority). Kept last so the mainnet build keeps its line numbers.
#[cfg(feature = "devnet")]
const USDC: Pubkey = pubkey!("94MWb4o9mw3G3EQAas6kCjyhJuhwYjK9H4cecWKgdsej");
