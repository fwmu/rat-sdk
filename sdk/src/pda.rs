//! Addresses that only this program can sign for.
use crate::Address;

#[cfg(target_os = "solana")]
#[allow(improper_ctypes)] // The runtime reads `&[T]` as a pointer and a length.
extern "C" {
    fn sol_create_program_address(s: *const &[u8], n: u64, program: *const Address, out: *mut Address) -> u64;
}
#[cfg(not(target_os = "solana"))]
unsafe fn sol_create_program_address(_: *const &[u8], _: u64, _: *const Address, _: *mut Address) -> u64 {
    unimplemented!("only runs on Solana")
}

/// The address for these seeds, the last of which is the bump.
///
/// Several bumps can give valid addresses. If one is meant to be unique, store the
/// bump, or put what must be unique in the account's data.
#[inline(always)]
pub fn derive(seeds: &[&[u8]], program: &Address) -> Result<Address, u64> {
    let mut out = [0; 32];
    match unsafe { sol_create_program_address(seeds.as_ptr(), seeds.len() as u64, program, &mut out) } {
        0 => Ok(out),
        e => Err(e),
    }
}
