//! Builds the runtime's input by hand and checks that `parse` reads back what went in.
use rat_sdk::{parse, parse_listed, Input, ERR_ACCOUNTS, ERR_DUPLICATE};

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn bytes<const N: usize>(&mut self) -> [u8; N] {
        core::array::from_fn(|_| self.next() as u8)
    }
    fn some(&mut self, most: u64) -> Vec<u8> {
        (0..self.next() % (most + 1)).map(|_| self.next() as u8).collect()
    }
}

struct Acc { flags: [bool; 3], key: [u8; 32], owner: [u8; 32], lamports: u64, data: Vec<u8> }

fn serialize(accounts: &[Acc], ix: &[u8], program: &[u8; 32]) -> Vec<u64> {
    let mut b = (accounts.len() as u64).to_le_bytes().to_vec();
    for a in accounts {
        b.push(0xff);
        b.extend(a.flags.map(u8::from));
        b.extend([0; 4]);
        b.extend(a.key);
        b.extend(a.owner);
        b.extend(a.lamports.to_le_bytes());
        b.extend((a.data.len() as u64).to_le_bytes());
        b.extend(&a.data);
        b.resize((b.len() + 10240).next_multiple_of(8), 0);
        b.extend(u64::MAX.to_le_bytes());
    }
    b.extend((ix.len() as u64).to_le_bytes());
    b.extend(ix);
    b.extend(program);
    // Miri then reports any read past the real end, up to the last word.
    b.resize(b.len().next_multiple_of(8), 0);
    b.chunks(8).map(|c| u64::from_ne_bytes(c.try_into().unwrap())).collect()
}

/// What the runtime passes as the second argument.
fn data_start(accounts: &[Acc]) -> usize {
    8 + accounts.iter().map(|a| 88 + (a.data.len() + 10240).next_multiple_of(8) + 8).sum::<usize>() + 8
}

/// Appends the list of addresses, as the runtime does. `from[i]` is the first copy of account `i`.
fn list(buffer: &mut Vec<u64>, end: usize, from: &[usize]) {
    buffer.truncate(end.div_ceil(8));
    let at = buffer.len();
    buffer.resize(at + from.len(), 0);
    let base = buffer.as_mut_ptr() as usize;
    for (i, f) in from.iter().enumerate() {
        buffer[at + i] = (base + f) as u64;
    }
}

fn starts(accounts: &[Acc]) -> Vec<usize> {
    (0..accounts.len()).map(|i| data_start(&accounts[..i]) - 8).collect()
}

fn round<const N: usize>(r: &mut Rng) {
    let accounts: [Acc; N] = core::array::from_fn(|_| Acc {
        flags: core::array::from_fn(|_| r.next() & 1 == 1),
        key: r.bytes(), owner: r.bytes(), lamports: r.next(), data: r.some(70),
    });
    let (ix, program) = (r.some(40), r.bytes());
    let mut buffer = serialize(&accounts, &ix, &program);
    let start = data_start(&accounts);
    list(&mut buffer, start + ix.len() + 32, &starts(&accounts));
    let before = buffer.clone();
    let input = buffer.as_mut_ptr() as *mut u8;
    check(unsafe { parse::<N>(input, input.add(start)) }.ok().unwrap(), &accounts, &ix, &program);
    buffer.copy_from_slice(&before);
    let input = buffer.as_mut_ptr() as *mut u8;
    check(unsafe { parse_listed::<N>(input, input.add(start)) }.ok().unwrap(), &accounts, &ix, &program);
}

fn check<const N: usize>(mut got: Input<N>, accounts: &[Acc; N], ix: &[u8], program: &[u8; 32]) {
    assert_eq!((got.data, got.program), (ix, program));
    // Write to every account first, so that any overlap shows up below.
    for (a, w) in got.accounts.iter_mut().zip(accounts) {
        assert_eq!([a.is_signer(), a.is_writable(), a.is_executable()], w.flags);
        assert_eq!((a.key(), a.owner(), a.lamports(), a.data()), (&w.key, &w.owner, w.lamports, &w.data[..]));
        a.set_lamports(!w.lamports);
        a.data_mut().iter_mut().for_each(|b| *b = !*b);
    }
    for (a, w) in got.accounts.iter().zip(accounts) {
        assert_eq!((a.key(), a.owner(), a.lamports()), (&w.key, &w.owner, !w.lamports));
        assert!(a.data().iter().zip(&w.data).all(|(x, y)| *x == !*y));
    }
    assert_eq!((got.data, got.program), (ix, program));
}

