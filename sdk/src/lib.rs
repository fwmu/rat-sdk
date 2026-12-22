//! Zero-copy Solana accounts. `walk` is proven in Rattle, and the README lists what is not.
#![no_std]

pub mod cpi;
pub mod input;
pub mod pda;
pub mod system;
pub mod token;
mod walk;

pub use input::{parse, parse_listed, Account, Input};

pub type Address = [u8; 32];

/// `code`, for returning as an error. The compiler otherwise loads each error code before
/// its check, which costs an instruction even when nothing is wrong.
#[inline(always)]
pub fn refuse(code: u64) -> u64 {
    // It compiles to nothing, but keeps the failing path apart from the other one.
    core::sync::atomic::compiler_fence(core::sync::atomic::Ordering::SeqCst);
    code
}

/// `a == b`, eight bytes at a time. It takes fewer instructions than `==`.
#[inline(always)]
pub fn same(a: &Address, b: &Address) -> bool {
    let (a, b) = (a.as_ptr() as *const u64, b.as_ptr() as *const u64);
    let at = |p: *const u64, i| unsafe { p.add(i).read_unaligned() };
    at(a, 0) == at(b, 0) && at(a, 1) == at(b, 1) && at(a, 2) == at(b, 2) && at(a, 3) == at(b, 3)
}

pub const ERR_ACCOUNTS: u64 = 1;
pub const ERR_DUPLICATE: u64 = 2;
