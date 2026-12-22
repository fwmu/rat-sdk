//! Who may use the vault. `proofs/checks` proves this code, and `proofs/same.py` checks
//! that the two are the same. 0 means yes, and anything else is the error to return.
use crate::rules::{is_empty, ALREADY_SET, BAD_DATA, NOT_OURS, NOT_SIGNED, WRONG_OWNER};
use rat_sdk::{refuse, same};

/// Whether the first 32 bytes are the same. In the proof this is a loop.
#[inline(always)]
fn equal(a: &[u8], b: &[u8]) -> bool {
    match (a.first_chunk(), b.first_chunk()) {
        (Some(a), Some(b)) => same(a, b),
        _ => false,
    }
}

/// Whether the first 40 bytes are zero. In the proof this is a loop.
#[inline(always)]
fn zero(a: &[u8]) -> bool {
    a.first_chunk().is_some_and(is_empty)
}

/// Deposit or withdraw: the user signed, `program` holds the vault, its data is the right
/// size, and it starts with the user's key.
#[inline(always)]
pub fn may_use(signed: bool, held_by: &[u8], program: &[u8], data: &[u8], user: &[u8]) -> u64 {
    if !signed {
        return refuse(NOT_SIGNED);
    }
    if !equal(held_by, program) {
        return refuse(NOT_OURS);
    }
    if data.len() != 40 {
        return refuse(BAD_DATA);
    }
    if !equal(data, user) {
        return refuse(WRONG_OWNER);
    }
    0
}

/// Open: the user and the vault both signed, `program` holds the vault, and its data is
/// the right size and all zero.
#[inline(always)]
pub fn may_open(signed: bool, held_by: &[u8], program: &[u8], vault_signed: bool, data: &[u8]) -> u64 {
    if !signed {
        return refuse(NOT_SIGNED);
    }
    if !equal(held_by, program) {
        return refuse(NOT_OURS);
    }
    if !vault_signed {
        return refuse(NOT_SIGNED);
    }
    if data.len() != 40 {
        return refuse(BAD_DATA);
    }
    if !zero(data) {
        return refuse(ALREADY_SET);
    }
    0
}
