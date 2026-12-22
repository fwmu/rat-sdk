//! The System program.
use crate::{cpi::invoke, Account, Address};

pub const SYSTEM: Address = [0; 32];

/// Moves lamports out of `from`, which signs.
#[inline(always)]
pub fn transfer(from: &mut Account, to: &mut Account, lamports: u64) -> Result<(), u64> {
    let mut data = [0u8; 12];
    data[0] = 2;
    data[4..12].copy_from_slice(&lamports.to_le_bytes());
    invoke(&SYSTEM, [from, to], [(true, true), (true, false)], &data, &[])
}

/// Creates `new` with `space` zeroed bytes, owned by `owner`. `seeds` sign for it.
///
/// It fails if `new` already holds lamports, which anyone can send to an address.
#[inline(always)]
pub fn create_account(
    payer: &mut Account,
    new: &mut Account,
    lamports: u64,
    space: u64,
    owner: &Address,
    seeds: &[&[u8]],
) -> Result<(), u64> {
    let mut data = [0u8; 52];
    data[4..12].copy_from_slice(&lamports.to_le_bytes());
    data[12..20].copy_from_slice(&space.to_le_bytes());
    data[20..52].copy_from_slice(owner);
    invoke(&SYSTEM, [payer, new], [(true, true), (true, true)], &data, &[seeds])
}
