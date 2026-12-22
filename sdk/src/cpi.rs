//! Calls into other programs.
use crate::{input::Header, Account, Address};

/// How a call sees one account: its key, and what the callee may do with it.
#[repr(C)]
pub struct Meta<'a> {
    key: &'a Address,
    writable: bool,
    signer: bool,
}

impl<'a> Meta<'a> {
    #[inline(always)]
    pub fn new(account: &'a Account, writable: bool, signer: bool) -> Self {
        Meta { key: account.key(), writable, signer }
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
    rent_epoch: u64,
    signer: bool,
    writable: bool,
    executable: bool,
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
/// The accounts are `&mut` since the callee may write to them.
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
    let call = Instruction {
        program,
        accounts: metas.as_ptr(),
        accounts_len: N as u64,
        data: data.as_ptr(),
        data_len: data.len() as u64,
    };
    match unsafe { sol_invoke_signed_c(&call, infos.as_ptr(), N as u64, signers.as_ptr(), signers.len() as u64) } {
        0 => Ok(()),
        e => Err(e),
    }
}
