//! The same vault on plain `solana-program`.
#[path = "../../../rules.rt"]
#[allow(dead_code)]
mod rules;
use rules::*;
use solana_program::{account_info::{next_account_info, AccountInfo}, entrypoint, entrypoint::ProgramResult, program::invoke, program_error::ProgramError, pubkey::Pubkey};
use solana_system_interface::instruction::transfer;

entrypoint!(run);

fn e(code: u64) -> ProgramError { ProgramError::Custom(code as u32) }

fn run(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let accounts = &mut accounts.iter();
    let (user, vault) = (next_account_info(accounts)?, next_account_info(accounts)?);
    if !user.is_signer { return Err(e(NOT_SIGNED)); }
    if vault.owner != program { return Err(e(NOT_OURS)); }
    let (&tag, rest) = data.split_first().ok_or(e(BAD_DATA))?;
    let mut bytes = vault.try_borrow_mut_data()?;
    let s: &mut [u8; STATE] = (&mut bytes[..]).try_into().map_err(|_| e(BAD_DATA))?;
    if tag == 0 {
        if !vault.is_signer { return Err(e(NOT_SIGNED)); }
        if !is_empty(s) { return Err(e(ALREADY_SET)); }
        s[..32].copy_from_slice(user.key.as_ref());
        return Ok(());
    }
    let amount = u64::from_le_bytes(rest.try_into().map_err(|_| e(BAD_DATA))?);
    if s[..32] != *user.key.as_ref() { return Err(e(WRONG_OWNER)); }
    match tag {
        1 => {
            let b = after_deposit(balance(s), amount).ok_or(e(TOO_MUCH))?;
            s[32..].copy_from_slice(&b.to_le_bytes());
            drop(bytes);
            invoke(&transfer(user.key, vault.key, amount), &[user.clone(), vault.clone()])
        }
        2 => {
            let b = after_withdraw(balance(s), amount).ok_or(e(TOO_MUCH))?;
            s[32..].copy_from_slice(&b.to_le_bytes());
            **vault.try_borrow_mut_lamports()? -= amount;
            **user.try_borrow_mut_lamports()? += amount;
            Ok(())
        }
        _ => Err(e(BAD_DATA)),
    }
}
