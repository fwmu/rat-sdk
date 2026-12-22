//! A vault for SPL tokens. Each user has their own token account, which only this program can move.
//!
//! accounts: [user, state, user's tokens, vault's tokens, token program, system program]
//! data: tag, then 0 = open: bump, lamports for rent. 1 = deposit, 2 = withdraw: amount.
//!
//! `state` is the address for ["vault", user, vault's tokens, bump], and holds the user, balance and bump.
#![cfg_attr(target_os = "solana", no_std)]
#[path = "../../rules.rs"]
#[allow(dead_code)]
mod rules;
use rat_sdk::{parse_listed, refuse, pda, same, system, token, Account, Address};
use rules::*;

#[cfg(target_os = "solana")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    extern "C" { fn abort() -> !; }
    unsafe { abort() }
}

const SPACE: usize = STATE + 1;

#[no_mangle]
pub unsafe extern "C" fn entrypoint(input: *mut u8, data: *const u8) -> u64 {
    match parse_listed::<6>(input, data).and_then(|i| run(i.accounts, i.data, i.program)) {
        Ok(()) => 0,
        Err(e) => e,
    }
}

fn amount(data: &[u8]) -> Result<u64, u64> {
    Ok(u64::from_le_bytes(data.try_into().map_err(|_| refuse(BAD_DATA))?))
}

fn run(accounts: [Account; 6], data: &[u8], program: &Address) -> Result<(), u64> {
    let [mut user, mut state, mut from, mut held, _token, _system] = accounts;
    if !user.is_signer() { return Err(refuse(NOT_SIGNED)); }
    let (user_key, held_key) = (*user.key(), *held.key());
    let (&tag, rest) = data.split_first().ok_or_else(|| refuse(BAD_DATA))?;

    if tag == 0 {
        let (&bump, rest) = rest.split_first().ok_or_else(|| refuse(BAD_DATA))?;
        let rent = amount(rest)?;
        let seeds: [&[u8]; 4] = [b"vault", &user_key, &held_key, &[bump]];
        // Only the state's address may ever move the vault's tokens.
        if token::authority(&held) != Some(state.key()) { return Err(refuse(NOT_OURS)); }
        // The System program refuses if the seeds don't give `state`, or if it exists.
        system::create_account(&mut user, &mut state, rent, SPACE as u64, program, &[&seeds])?;
        let s = state.data_mut();
        if s.len() != SPACE { return Err(refuse(BAD_DATA)); }
        s[..32].copy_from_slice(&user_key);
        s[40] = bump;
        return Ok(());
    }

    let amount = amount(rest)?;
    if !same(state.owner(), program) { return Err(refuse(NOT_OURS)); }
    let s: &mut [u8; SPACE] = state.data_mut().try_into().map_err(|_| refuse(BAD_DATA))?;
    if !same(s.first_chunk().unwrap(), &user_key) { return Err(refuse(WRONG_OWNER)); }
    let bump = [s[40]];
    let seeds: [&[u8]; 4] = [b"vault", &user_key, &held_key, &bump];
    // Ties this state to this token account.
    let expected = pda::derive(&seeds, program)?;
    let old: [u8; STATE] = core::array::from_fn(|i| s[i]);
    let new = match tag {
        1 => after_deposit(balance(&old), amount),
        2 => after_withdraw(balance(&old), amount),
        _ => return Err(refuse(BAD_DATA)),
    };
    s[32..40].copy_from_slice(&new.ok_or_else(|| refuse(TOO_MUCH))?.to_le_bytes());
    if !same(&expected, state.key()) { return Err(refuse(NOT_OURS)); }
    if tag == 1 {
        token::transfer(&mut from, &mut held, &mut user, amount, &[])
    } else {
        token::transfer(&mut held, &mut from, &mut state, amount, &[&seeds])
    }
}
