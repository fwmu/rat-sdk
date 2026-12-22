// The vault's money rules, shared by both programs. This is what gets proven.
pub const STATE: usize = 40; // owner: 32 bytes, balance: u64

/// ensures: Some(b) <=> balance + amount fits, and b = balance + amount
#[inline(always)]
pub fn after_deposit(balance: u64, amount: u64) -> Option<u64> {
    if amount <= u64::MAX - balance { Some(balance + amount) } else { None }
}

/// ensures: Some(b) <=> amount <= balance, and b + amount = balance
#[inline(always)]
pub fn after_withdraw(balance: u64, amount: u64) -> Option<u64> {
    if amount <= balance { Some(balance - amount) } else { None }
}

#[inline(always)]
pub fn balance(state: &[u8; STATE]) -> u64 {
    u64::from_le_bytes([state[32], state[33], state[34], state[35], state[36], state[37], state[38], state[39]])
}

/// Whether nobody has opened this vault yet.
#[inline(always)]
pub fn is_empty(state: &[u8; STATE]) -> bool {
    let word = |i: usize| unsafe { (state.as_ptr() as *const u64).add(i).read_unaligned() };
    word(0) | word(1) | word(2) | word(3) | word(4) == 0
}

pub const BAD_DATA: u64 = 10;
pub const NOT_SIGNED: u64 = 11;
pub const NOT_OURS: u64 = 12;
pub const WRONG_OWNER: u64 = 13;
pub const TOO_MUCH: u64 = 14;
pub const ALREADY_SET: u64 = 15;
