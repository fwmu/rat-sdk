//! The only module that reads the runtime's input buffer.
use crate::{Address, ERR_ACCOUNTS, ERR_DUPLICATE};
use core::mem::MaybeUninit;

/// Bytes the runtime reserves after each account's data.
const GROWTH: usize = 10 * 1024;
const NOT_DUPLICATE: u8 = 0xff;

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
/// requires: input points to `serialize(accounts, data, program)`
/// ensures:  Ok(r) => r is exactly those accounts, in order and all distinct
#[inline(always)]
pub unsafe fn parse<'a, const N: usize>(input: *mut u8) -> Result<Input<'a, N>, u64> {
    if *(input as *const u64) != N as u64 {
        return Err(ERR_ACCOUNTS);
    }
    let mut at = input.add(8);
    let mut accounts = [const { MaybeUninit::<Account>::uninit() }; N];
    let mut i = 0;
    while i < N {
        let header = at as *mut Header;
        if (*header).marker != NOT_DUPLICATE {
            return Err(ERR_DUPLICATE);
        }
        accounts.get_unchecked_mut(i).write(Account(header));
        // The input is 8-aligned, so rounding the length up is enough.
        let len = ((*header).data_len as usize + 7) & !7;
        // Header, data, room to grow, then the rent epoch.
        at = at.add(88 + GROWTH + 8 + len);
        i += 1;
    }
    let len = *(at as *const u64) as usize;
    let data = core::slice::from_raw_parts(at.add(8), len);
    let program = &*(at.add(8 + len) as *const Address);
    let accounts = core::ptr::read(accounts.as_ptr() as *const [Account; N]);
    Ok(Input { accounts, data, program })
}
