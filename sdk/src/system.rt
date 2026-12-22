//! The System program.
use core::mem::MaybeUninit;

use crate::{cpi::invoke_two, Account, Address};

pub const SYSTEM: Address = [0; 32];

/// Moves lamports out of `from`, which signs.
#[inline(always)]
pub fn transfer(from: &mut Account, to: &mut Account, lamports: u64) -> Result<(), u64> {
    // The data is `tag` and `lamports`. `_unused` aligns both, so each takes one write.
    #[repr(C)]
    struct Data {
        _unused: MaybeUninit<u32>,
        tag: u32,
        lamports: u64,
    }
    let data = Data { _unused: MaybeUninit::uninit(), tag: 2, lamports };
    let data = unsafe { core::slice::from_raw_parts((&data as *const Data as *const u8).add(4), 12) };
    invoke_two(&SYSTEM, (from, true, true), (to, true, false), data, &[])
}

/// Creates `new` with `space` zeroed bytes, owned by `owner`, and brings it up to `lamports`.
/// `new` signs, or `signers` holds its seeds if it's this program's.
///
/// It works even if someone has already sent lamports to `new`, and fails if `new` is in use.
/// It needs SIMD-0312, which is live on mainnet.
#[inline(always)]
pub fn create_account(
    payer: &mut Account,
    new: &mut Account,
    lamports: u64,
    space: u64,
    owner: &Address,
    signers: &[&[&[u8]]],
) -> Result<(), u64> {
    let mut data = [0u8; 52];
    let lamports = lamports.saturating_sub(new.lamports());
    data[0] = 13;
    data[4..12].copy_from_slice(&lamports.to_le_bytes());
    data[12..20].copy_from_slice(&space.to_le_bytes());
    data[20..52].copy_from_slice(owner);
    invoke_two(&SYSTEM, (new, true, true), (payer, true, true), &data, signers)
}
