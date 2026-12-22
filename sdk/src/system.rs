//! Calls into the System program.
use crate::{input::Header, Account, Address};

pub const SYSTEM: Address = [0; 32];

#[repr(C)]
struct Meta {
    key: *const Address,
    writable: bool,
    signer: bool,
}
#[repr(C)]
struct Instruction {
    program: *const Address,
    accounts: *const Meta,
    accounts_len: u64,
    data: *const u8,
    data_len: u64,
}
#[repr(C)]
struct Info {
    key: *const Address,
    lamports: *mut u64,
    data_len: u64,
    data: *const u8,
    owner: *const Address,
    rent_epoch: u64,
    signer: bool,
    writable: bool,
    executable: bool,
}

#[cfg(target_os = "solana")]
extern "C" {
    fn sol_invoke_signed_c(i: *const Instruction, a: *const Info, n: u64, s: *const u8, sn: u64) -> u64;
}
#[cfg(not(target_os = "solana"))]
unsafe fn sol_invoke_signed_c(_: *const Instruction, _: *const Info, _: u64, _: *const u8, _: u64) -> u64 {
    unimplemented!("only runs on Solana")
}

#[inline(always)]
fn info(a: &Account) -> Info {
    Info {
        key: a.key(),
        lamports: unsafe { Header::lamports_ptr(a.header()) },
        data_len: a.data().len() as u64,
        data: a.data().as_ptr(),
        owner: a.owner(),
        rent_epoch: 0,
        signer: a.is_signer(),
        writable: a.is_writable(),
        executable: a.is_executable(),
    }
}

/// Moves lamports out of a signer. A failed call aborts the transaction.
#[inline(always)]
pub fn transfer(from: &mut Account, to: &mut Account, lamports: u64) -> Result<(), u64> {
    let mut data = [0u8; 12];
    data[0] = 2;
    data[4..12].copy_from_slice(&lamports.to_le_bytes());
    let metas = [
        Meta { key: from.key(), writable: true, signer: true },
        Meta { key: to.key(), writable: true, signer: false },
    ];
    let infos = [info(from), info(to)];
    let instruction = Instruction {
        program: &SYSTEM,
        accounts: metas.as_ptr(),
        accounts_len: 2,
        data: data.as_ptr(),
        data_len: 12,
    };
    match unsafe { sol_invoke_signed_c(&instruction, infos.as_ptr(), 2, core::ptr::null(), 0) } {
        0 => Ok(()),
        e => Err(e),
    }
}