#[test]
fn reads_back_what_went_in() {
    let mut r = Rng(0x9e3779b97f4a7c15);
    for _ in 0..if cfg!(miri) { 4 } else { 5_000 } {
        round::<0>(&mut r);
        round::<1>(&mut r);
        round::<2>(&mut r);
        round::<3>(&mut r);
        round::<7>(&mut r);
    }
}

#[test]
fn refuses_other_counts_and_repeats() {
    let mut r = Rng(7);
    let two: Vec<Acc> = (0..2)
        .map(|_| Acc { flags: [true; 3], key: r.bytes(), owner: r.bytes(), lamports: 1, data: vec![1, 2, 3] })
        .collect();
    let mut b = serialize(&two, &[], &[0; 32]);
    let p = b.as_mut_ptr() as *mut u8;
    assert_eq!(unsafe { parse::<1>(p, p) }.err(), Some(ERR_ACCOUNTS));
    assert_eq!(unsafe { parse::<3>(p, p) }.err(), Some(ERR_ACCOUNTS));
    // A repeated account is 8 bytes that start with the first one's index.
    let second = 1 + (88 + 10240 + 8 + 8) / 8;
    b[second] = 0;
    assert_eq!(unsafe { parse::<2>(b.as_mut_ptr() as *mut u8, core::ptr::null()) }.err(), Some(ERR_DUPLICATE));
}

#[test]
fn listed_refuses_other_counts_and_repeats() {
    let mut r = Rng(9);
    let three: Vec<Acc> = (0..3)
        .map(|_| Acc { flags: [true; 3], key: r.bytes(), owner: r.bytes(), lamports: 1, data: vec![1, 2, 3] })
        .collect();
    let (at, s) = (data_start(&three), starts(&three));
    let mut b = serialize(&three, &[], &[0; 32]);
    // Which earlier account each of the three repeats, if any.
    for (from, ok) in [([0, 1, 2], true), ([0, 0, 2], false), ([0, 1, 0], false), ([0, 1, 1], false), ([0, 0, 0], false)] {
        list(&mut b, at + 32, &from.map(|i| s[i]));
        let p = b.as_mut_ptr() as *mut u8;
        unsafe {
            assert_eq!(parse_listed::<3>(p, p.add(at)).err(), if ok { None } else { Some(ERR_DUPLICATE) });
            assert_eq!(parse_listed::<2>(p, p.add(at)).err(), Some(ERR_ACCOUNTS));
            assert_eq!(parse_listed::<4>(p, p.add(at)).err(), Some(ERR_ACCOUNTS));
        }
    }
}

mod program {
    use rat_sdk::{instructions, refuse, state, state::State, Address, Args, Input, I64, U64};

    state! {
        /// Something to store.
        pub struct Note = 3 { owner: Address, count: U64, when: I64, tag: [u8; 3] }
    }
    state! {
        pub struct Other = 4 { owner: Address, count: U64, when: I64, tag: [u8; 3] }
    }
    instructions! {
        0 => write,
        1 => change,
        2 => delete,
        3 => as_other,
    }

