//! Who may use the vault. `proofs/checks` proves this code, and `proofs/same.py` checks
//! that the two are the same. 0 means yes, and anything else is the error to return.
use crate::rules::{is_empty, ALREADY_SET, BAD_DATA, NOT_OURS, NOT_SIGNED, WRONG_OWNER};
use rat_sdk::{refuse, same};

/// Whether the first 32 bytes are the same. Both must have that many, which Rattle checks
/// wherever this is called below. In the proof this is a loop.
#[inline(always)]
fn equal(a: &[u8], b: &[u8]) -> bool {
    unsafe { same(&*a.as_ptr().cast(), &*b.as_ptr().cast()) }
}

/// Whether the first 40 bytes are zero. It must have that many, as above.
#[inline(always)]
fn zero(a: &[u8]) -> bool {
    unsafe { is_empty(&*a.as_ptr().cast()) }
}

/// To do anything: the user signed, and `program` holds the vault. Both keys must have 32 bytes.
#[inline(always)]
pub fn may_ask(signed: bool, held_by: &[u8], program: &[u8]) -> u64 {
    if !signed {
        return refuse(NOT_SIGNED);
    }
    if !equal(held_by, program) {
        return refuse(NOT_OURS);
    }
    0
}

/// To open it, also: the vault signed, and its data is the right size and all zero.
#[inline(always)]
pub fn may_open(vault_signed: bool, data: &[u8]) -> u64 {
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

/// To deposit or withdraw, also: its data is the right size and starts with the user's key,
/// which must have 32 bytes.
#[inline(always)]
pub fn may_use(data: &[u8], user: &[u8]) -> u64 {
    if data.len() != 40 {
        return refuse(BAD_DATA);
    }
    if !equal(data, user) {
        return refuse(WRONG_OWNER);
    }
    0
}
