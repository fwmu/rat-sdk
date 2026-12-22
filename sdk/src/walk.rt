//! Where each account starts in the runtime's input. `proofs/walk` proves this code
//! in Rattle, and `proofs/same.py` checks that the two are the same.

/// The runtime's input. In the proof this is a `&[u8]`.
pub type Raw = *const u8;

/// One of the two functions that read memory here. In the proof it is `input[at]`.
#[inline(always)]
fn byte(input: Raw, at: usize) -> u8 {
    unsafe { *input.add(at) }
}

/// The other one. In the proof it adds up the eight bytes, lowest first.
#[inline(always)]
fn word(input: Raw, at: usize) -> usize {
    unsafe { *(input.add(at) as *const u64) as usize }
}

/// The start of the account after the one at `at`: the header, the data rounded up to
/// eight bytes, room to grow and the rent epoch.
#[inline(always)]
fn next(input: Raw, at: usize) -> usize {
    let len = word(input, at + 80);
    at + 10336 + (len + 7) / 8 * 8
}

/// Where `N` accounts start, and where the instruction's data follows them.
/// `None` if one is a duplicate.
#[inline(always)]
pub fn walk<const N: usize>(input: Raw) -> Option<([usize; N], usize)> {
    let mut found = [0; N];
    let mut at = 8;
    let mut i = 0;
    while i < N {
        if byte(input, at) != 255 {
            return None;
        }
        found[i] = at;
        at = next(input, at);
        i += 1;
    }
    Some((found, at))
}

/// The addresses that the runtime lists for `N` accounts, read from `list`. A repeated
/// account is listed at the address of its first copy, so `None` unless each address is
/// higher than the one before it.
#[inline(always)]
pub fn listed<const N: usize>(input: Raw, list: usize) -> Option<[usize; N]> {
    let mut found = [0; N];
    let mut last = 0;
    let mut i = 0;
    while i < N {
        let at = word(input, list + 8 * i);
        if i > 0 && at <= last {
            return None;
        }
        found[i] = at;
        last = at;
        i += 1;
    }
    Some(found)
}
