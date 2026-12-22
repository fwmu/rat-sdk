//! Calls into other programs.
use core::mem::MaybeUninit;

use crate::{input::Header, Account, Address};

/// How a call sees one account: its key, and what the callee may do with it.
#[repr(C)]
pub struct Meta<'a> {
    key: &'a Address,
    /// Two flags, each one byte: writable, then signer.
    flags: u16,
}

impl<'a> Meta<'a> {
    #[inline(always)]
    pub fn new(account: &'a Account, writable: bool, signer: bool) -> Self {
        Meta { key: account.key(), flags: u16::from_le_bytes([writable as u8, signer as u8]) }
    }
}

#[repr(C)]
struct Instruction<'a> {
    program: *const Address,
    accounts: *const Meta<'a>,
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
    /// The runtime ignores it.
    rent_epoch: MaybeUninit<u64>,
    /// Signer, writable and executable. The runtime ignores these too, and takes what the callee may do from `Meta`.
    flags: u64,
}

#[inline(always)]
fn info(a: &Account) -> Info {
    Info {
        key: a.key(),
        lamports: unsafe { Header::lamports_ptr(a.header()) },
        data_len: a.data().len() as u64,
        data: a.data().as_ptr(),
        owner: a.owner(),
        rent_epoch: MaybeUninit::uninit(),
        flags: 0,
    }
}

#[cfg(target_os = "solana")]
#[allow(improper_ctypes)] // The runtime reads `&[T]` as a pointer and a length.
extern "C" {
    fn sol_invoke_signed_c(i: *const Instruction, a: *const Info, n: u64, s: *const &[&[u8]], sn: u64) -> u64;
}
#[cfg(not(target_os = "solana"))]
unsafe fn sol_invoke_signed_c(_: *const Instruction, _: *const Info, _: u64, _: *const &[&[u8]], _: u64) -> u64 {
    unimplemented!("only runs on Solana")
}

/// Calls `program`. Each entry of `signers` is the seeds, with the bump, of an
/// address of this program that signs. If the callee fails, the transaction aborts.
///
/// `accounts` are `&mut` since the callee may write to them. Each entry of `flags` says
/// if the callee may write to that account, and if it signs.
#[inline(always)]
pub fn invoke<const N: usize>(
    program: &Address,
    accounts: [&mut Account; N],
    flags: [(bool, bool); N],
    data: &[u8],
    signers: &[&[&[u8]]],
) -> Result<(), u64> {
    let infos: [Info; N] = core::array::from_fn(|i| info(&*accounts[i]));
    let metas: [Meta; N] = core::array::from_fn(|i| Meta::new(&*accounts[i], flags[i].0, flags[i].1));
    call(program, &metas, &infos, data, signers)
}

/// `invoke` for two accounts. It compiles to fewer instructions than the loop above.
#[inline(always)]
pub(crate) fn invoke_two(
    program: &Address,
    a: (&mut Account, bool, bool),
    b: (&mut Account, bool, bool),
    data: &[u8],
    signers: &[&[&[u8]]],
) -> Result<(), u64> {
    let metas = [Meta::new(&*a.0, a.1, a.2), Meta::new(&*b.0, b.1, b.2)];
    let infos = [info(&*a.0), info(&*b.0)];
    call(program, &metas, &infos, data, signers)
}

#[inline(always)]
fn call(program: &Address, metas: &[Meta], infos: &[Info], data: &[u8], signers: &[&[&[u8]]]) -> Result<(), u64> {
    let call = Instruction {
        program,
        accounts: metas.as_ptr(),
        accounts_len: metas.len() as u64,
        data: data.as_ptr(),
        data_len: data.len() as u64,
    };
    // It returns only if the callee succeeded, so there is no error to check.
    unsafe { sol_invoke_signed_c(&call, infos.as_ptr(), infos.len() as u64, signers.as_ptr(), signers.len() as u64) };
    Ok(())
}
