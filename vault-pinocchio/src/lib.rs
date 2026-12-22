//! The same vault on Pinocchio, for comparison.
#![cfg_attr(target_os = "solana", no_std)]
#[path = "../../rules.rs"]
mod rules;
use pinocchio::{account_info::AccountInfo, program_entrypoint, nostd_panic_handler, no_allocator,
    program_error::ProgramError, pubkey::Pubkey, ProgramResult};
use rules::*;

program_entrypoint!(run, 3);
no_allocator!();
#[cfg(target_os = "solana")]
nostd_panic_handler!();

#[inline(always)]
fn e(code: u64) -> ProgramError { ProgramError::Custom(code as u32) }

#[inline(always)]
fn run(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let [user, vault, _system] = accounts else { return Err(e(1)) };
    if !user.is_signer() { return Err(e(NOT_SIGNED)); }
    if !vault.is_owned_by(program) { return Err(e(NOT_OURS)); }
    if data.len() == 1 && data[0] == 0 {
        if !vault.is_signer() { return Err(e(NOT_SIGNED)); }
        let s: &mut [u8; STATE] = unsafe { vault.borrow_mut_data_unchecked() }.try_into().map_err(|_| e(BAD_DATA))?;
        if *s != [0; STATE] { return Err(e(ALREADY_SET)); }
        s[..32].copy_from_slice(user.key());
        return Ok(());
    }
    if data.len() != 9 { return Err(e(BAD_DATA)); }
    let amount = u64::from_le_bytes([data[1], data[2], data[3], data[4], data[5], data[6], data[7], data[8]]);
    let s: &mut [u8; STATE] = unsafe { vault.borrow_mut_data_unchecked() }.try_into().map_err(|_| e(BAD_DATA))?;
    if s[..32] != user.key()[..] { return Err(e(WRONG_OWNER)); }
    match data[0] {
        1 => {
            let b = after_deposit(balance(s), amount).ok_or(e(TOO_MUCH))?;
            s[32..].copy_from_slice(&b.to_le_bytes());
            pinocchio_system::instructions::Transfer { from: user, to: vault, lamports: amount }.invoke()
        }
        2 => {
            let b = after_withdraw(balance(s), amount).ok_or(e(TOO_MUCH))?;
            s[32..].copy_from_slice(&b.to_le_bytes());
            let left = vault.lamports().checked_sub(amount).ok_or(e(TOO_MUCH))?;
            let gained = user.lamports().checked_add(amount).ok_or(e(TOO_MUCH))?;
            unsafe {
                *vault.borrow_mut_lamports_unchecked() = left;
                *user.borrow_mut_lamports_unchecked() = gained;
            }
            Ok(())
        }
        _ => Err(e(BAD_DATA)),
    }
}
