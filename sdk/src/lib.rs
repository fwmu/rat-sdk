//! Zero-copy Solana accounts. Not proven yet: its contracts are only comments
//! until Rattle checks this crate.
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
