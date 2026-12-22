//! Turns the runtime's input into accounts, at the places that `walk` finds.
use crate::{refuse, walk::{listed, walk}, Address, ERR_ACCOUNTS, ERR_DUPLICATE};

/// The runtime's fixed header, which each account's data follows.
#[repr(C)]
pub struct Header {
    marker: u8,
    signer: u8,
    writable: u8,
    executable: u8,
    _padding: [u8; 4],
    key: Address,
    owner: Address,
    lamports: u64,
    data_len: u64,
}
const _: () = assert!(core::mem::size_of::<Header>() == 88);

/// One account. `parse` refuses duplicates, so no two of these alias.
/// It isn't `Copy` or `Clone`, which keeps `&mut self` exclusive.
#[repr(transparent)]
pub struct Account(*mut Header);

pub struct Input<'a, const N: usize> {
    pub accounts: [Account; N],
    pub data: &'a [u8],
    pub program: &'a Address,
}

impl Account {
    #[inline(always)]
    pub fn is_signer(&self) -> bool {
        unsafe { (*self.0).signer != 0 }
    }
    #[inline(always)]
    pub fn is_writable(&self) -> bool {
        unsafe { (*self.0).writable != 0 }
    }
    #[inline(always)]
    pub fn is_executable(&self) -> bool {
        unsafe { (*self.0).executable != 0 }
    }
    #[inline(always)]
    pub fn key(&self) -> &Address {
        unsafe { &(*self.0).key }
    }
    #[inline(always)]
    pub fn owner(&self) -> &Address {
        unsafe { &(*self.0).owner }
    }
    #[inline(always)]
    pub fn lamports(&self) -> u64 {
        unsafe { (*self.0).lamports }
    }
    #[inline(always)]
    pub fn set_lamports(&mut self, value: u64) {
        unsafe { (*self.0).lamports = value }
    }
    #[inline(always)]
    pub fn data(&self) -> &[u8] {
        unsafe { core::slice::from_raw_parts(self.0.add(1) as *const u8, (*self.0).data_len as usize) }
    }
    #[inline(always)]
    pub fn data_mut(&mut self) -> &mut [u8] {
        unsafe { core::slice::from_raw_parts_mut(self.0.add(1) as *mut u8, (*self.0).data_len as usize) }
    }
    #[inline(always)]
    pub(crate) fn header(&self) -> *mut Header {
        self.0
    }
}

impl Header {
    #[inline(always)]
    pub(crate) unsafe fn lamports_ptr(this: *mut Header) -> *mut u64 {
        core::ptr::addr_of_mut!((*this).lamports)
    }
}

/// Reads exactly `N` accounts. Any other count, or a repeated account, is an error.
///
/// # Safety
/// `input` is the pointer that the runtime gave the entrypoint, and this is the
/// only call on it.
/// `data` is the entrypoint's second argument.
/// requires: input points to `serialize(accounts, data, program)`, and `data` to the data in it
/// ensures:  Ok(r) => r is exactly those accounts, in order and all distinct
#[inline(always)]
pub unsafe fn parse<'a, const N: usize>(input: *mut u8, data: *const u8) -> Result<Input<'a, N>, u64> {
    if *(input as *const u64) != N as u64 {
        return Err(refuse(ERR_ACCOUNTS));
    }
    let Some((starts, _)) = walk::<N>(input) else {
        return Err(refuse(ERR_DUPLICATE));
    };
    let accounts = starts.map(|at| Account(input.add(at) as *mut Header));
    // The runtime puts the data's length just before it, and the program ID just after.
    let len = *(data.sub(8) as *const u64) as usize;
    let program = &*(data.add(len) as *const Address);
    let data = core::slice::from_raw_parts(data, len);
    Ok(Input { accounts, data, program })
}

/// `parse` in fewer instructions. It takes the accounts' addresses from the list that the
/// runtime puts after the program ID, so it only works where SIMD-0449 is active.
///
/// # Safety
/// As for `parse`, and the runtime has written that list.
#[inline(always)]
pub unsafe fn parse_listed<'a, const N: usize>(input: *mut u8, data: *const u8) -> Result<Input<'a, N>, u64> {
    if *(input as *const u64) != N as u64 {
        return Err(refuse(ERR_ACCOUNTS));
    }
    let len = *(data.sub(8) as *const u64) as usize;
    let program = data.add(len) as *const Address;
    // The list is aligned to eight bytes.
    let end = program.add(1) as *const u8;
    let list = end.add(end.align_offset(8));
    let Some(found) = listed::<N>(list, 0) else {
        return Err(refuse(ERR_DUPLICATE));
    };
    let accounts = found.map(|at| Account(at as *mut Header));
    Ok(Input { accounts, data: core::slice::from_raw_parts(data, len), program: &*program })
}
