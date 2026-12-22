//! Zero-copy Solana accounts. `walk` is proven in Rattle, and the README lists what is not.
#![no_std]

pub mod cpi;
pub mod input;
pub mod pda;
pub mod system;
pub mod token;
mod walk;

pub use input::{parse, Account, Input};

pub type Address = [u8; 32];

pub const ERR_ACCOUNTS: u64 = 1;
pub const ERR_DUPLICATE: u64 = 2;
