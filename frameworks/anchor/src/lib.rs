//! The same vault on Anchor, with one-byte discriminators, which cost less than its usual eight.
use anchor_lang::{prelude::*, system_program};

declare_id!("33333333333333333333333333333333333333333333");

#[program]
pub mod vault_anchor {
    use super::*;

    #[instruction(discriminator = [0])]
    pub fn open(ctx: Context<Open>) -> Result<()> {
        ctx.accounts.vault.owner = ctx.accounts.owner.key();
        Ok(())
    }

    #[instruction(discriminator = [1])]
    pub fn deposit(ctx: Context<Use>, amount: u64) -> Result<()> {
        let vault = &mut ctx.accounts.vault;
        vault.balance = vault.balance.checked_add(amount).ok_or(Refused::TooMuch)?;
        let accounts = system_program::Transfer { from: ctx.accounts.owner.to_account_info(), to: vault.to_account_info() };
        system_program::transfer(CpiContext::new(system_program::ID, accounts), amount)
    }

    #[instruction(discriminator = [2])]
    pub fn withdraw(ctx: Context<Use>, amount: u64) -> Result<()> {
        let vault = &mut ctx.accounts.vault;
        vault.balance = vault.balance.checked_sub(amount).ok_or(Refused::TooMuch)?;
        vault.sub_lamports(amount)?;
        ctx.accounts.owner.add_lamports(amount)?;
        Ok(())
    }
}

#[account(discriminator = [1])]
pub struct Vault {
    pub owner: Pubkey,
    pub balance: u64,
}

#[derive(Accounts)]
pub struct Open<'info> {
    pub owner: Signer<'info>,
    #[account(zero, signer)]
    pub vault: Account<'info, Vault>,
}

#[derive(Accounts)]
pub struct Use<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner)]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[error_code]
pub enum Refused {
    TooMuch,
}
