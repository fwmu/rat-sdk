//! A bonding curve launchpad. Anyone can create a coin, and it trades at once against a curve.
//!
//! create: [creator, mint, curve, vault, token program, system program]
//!   data: 0, the bumps of `curve` and `vault`, then the lamports for rent of `mint`, `curve` and `vault`
//! trade:  [user, fees, curve, vault, user's tokens, token program, system program]
//!   data: 1 = buy or 2 = sell, the tokens, then the most lamports to pay or the least to get
//!
//! `curve` is the address for ["curve", mint], and `vault` for ["vault", mint].
#![cfg_attr(target_os = "solana", no_std)]
#[path = "../../curve.rs"]
mod curve;
use curve::*;
use rat_sdk::{parse_listed, refuse, same, system, token, Account, Address};

#[cfg(target_os = "solana")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    extern "C" { fn abort() -> !; }
    unsafe { abort() }
}

/// What `curve` holds. Only this program can make an account that it owns, and it always
/// fills in all of this at once.
#[repr(C)]
struct State {
    sol: [u8; 8],
    tokens: [u8; 8],
    mint: Address,
    vault: Address,
    creator: Address,
    bump: [u8; 1],
}
const SPACE: usize = core::mem::size_of::<State>();

#[inline(always)]
fn state(curve: &mut Account) -> Result<&mut State, u64> {
    let data = curve.data_mut();
    if data.len() != SPACE { return Err(refuse(BAD_DATA)); }
    // It's all bytes, so any 113 of them are a `State`.
    Ok(unsafe { &mut *(data.as_mut_ptr() as *mut State) })
}

#[inline(always)]
fn number(data: &[u8], at: usize) -> u64 {
    u64::from_le_bytes(data[at..at + 8].try_into().unwrap())
}

#[no_mangle]
pub unsafe extern "C" fn entrypoint(input: *mut u8, data: *const u8) -> u64 {
    // The number of accounts, which `parse_listed` checks again.
    let done = if *(input as *const u64) == 7 {
        parse_listed::<7>(input, data).and_then(|i| trade(i.accounts, i.data, i.program))
    } else {
        parse_listed::<6>(input, data).and_then(|i| create(i.accounts, i.data, i.program))
    };
    match done {
        Ok(()) => 0,
        Err(e) => e,
    }
}

#[inline(always)]
fn create(accounts: [Account; 6], data: &[u8], program: &Address) -> Result<(), u64> {
    let [mut creator, mut mint, mut curve, mut vault, _token, _system] = accounts;
    if data.len() != 27 || data[0] != 0 { return Err(refuse(BAD_DATA)); }
    let (creator_key, mint_key, curve_key, vault_key) = (*creator.key(), *mint.key(), *curve.key(), *vault.key());
    let (curve_bump, vault_bump) = ([data[1]], [data[2]]);
    let curve_seeds: [&[u8]; 3] = [b"curve", &mint_key, &curve_bump];
    let vault_seeds: [&[u8]; 3] = [b"vault", &mint_key, &vault_bump];
    // These fail unless `creator` and `mint` signed and the seeds give `curve` and `vault`.
    system::create_account(&mut creator, &mut mint, number(data, 3), token::MINT_SPACE, &token::TOKEN, &[])?;
    system::create_account(&mut creator, &mut curve, number(data, 11), SPACE as u64, program, &[&curve_seeds])?;
    system::create_account(&mut creator, &mut vault, number(data, 19), token::ACCOUNT_SPACE, &token::TOKEN, &[&vault_seeds])?;
    token::initialize_mint(&mut mint, DECIMALS, &curve_key)?;
    token::initialize_account(&mut vault, &mut mint, &curve_key)?;
    token::mint_to(&mut mint, &mut vault, &mut curve, SUPPLY, &[&curve_seeds])?;
    token::end_minting(&mut mint, &mut curve, &[&curve_seeds])?;
    *state(&mut curve)? = State {
        sol: START_SOL.to_le_bytes(),
        tokens: START_TOKENS.to_le_bytes(),
        mint: mint_key,
        vault: vault_key,
        creator: creator_key,
        bump: curve_bump,
    };
    Ok(())
}

#[inline(always)]
fn trade(accounts: [Account; 7], data: &[u8], program: &Address) -> Result<(), u64> {
    let [mut user, mut fees, mut curve, mut vault, mut tokens, _token, _system] = accounts;
    if !user.is_signer() { return Err(refuse(NOT_SIGNED)); }
    if !same(curve.owner(), program) { return Err(refuse(NOT_OURS)); }
    if data.len() != 17 { return Err(refuse(BAD_DATA)); }
    let (amount, limit) = (number(data, 1), number(data, 9));
    let s = state(&mut curve)?;
    if !same(&s.vault, vault.key()) || !same(&FEES, fees.key()) { return Err(refuse(WRONG_ACCOUNT)); }
    let (sol, held) = (u64::from_le_bytes(s.sol), u64::from_le_bytes(s.tokens));
    match data[0] {
        1 => {
            let t = buy(sol, held, amount, limit)?;
            s.sol = t.sol.to_le_bytes();
            s.tokens = t.tokens.to_le_bytes();
            let (mint, bump) = (s.mint, s.bump);
            system::transfer(&mut user, &mut curve, t.moved)?;
            system::transfer(&mut user, &mut fees, t.fee)?;
            token::transfer(&mut vault, &mut tokens, &mut curve, amount, &[&[b"curve", &mint, &bump]])
        }
        2 => {
            let t = sell(sol, held, amount, limit)?;
            s.sol = t.sol.to_le_bytes();
            s.tokens = t.tokens.to_le_bytes();
            // The token program checks that these tokens are the user's, and of this coin.
            token::transfer(&mut tokens, &mut vault, &mut user, amount, &[])?;
            let left = curve.lamports().checked_sub(t.moved).ok_or_else(|| refuse(TOO_MUCH))?;
            curve.set_lamports(left);
            // All the lamports there are fit in 64 bits, so these can't overflow.
            user.set_lamports(user.lamports() + (t.moved - t.fee));
            fees.set_lamports(fees.lamports() + t.fee);
            Ok(())
        }
        _ => Err(refuse(BAD_DATA)),
    }
}
