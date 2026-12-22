//! The SPL Token program. Token-2022 is not supported.
use crate::{cpi::invoke, Account, Address};

/// TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA
pub const TOKEN: Address = [
    6, 221, 246, 225, 215, 101, 161, 147, 217, 203, 225, 70, 206, 235, 121, 172, 28, 180, 133, 237, 95, 91, 55, 145,
    58, 140, 245, 133, 126, 255, 0, 169,
];

pub const MINT_SPACE: u64 = 82;
pub const ACCOUNT_SPACE: u64 = 165;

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
    let mut data = [0u8; 9];
    data[0] = 3;
    data[1..].copy_from_slice(&amount.to_le_bytes());
    invoke(&TOKEN, [from, to, authority], [(true, false), (true, false), (false, true)], &data, signers)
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
    invoke(&TOKEN, [account, mint], [(true, false), (false, false)], &data, &[])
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
    let mut data = [0u8; 9];
    data[0] = 7;
    data[1..].copy_from_slice(&amount.to_le_bytes());
    invoke(&TOKEN, [mint, to, authority], [(true, false), (true, false), (false, true)], &data, signers)
}

/// Fixes the supply of `mint` forever. `authority` signs, as for `mint_to`.
#[inline(always)]
pub fn end_minting(mint: &mut Account, authority: &mut Account, signers: &[&[&[u8]]]) -> Result<(), u64> {
    invoke(&TOKEN, [mint, authority], [(true, false), (false, true)], &[6, 0, 0], signers)
}
