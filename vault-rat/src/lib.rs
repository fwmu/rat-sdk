//! accounts: [user, vault, system program]. data: tag, then a little-endian u64 for 1 and 2.
//! 0 = open, 1 = deposit, 2 = withdraw.
#![cfg_attr(target_os = "solana", no_std)]
#[path = "../../rules.rs"]
mod rules;
mod checks;
use rat_sdk::{parse_listed, refuse, system, Account, Address};
use checks::{may_open, may_use};
use rules::*;

#[cfg(target_os = "solana")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    extern "C" { fn abort() -> !; }
    unsafe { abort() }
}

#[no_mangle]
pub unsafe extern "C" fn entrypoint(input: *mut u8, data: *const u8) -> u64 {
    match parse_listed::<3>(input, data) {
        Ok(i) => {
            let [user, vault, _system] = i.accounts;
            match run(user, vault, i.data, i.program) { Ok(()) => 0, Err(e) => e }
        }
        Err(e) => e,
    }
}

#[inline(always)]
fn state(vault: &mut Account) -> Result<&mut [u8; STATE], u64> {
    vault.data_mut().try_into().map_err(|_| BAD_DATA)
}

#[inline(always)]
fn allow(code: u64) -> Result<(), u64> {
    if code == 0 { Ok(()) } else { Err(code) }
}

#[inline(always)]
fn run(mut user: Account, mut vault: Account, data: &[u8], program: &Address) -> Result<(), u64> {
    if data.len() == 1 && data[0] == 0 {
        allow(may_open(user.is_signer(), vault.owner(), program, vault.is_signer(), vault.data()))?;
        let s = state(&mut vault)?;
        s[..32].copy_from_slice(user.key());
        return Ok(());
    }
    if data.len() != 9 { return Err(refuse(BAD_DATA)); }
    let amount = u64::from_le_bytes([data[1], data[2], data[3], data[4], data[5], data[6], data[7], data[8]]);
    allow(may_use(user.is_signer(), vault.owner(), program, vault.data(), user.key()))?;
    let s = state(&mut vault)?;
    match data[0] {
        1 => {
            let b = after_deposit(balance(s), amount).ok_or_else(|| refuse(TOO_MUCH))?;
            s[32..].copy_from_slice(&b.to_le_bytes());
            system::transfer(&mut user, &mut vault, amount)
        }
        2 => {
            let b = after_withdraw(balance(s), amount).ok_or_else(|| refuse(TOO_MUCH))?;
            s[32..].copy_from_slice(&b.to_le_bytes());
            let left = vault.lamports().checked_sub(amount).ok_or_else(|| refuse(TOO_MUCH))?;
            let gained = after_deposit(user.lamports(), amount).ok_or_else(|| refuse(TOO_MUCH))?;
            vault.set_lamports(left);
            user.set_lamports(gained);
            Ok(())
        }
        _ => Err(refuse(BAD_DATA)),
    }
}
