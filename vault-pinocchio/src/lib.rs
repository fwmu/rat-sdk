//! The same vault on Pinocchio, for comparison.
#![cfg_attr(target_os = "solana", no_std)]
#[path = "../../rules.rt"]
mod rules;
use pinocchio::{address::address_eq, error::ProgramError, no_allocator, AccountView, Address, ProgramResult};
use rules::*;

#[cfg(not(feature = "r2"))]
pinocchio::program_entrypoint!(run, 3);
#[cfg(feature = "r2")]
pinocchio::program_entrypoint_with_r2!(run);
no_allocator!();
#[cfg(target_os = "solana")]
pinocchio::nostd_panic_handler!();

#[inline(always)]
fn e(code: u64) -> ProgramError { ProgramError::Custom(code as u32) }

#[inline(always)]
fn run(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let [user, vault, _system] = accounts else { return Err(e(1)) };
    if !user.is_signer() { return Err(e(NOT_SIGNED)); }
    if !vault.owned_by(program) { return Err(e(NOT_OURS)); }
    if data.len() == 1 && data[0] == 0 {
        if !vault.is_signer() { return Err(e(NOT_SIGNED)); }
        let s: &mut [u8; STATE] = unsafe { vault.borrow_unchecked_mut() }.try_into().map_err(|_| e(BAD_DATA))?;
        if !is_empty(s) { return Err(e(ALREADY_SET)); }
        s[..32].copy_from_slice(user.address().as_ref());
        return Ok(());
    }
    if data.len() != 9 { return Err(e(BAD_DATA)); }
    let amount = u64::from_le_bytes([data[1], data[2], data[3], data[4], data[5], data[6], data[7], data[8]]);
    let s: &mut [u8; STATE] = unsafe { vault.borrow_unchecked_mut() }.try_into().map_err(|_| e(BAD_DATA))?;
    if !address_eq(unsafe { &*(s.as_ptr() as *const Address) }, user.address()) { return Err(e(WRONG_OWNER)); }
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
            let gained = after_deposit(user.lamports(), amount).ok_or(e(TOO_MUCH))?;
            vault.set_lamports(left);
            user.set_lamports(gained);
            Ok(())
        }
        _ => Err(e(BAD_DATA)),
    }
}
