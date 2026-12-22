//! Zero-copy Solana accounts. NOT PROVEN YET: contracts are written as comments
//! until the crate is checked by Rattle.
#![no_std]

pub mod input;
pub mod system;

pub use input::{parse, Account, Input};

pub type Address = [u8; 32];

pub const ERR_ACCOUNTS: u64 = 1;
pub const ERR_DUPLICATE: u64 = 2;
