//! The same vault on Quasar.
#![no_std]
#![allow(dead_code)]
use quasar_lang::prelude::*;

declare_id!("33333333333333333333333333333333333333333333");

#[account(discriminator = 1)]
pub struct Vault {
    pub owner: Address,
    pub balance: u64,
}

#[derive(Accounts)]
pub struct Open {
    pub owner: Signer,
    #[account(mut)]
    pub vault: UncheckedAccount,
}

#[derive(Accounts)]
pub struct Use {
    #[account(mut)]
    pub owner: Signer,
    #[account(mut, has_one(owner))]
    pub vault: Account<Vault>,
    pub system_program: Program<SystemProgram>,
}

#[program]
mod vault_quasar {
    use super::*;

    #[instruction(discriminator = 0)]
    pub fn open(ctx: Ctx<Open>) -> Result<(), ProgramError> {
        let owner = *ctx.accounts.owner.address();
        let vault = ctx.accounts.vault.to_account_view();
        if !vault.is_signer() { return Err(ProgramError::MissingRequiredSignature); }
        if !vault.owned_by(&ID) { return Err(ProgramError::IllegalOwner); }
        if vault.data_len() != 41 { return Err(ProgramError::InvalidAccountData); }
        // Its data is 41 bytes, and nothing else borrows it.
        let data = unsafe { &mut *(vault.data_ptr() as *mut [u8; 41]) };
        if *data != [0; 41] { return Err(ProgramError::AccountAlreadyInitialized); }
        data[0] = 1;
        data[1..33].copy_from_slice(owner.as_ref());
        Ok(())
    }

    #[instruction(discriminator = 1)]
    pub fn deposit(ctx: Ctx<Use>, amount: u64) -> Result<(), ProgramError> {
        let a = &mut ctx.accounts;
        a.vault.balance = a.vault.balance.checked_add(amount).ok_or(ProgramError::ArithmeticOverflow)?.into();
        a.system_program.transfer(&a.owner, &a.vault, amount).invoke()
    }

    #[instruction(discriminator = 2)]
    pub fn withdraw(ctx: Ctx<Use>, amount: u64) -> Result<(), ProgramError> {
        let a = &mut ctx.accounts;
        a.vault.balance = a.vault.balance.checked_sub(amount).ok_or(ProgramError::InsufficientFunds)?.into();
        let (vault, owner) = (a.vault.to_account_view(), a.owner.to_account_view());
        let left = vault.lamports().checked_sub(amount).ok_or(ProgramError::InsufficientFunds)?;
        let gained = owner.lamports().checked_add(amount).ok_or(ProgramError::ArithmeticOverflow)?;
        set_lamports(vault, left);
        set_lamports(owner, gained);
        Ok(())
    }
}