    fn write(input: Input<2>) -> Result<(), u64> {
        let [user, mut note] = input.accounts;
        let mut args = Args::new(input.data);
        let (count, when, tag) = (args.u64()?, args.i64()?, *args.bytes()?);
        args.end()?;
        assert_eq!(Note::SPACE, 52);
        note.store(input.program, Note { owner: *user.key(), count: U64::new(count), when: I64::new(when), tag })
    }
    fn change(input: Input<2>) -> Result<(), u64> {
        let [user, mut note] = input.accounts;
        let n = note.load_mut::<Note>(input.program)?;
        if n.owner != *user.key() { return Err(refuse(10)); }
        n.count.set(n.count.get() + 1);
        n.when.set(-n.when.get());
        Ok(())
    }
    fn delete(input: Input<2>) -> Result<(), u64> {
        let [mut user, note] = input.accounts;
        note.load::<Note>(input.program)?;
        note.close(&mut user);
        Ok(())
    }
    fn as_other(input: Input<2>) -> Result<(), u64> {
        input.accounts[1].load::<Other>(input.program).map(|_| ())
    }
}

/// Runs `program` on these accounts, and puts what it changed back into them.
fn call(accounts: &mut [Acc], ix: &[u8], id: &[u8; 32]) -> u64 {
    let mut b = serialize(accounts, ix, id);
    let (at, s) = (data_start(accounts), starts(accounts));
    list(&mut b, at + ix.len() + 32, &s);
    let p = b.as_mut_ptr() as *mut u8;
    let done = unsafe { program::entrypoint(p, p.add(at)) };
    let bytes: Vec<u8> = b.iter().flat_map(|w| w.to_ne_bytes()).collect();
    for (a, s) in accounts.iter_mut().zip(s) {
        let len = u64::from_le_bytes(bytes[s + 80..s + 88].try_into().unwrap()) as usize;
        a.owner = bytes[s + 40..s + 72].try_into().unwrap();
        a.lamports = u64::from_le_bytes(bytes[s + 72..s + 80].try_into().unwrap());
        a.data = bytes[s + 88..s + 88 + len].to_vec();
    }
    done
}

#[test]
fn stores_loads_and_closes() {
    let id = [9; 32];
    let new = |key: u8, owner, space| Acc { flags: [true; 3], key: [key; 32], owner, lamports: 50, data: vec![0; space] };
    let write = [&[0][..], &41u64.to_le_bytes(), &(-5i64).to_le_bytes(), b"abc"].concat();
    let mut a = [new(1, [0; 32], 0), new(2, id, 52)];

    assert_eq!(call(&mut a, &[], &id), rat_sdk::ERR_DATA);
    assert_eq!(call(&mut a, &[9], &id), rat_sdk::ERR_DATA);
    // Miri is slow, so there it tries fewer lengths.
    for n in (1..write.len()).step_by(if cfg!(miri) { 9 } else { 1 }) {
        assert_eq!(call(&mut a, &write[..n], &id), rat_sdk::ERR_DATA);
    }
    assert_eq!(call(&mut a, &[&write[..], &[0]].concat(), &id), rat_sdk::ERR_DATA);
    assert_eq!(call(&mut a, &[1], &id), rat_sdk::ERR_STATE, "it's still empty");
    assert_eq!(a[1].data, [0; 52]);

    assert_eq!(call(&mut a, &write, &id), 0);
    assert_eq!(a[1].data, [&[3][..], &[1; 32], &write[1..]].concat());
    assert_eq!(call(&mut a, &write, &id), rat_sdk::ERR_STATE, "it's already set up");
    assert_eq!(call(&mut a, &[1], &id), 0);
    assert_eq!((&a[1].data[33..41], &a[1].data[41..49]), (&42u64.to_le_bytes()[..], &5i64.to_le_bytes()[..]));
    assert_eq!(call(&mut a, &[3], &id), rat_sdk::ERR_STATE, "another kind of the same size");
    assert_eq!(call(&mut a, &[1], &[8; 32]), rat_sdk::ERR_OWNER);

    for space in [0, 1, 51, 53] {
        assert_eq!(call(&mut [new(1, id, 0), new(2, id, space)], &write, &id), rat_sdk::ERR_STATE);
    }
    assert_eq!(call(&mut a, &[2], &id), 0);
    assert_eq!((a[0].lamports, a[1].lamports, a[1].owner, a[1].data.len()), (100, 0, [0; 32], 0));
    assert_eq!(call(&mut a, &[1], &id), rat_sdk::ERR_OWNER, "it's gone");
}
