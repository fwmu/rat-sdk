//! The SPL Token program. Token-2022 is not supported.
use core::mem::MaybeUninit;

use crate::{cpi::{invoke, invoke_three, invoke_two}, Account, Address};

/// TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA
pub const TOKEN: Address = [
    6, 221, 246, 225, 215, 101, 161, 147, 217, 203, 225, 70, 206, 235, 121, 172, 28, 180, 133, 237, 95, 91, 55, 145,
    58, 140, 245, 133, 126, 255, 0, 169,
];

pub const MINT_SPACE: u64 = 82;
pub const ACCOUNT_SPACE: u64 = 165;

/// A call's data: a tag and an amount. `_unused` aligns both, so each takes one write.
#[repr(C)]
struct Amount {
    _unused: MaybeUninit<[u8; 7]>,
    tag: u8,
    amount: u64,
}

impl Amount {
    #[inline(always)]
    fn new(tag: u8, amount: u64) -> Self {
        Amount { _unused: MaybeUninit::uninit(), tag, amount }
    }
    #[inline(always)]
    fn bytes(&self) -> &[u8] {
        unsafe { core::slice::from_raw_parts((self as *const Self as *const u8).add(7), 9) }
    }
}

/// Who may move the tokens of `account`, or `None` if it isn't a token account.
#[inline(always)]
pub fn authority(account: &Account) -> Option<&Address> {
    let data = account.data();
    if account.owner() != &TOKEN || data.len() != 165 || data[108] != 1 {
        return None;
    }
    data[32..64].try_into().ok()
}

/// Moves tokens. `authority` signs, or `signers` holds its seeds if it's this program's.
#[inline(always)]
pub fn transfer(
    from: &mut Account,
    to: &mut Account,
    authority: &mut Account,
    amount: u64,
    signers: &[&[&[u8]]],
) -> Result<(), u64> {
    let data = Amount::new(3, amount);
    invoke_three(&TOKEN, (from, true, false), (to, true, false), (authority, false, true), data.bytes(), signers)
}

/// Makes `mint` a coin whose supply `authority` controls. No one can freeze it.
/// `mint` must be a new account of `MINT_SPACE` bytes that the token program owns.
#[inline(always)]
pub fn initialize_mint(mint: &mut Account, decimals: u8, authority: &Address) -> Result<(), u64> {
    let mut data = [0u8; 35];
    data[0] = 20;
    data[1] = decimals;
    data[2..34].copy_from_slice(authority);
    invoke(&TOKEN, [mint], [(true, false)], &data, &[])
}

/// Makes `account` hold tokens of `mint` that `authority` may move.
/// `account` must be a new account of `ACCOUNT_SPACE` bytes that the token program owns.
#[inline(always)]
pub fn initialize_account(account: &mut Account, mint: &mut Account, authority: &Address) -> Result<(), u64> {
    let mut data = [0u8; 33];
    data[0] = 18;
    data[1..].copy_from_slice(authority);
    invoke_two(&TOKEN, (account, true, false), (mint, false, false), &data, &[])
}

/// Makes new tokens. `authority` signs, or `signers` holds its seeds if it's this program's.
#[inline(always)]
pub fn mint_to(
    mint: &mut Account,
    to: &mut Account,
    authority: &mut Account,
    amount: u64,
    signers: &[&[&[u8]]],
) -> Result<(), u64> {
    let data = Amount::new(7, amount);
    invoke_three(&TOKEN, (mint, true, false), (to, true, false), (authority, false, true), data.bytes(), signers)
}

/// Fixes the supply of `mint` forever. `authority` signs, as for `mint_to`.
#[inline(always)]
pub fn end_minting(mint: &mut Account, authority: &mut Account, signers: &[&[&[u8]]]) -> Result<(), u64> {
    invoke_two(&TOKEN, (mint, true, false), (authority, false, true), &[6, 0, 0], signers)
}
