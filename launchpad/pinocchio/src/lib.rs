//! The same launchpad on Pinocchio, with the same accounts and data as `../rat`.
#![cfg_attr(target_os = "solana", no_std)]
#[path = "../../curve.rt"]
mod curve;
use curve::*;
use pinocchio::{
    address::address_eq,
    cpi::{Seed, Signer},
    error::ProgramError,
    no_allocator, AccountView, Address, ProgramResult,
};
use pinocchio_system::instructions::{CreateAccountAllowPrefund, Funding, Transfer as Pay};
use pinocchio_token::instructions::{AuthorityType, InitializeAccount3, InitializeMint2, MintTo, SetAuthority, Transfer};

#[cfg(not(feature = "r2"))]
pinocchio::program_entrypoint!(run, 7);
#[cfg(feature = "r2")]
pinocchio::program_entrypoint_with_r2!(run);
no_allocator!();
#[cfg(target_os = "solana")]
pinocchio::nostd_panic_handler!();

#[inline(always)]
fn e(code: u64) -> ProgramError { ProgramError::Custom(code as u32) }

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
fn state(curve: &mut AccountView) -> Result<&mut State, ProgramError> {
    // Nothing else borrows it, and any 113 bytes are a `State`.
    let data = unsafe { curve.borrow_unchecked_mut() };
    if data.len() != SPACE { return Err(e(BAD_DATA)); }
    Ok(unsafe { &mut *(data.as_mut_ptr() as *mut State) })
}

#[inline(always)]
fn number(data: &[u8], at: usize) -> u64 {
    u64::from_le_bytes(data[at..at + 8].try_into().unwrap())
}

#[inline(always)]
fn run(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    if accounts.len() == 7 { trade(program, accounts, data) } else { create(program, accounts, data) }
}

/// Creates `to` and brings it up to `lamports`.
#[inline(always)]
fn make(from: &AccountView, to: &AccountView, lamports: u64, space: u64, owner: &Address, signers: &[Signer]) -> ProgramResult {
    let lamports = lamports.saturating_sub(to.lamports());
    CreateAccountAllowPrefund { to, space, owner, funding: Some(Funding { from, lamports }) }.invoke_signed(signers)
}

#[inline(always)]
fn create(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let [creator, mint, curve, vault, _token, _system] = accounts else { return Err(e(1)) };
    if data.len() != 27 || data[0] != 0 { return Err(e(BAD_DATA)); }
    let (curve_bump, vault_bump) = ([data[1]], [data[2]]);
    let curve_seeds = [Seed::from(b"curve"), Seed::from(mint.address().as_ref()), Seed::from(&curve_bump)];
    let vault_seeds = [Seed::from(b"vault"), Seed::from(mint.address().as_ref()), Seed::from(&vault_bump)];
    let (by_curve, by_vault) = ([Signer::from(&curve_seeds)], [Signer::from(&vault_seeds)]);
    make(creator, mint, number(data, 3), 82, &pinocchio_token::ID, &[])?;
    make(creator, curve, number(data, 11), SPACE as u64, program, &by_curve)?;
    make(creator, vault, number(data, 19), 165, &pinocchio_token::ID, &by_vault)?;
    InitializeMint2::new(mint, DECIMALS, curve.address(), None).invoke()?;
    InitializeAccount3::new(vault, mint, curve.address()).invoke()?;
    MintTo::new(mint, vault, curve, SUPPLY).invoke_signed(&by_curve)?;
    SetAuthority::new(mint, curve, AuthorityType::MintTokens, None).invoke_signed(&by_curve)?;
    *state(curve)? = State {
        sol: START_SOL.to_le_bytes(),
        tokens: START_TOKENS.to_le_bytes(),
        mint: mint.address().clone(),
        vault: vault.address().clone(),
        creator: creator.address().clone(),
        bump: curve_bump,
    };
    Ok(())
}

#[inline(always)]
fn trade(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let [user, fees, curve, vault, tokens, _token, _system] = accounts else { return Err(e(1)) };
    if !user.is_signer() { return Err(e(NOT_SIGNED)); }
    if !curve.owned_by(program) { return Err(e(NOT_OURS)); }
    if data.len() != 17 { return Err(e(BAD_DATA)); }
    let (amount, limit) = (number(data, 1), number(data, 9));
    let s = state(curve)?;
    if !address_eq(&s.vault, vault.address()) || !address_eq(&Address::new_from_array(FEES), fees.address()) {
        return Err(e(WRONG_ACCOUNT));
    }
    let (sol, held) = (u64::from_le_bytes(s.sol), u64::from_le_bytes(s.tokens));
    match data[0] {
        1 => {
            let t = buy(sol, held, amount, limit).map_err(e)?;
            s.sol = t.sol.to_le_bytes();
            s.tokens = t.tokens.to_le_bytes();
            let (mint, bump) = (s.mint.clone(), s.bump);
            Pay { from: user, to: curve, lamports: t.moved }.invoke()?;
            Pay { from: user, to: fees, lamports: t.fee }.invoke()?;
            let seeds = [Seed::from(b"curve"), Seed::from(mint.as_ref()), Seed::from(&bump)];
            Transfer::new(vault, tokens, curve, amount).invoke_signed(&[Signer::from(&seeds)])
        }
        2 => {
            let t = sell(sol, held, amount, limit).map_err(e)?;
            s.sol = t.sol.to_le_bytes();
            s.tokens = t.tokens.to_le_bytes();
            Transfer::new(tokens, vault, user, amount).invoke()?;
            curve.set_lamports(curve.lamports().checked_sub(t.moved).ok_or(e(TOO_MUCH))?);
            user.set_lamports(user.lamports() + (t.moved - t.fee));
            fees.set_lamports(fees.lamports() + t.fee);
            Ok(())
        }
        _ => Err(e(BAD_DATA)),
    }
}
