//! The escrow, with the real SPL Token program, against its own set of attacks. Then `probe`,
//! which calls the rest of the library.
use litesvm::LiteSVM;
use solana_account::Account;
use solana_clock::Clock;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_pubkey::Pubkey;
use solana_signer::Signer;
use solana_transaction::Transaction;

pub(crate) const TOKEN: Pubkey = Pubkey::from_str_const("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN_2022: Pubkey = Pubkey::from_str_const("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const ASSOCIATED: Pubkey = Pubkey::from_str_const("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
pub(crate) const SYSTEM: Pubkey = Pubkey::new_from_array([0; 32]);
pub(crate) const NOW: i64 = 1_800_000_000;

pub(crate) type Out = Result<u64, String>;
pub(crate) struct Env { pub(crate) svm: LiteSVM, pub(crate) id: Pubkey, payer: Keypair, logs: Vec<String> }

pub(crate) fn w(at: Pubkey) -> AccountMeta { AccountMeta::new(at, false) }
pub(crate) fn r(at: Pubkey) -> AccountMeta { AccountMeta::new_readonly(at, false) }
pub(crate) fn s(at: &Keypair) -> AccountMeta { AccountMeta::new(at.pubkey(), true) }
pub(crate) fn custom(n: u32) -> Out { Err(format!("InstructionError(0, Custom({n}))")) }

impl Env {
    pub(crate) fn new(so: &str) -> Env {
        let mut svm = LiteSVM::new();
        let id = Pubkey::new_unique();
        svm.add_program(id, &std::fs::read(so).expect(so)).unwrap();
        let payer = Keypair::new();
        svm.airdrop(&payer.pubkey(), 100_000_000_000).unwrap();
        let mut e = Env { svm, id, payer, logs: vec![] };
        e.time(NOW);
        e
    }
    pub(crate) fn time(&mut self, to: i64) {
        let mut c = self.svm.get_sysvar::<Clock>();
        c.unix_timestamp = to;
        self.svm.set_sysvar(&c);
    }
    pub(crate) fn put(&mut self, at: Pubkey, data: Vec<u8>, owner: Pubkey) {
        self.svm.set_account(at, Account { lamports: 3_000_000, data, owner, executable: false, rent_epoch: u64::MAX }).unwrap();
    }
    pub(crate) fn mint(&mut self) -> Pubkey {
        let (at, mut d) = (Pubkey::new_unique(), vec![0; 82]);
        d[36..44].copy_from_slice(&1_000_000u64.to_le_bytes());
        d[44] = 6;
        d[45] = 1;
        self.put(at, d, TOKEN);
        at
    }
    pub(crate) fn tokens(&mut self, mint: Pubkey, owner: Pubkey, amount: u64) -> Pubkey {
        let (at, mut d) = (Pubkey::new_unique(), vec![0; 165]);
        d[..32].copy_from_slice(mint.as_ref());
        d[32..64].copy_from_slice(owner.as_ref());
        d[64..72].copy_from_slice(&amount.to_le_bytes());
        d[108] = 1;
        self.put(at, d, TOKEN);
        at
    }
    pub(crate) fn wallet(&mut self) -> Keypair {
        let k = Keypair::new();
        self.svm.airdrop(&k.pubkey(), 1_000_000_000).unwrap();
        k
    }
    pub(crate) fn send(&mut self, accounts: Vec<AccountMeta>, data: Vec<u8>, by: &[&Keypair]) -> Out {
        self.call(self.id, accounts, data, by)
    }
    fn call(&mut self, program_id: Pubkey, accounts: Vec<AccountMeta>, data: Vec<u8>, by: &[&Keypair]) -> Out {
        self.svm.expire_blockhash();
        let m = Message::new(&[Instruction { program_id, accounts, data }], Some(&self.payer.pubkey()));
        let keys: Vec<&Keypair> = std::iter::once(&self.payer).chain(by.iter().copied()).collect();
        let done = self.svm.send_transaction(Transaction::new(&keys, m, self.svm.latest_blockhash()));
        match done {
            Ok(m) => { self.logs = m.logs; Ok(m.compute_units_consumed) }
            Err(f) => Err(format!("{:?}", f.err)),
        }
    }
    pub(crate) fn held(&self, at: Pubkey) -> u64 {
        self.svm.get_account(&at).filter(|a| a.data.len() == 165).map_or(0, |a| u64::from_le_bytes(a.data[64..72].try_into().unwrap()))
    }
    pub(crate) fn lamports(&self, at: Pubkey) -> u64 { self.svm.get_balance(&at).unwrap_or(0) }
}

/// A maker with 1,000 of coin `a` who wants `b`, and a taker with 1,000 of `b`.
struct Deal { maker: Keypair, taker: Keypair, a: Pubkey, b: Pubkey, maker_a: Pubkey, maker_b: Pubkey, taker_a: Pubkey, taker_b: Pubkey,
    offer: Pubkey, vault: Pubkey, bumps: [u8; 2] }

impl Deal {
    fn new(e: &mut Env) -> Deal {
        let (maker, taker, a, b) = (e.wallet(), e.wallet(), e.mint(), e.mint());
        let (m, t) = (maker.pubkey(), taker.pubkey());
        let (offer, x) = Pubkey::find_program_address(&[b"offer", m.as_ref(), &7u64.to_le_bytes()], &e.id);
        let (vault, y) = Pubkey::find_program_address(&[b"vault", offer.as_ref()], &e.id);
        Deal { maker_a: e.tokens(a, m, 1_000), maker_b: e.tokens(b, m, 0), taker_a: e.tokens(a, t, 0), taker_b: e.tokens(b, t, 1_000),
            maker, taker, a, b, offer, vault, bumps: [x, y] }
    }
    fn data(&self, give: u64, price: u64, until: i64) -> Vec<u8> {
        [&[0, self.bumps[0], self.bumps[1]][..], &7u64.to_le_bytes(), &give.to_le_bytes(), &price.to_le_bytes(), self.b.as_ref(), &until.to_le_bytes()].concat()
    }
    fn make_metas(&self) -> Vec<AccountMeta> {
        vec![s(&self.maker), w(self.offer), w(self.vault), w(self.maker_a), r(self.a), r(TOKEN), r(SYSTEM)]
    }
    fn make(&self, e: &mut Env, give: u64, price: u64) -> Out {
        e.send(self.make_metas(), self.data(give, price, NOW + 60), &[&self.maker])
    }
    fn take_metas(&self) -> Vec<AccountMeta> {
        vec![s(&self.taker), w(self.maker.pubkey()), w(self.offer), w(self.vault), w(self.taker_a), w(self.taker_b), w(self.maker_b), r(TOKEN)]
    }
    fn take(&self, e: &mut Env, most: u64, least: u64) -> Out { e.send(self.take_metas(), take(most, least), &[&self.taker]) }
    fn cancel(&self, e: &mut Env) -> Out {
        e.send(vec![s(&self.maker), w(self.offer), w(self.vault), w(self.maker_a), r(TOKEN)], vec![2], &[&self.maker])
    }
    /// The two people's coins, and what the vault holds.
    fn all(&self, e: &Env) -> [u64; 5] { [self.maker_a, self.maker_b, self.taker_a, self.taker_b, self.vault].map(|k| e.held(k)) }
}
fn take(most: u64, least: u64) -> Vec<u8> { [&[1][..], &most.to_le_bytes(), &least.to_le_bytes()].concat() }

pub fn run(escrow: &str, probe: &str) {
    let mut e = Env::new(escrow);
    let d = Deal::new(&mut e);
    let before = e.lamports(d.maker.pubkey());
    let made = d.make(&mut e, 600, 250).unwrap();
    assert_eq!(d.all(&e), [400, 0, 0, 1_000, 600]);
    for at in [d.offer, d.vault] {
        let a = e.svm.get_account(&at).unwrap();
        assert_eq!(a.lamports, e.svm.minimum_balance_for_rent_exemption(a.data.len()), "the rent isn't exact");
    }
    let taken = d.take(&mut e, 250, 600).unwrap();
    assert_eq!(d.all(&e), [400, 250, 600, 750, 0]);
    let gone = |e: &Env, d: &Deal| [d.offer, d.vault].iter().all(|k| e.svm.get_account(k).is_none_or(|a| a.lamports == 0 && a.data.is_empty()));
    assert!(gone(&e, &d));
    assert_eq!(e.lamports(d.maker.pubkey()), before, "the maker gets all the rent back");
    d.make(&mut e, 100, 1).unwrap();
    let cancelled = d.cancel(&mut e).unwrap();
    assert_eq!(d.all(&e), [400, 250, 600, 750, 0]);
    assert!(gone(&e, &d));
    assert_eq!(e.lamports(d.maker.pubkey()), before);
    println!("escrow: make {made}, take {taken}, cancel {cancelled} compute units, {} bytes", std::fs::metadata(escrow).unwrap().len());

    let mut n = 0;
    let mut refused = |what: &str, got: Out, want: Out| { assert_eq!(got, want, "{what}"); n += 1; println!("  x {what}: refused"); };
    let some = |got: Out| if got.is_err() { custom(0) } else { got };
    refused("take an offer that is gone", d.take(&mut e, 250, 0), custom(3));
    refused("offer nothing", d.make(&mut e, 0, 1), custom(12));
    refused("offer more than they have", some(d.make(&mut e, 401, 1)), custom(0));
    let mut m = d.make_metas();
    m[0] = w(d.maker.pubkey());
    refused("make an offer for someone else", e.send(m, d.data(1, 1, NOW), &[]), custom(10));
    let mut m = d.make_metas();
    m[2] = w(Pubkey::new_unique());
    refused("a vault at another address", some(e.send(m, d.data(1, 1, NOW), &[&d.maker])), custom(0));
    let mut long = d.data(1, 1, NOW);
    long.push(0);
    refused("data that is too long", e.send(d.make_metas(), long, &[&d.maker]), custom(5));
    refused("no data", e.send(d.make_metas(), vec![], &[&d.maker]), custom(5));
    refused("an unknown instruction", e.send(d.make_metas(), vec![3], &[&d.maker]), custom(5));

    d.make(&mut e, 300, 100).unwrap();
    let start = d.all(&e);
    refused("make the same offer twice", some(d.make(&mut e, 1, 1)), custom(0));
    refused("a price above what the taker agreed to", d.take(&mut e, 99, 0), custom(14));
    refused("less than the taker agreed to", d.take(&mut e, 100, 301), custom(14));
    refused("short data", e.send(d.take_metas(), vec![1, 0], &[&d.taker]), custom(5));
    // Each entry is an attack on `take`: which account to change, to what, and the error.
    let own = e.tokens(d.b, d.taker.pubkey(), 0);
    let wrong_coin = e.tokens(d.a, d.maker.pubkey(), 0);
    let thief = e.wallet();
    let other_vault = e.tokens(d.a, d.offer, 5);
    let real = e.svm.get_account(&d.offer).unwrap();
    let (copy, foreign, vault_like) = (Pubkey::new_unique(), Pubkey::new_unique(), Pubkey::new_unique());
    e.put(foreign, real.data.clone(), Pubkey::new_unique());
    e.put(copy, vec![0; real.data.len()], e.id);
    e.put(vault_like, vec![1; real.data.len() + 1], e.id);
    for (what, at, to, code) in [
        ("pay yourself", 6, own, 11),
        ("pay in the wrong coin", 6, wrong_coin, 11),
        ("pay into something that isn't a token account", 6, thief.pubkey(), 6),
        ("send the maker's rent to a thief", 1, thief.pubkey(), 11),
        ("another vault", 3, other_vault, 11),
        ("a fake offer that another program owns", 2, foreign, 3),
        ("an empty account as the offer", 2, copy, 4),
        ("an account of another size as the offer", 2, vault_like, 4),
        ("the same account twice", 6, d.taker_b, 2),
    ] {
        let mut m = d.take_metas();
        m[at] = w(to);
        refused(what, e.send(m, take(100, 300), &[&d.taker]), custom(code));
    }
    let mut m = d.take_metas();
    m[0] = w(d.taker.pubkey());
    refused("pay with someone else's tokens", e.send(m, take(100, 300), &[]), custom(10));
    let mut m = d.take_metas();
    m[0] = s(&thief);
    refused("pay with tokens that aren't the signer's", some(e.send(m, take(100, 300), &[&thief])), custom(0));
    let cancel = |by: AccountMeta| vec![by, w(d.offer), w(d.vault), w(d.maker_a), r(TOKEN)];
    refused("a thief cancels", e.send(cancel(s(&thief)), vec![2], &[&thief]), custom(11));
    refused("cancel without the maker's signature", e.send(cancel(w(d.maker.pubkey())), vec![2], &[]), custom(10));
    e.time(NOW + 61);
    refused("take it after its time is up", d.take(&mut e, 100, 300), custom(13));
    assert_eq!(d.all(&e), start, "a refused call moved something");
    e.time(NOW + 60);
    // Someone sends the vault more tokens, which must not lock it.
    let mut v = e.svm.get_account(&d.vault).unwrap();
    v.data[64..72].copy_from_slice(&307u64.to_le_bytes());
    e.svm.set_account(d.vault, v).unwrap();
    d.take(&mut e, 100, 300).unwrap();
    assert_eq!(d.all(&e), [100, 350, 907, 650, 0]);
    assert!(gone(&e, &d));
    println!("  {n} attacks refused, and tokens sent to the vault don't lock it");
    parts(probe);
    both_programs(probe);
}

fn number(b: &[u8]) -> u64 { u64::from_le_bytes(b.try_into().unwrap()) }

/// The parts of the last event in the log.
fn event(e: &Env) -> Vec<Vec<u8>> {
    let line = e.logs.iter().rev().find_map(|l| l.strip_prefix("Program data: ")).unwrap();
    line.split(' ').map(|part| {
        let (mut out, mut bits, mut n) = (vec![], 0u32, 0);
        for c in part.bytes().filter(|c| *c != b'=') {
            let v = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".iter().position(|x| *x == c).unwrap();
            bits = bits << 6 | v as u32;
            n += 6;
            if n >= 8 { n -= 8; out.push((bits >> n) as u8); }
        }
        out
    }).collect()
}

fn parts(so: &str) {
    let mut e = Env::new(so);
    let user = e.wallet();
    for space in [0u64, 1, 165, 10_000_000] {
        e.send(vec![s(&user)], [&[0][..], &space.to_le_bytes()].concat(), &[&user]).unwrap();
        let (v, c) = (event(&e), e.svm.get_sysvar::<Clock>());
        assert_eq!((number(&v[0]), number(&v[1]) as i64, number(&v[2])), (c.slot, NOW, c.epoch));
        assert_eq!(number(&v[3]), e.svm.minimum_balance_for_rent_exemption(space as usize));
    }
    assert!(e.logs.iter().any(|l| l == "Program log: clock and rent"));
    assert!(e.send(vec![s(&user)], [&[0][..], &u64::MAX.to_le_bytes()].concat(), &[&user]) == custom(7));

    let (at, bump) = Pubkey::find_program_address(&[b"counter", user.pubkey().as_ref()], &e.id);
    e.send(vec![s(&user)], vec![1], &[&user]).unwrap();
    assert_eq!(event(&e), [at.to_bytes().to_vec(), vec![bump]]);

    let [derive, hash] = [8, 9].map(|tag| e.send(vec![s(&user)], vec![tag, bump], &[&user]).unwrap());
    assert!(hash * 5 < derive);

    let open = |at| vec![s(&user), w(at), r(SYSTEM)];
    let both = |at| vec![s(&user), w(at)];
    e.send(open(at), vec![2, bump], &[&user]).unwrap();
    assert_eq!(e.send(open(at), vec![2, bump], &[&user]), custom(4), "set up twice");
    for _ in 0..3 { e.send(both(at), vec![3], &[&user]).unwrap(); }
    let data = e.svm.get_account(&at).unwrap().data;
    assert_eq!((data[0], &data[1..33], number(&data[33..])), (7, user.pubkey().as_ref(), 8));
    assert_eq!(e.send(both(at), vec![4], &[&user]), custom(4), "read as another kind");
    let thief = e.wallet();
    assert_eq!(e.send(vec![s(&thief), w(at)], vec![5], &[&thief]), custom(22));
    let (had, rent) = (e.lamports(user.pubkey()), e.lamports(at));
    e.send(both(at), vec![5], &[&user]).unwrap();
    assert_eq!(e.lamports(user.pubkey()), had + rent);
    assert!(e.svm.get_account(&at).is_none_or(|a| a.data.is_empty() && a.owner == SYSTEM));
    e.send(open(at), vec![2, bump], &[&user]).unwrap();

    let mint = e.mint();
    let owner = Pubkey::new_unique();
    let (own, _) = Pubkey::find_program_address(&[owner.as_ref(), TOKEN.as_ref(), mint.as_ref()], &ASSOCIATED);
    let metas = |token| vec![s(&user), w(own), r(owner), r(mint), r(SYSTEM), r(token), r(ASSOCIATED)];
    assert_eq!(e.send(metas(Pubkey::new_unique()), vec![6], &[&user]), custom(6));
    e.send(metas(TOKEN), vec![6], &[&user]).unwrap();
    e.send(metas(TOKEN), vec![6], &[&user]).unwrap();
    let from = e.tokens(mint, user.pubkey(), 100);
    e.send(vec![w(from), w(mint), s(&user), r(TOKEN)], vec![7], &[&user]).unwrap();
    assert_eq!(e.held(from), 60);
    println!("probe: `derive` {derive} and `hash` {hash} compute units");
    println!("probe: clock, rent, logs, addresses, stored state, closing, associated accounts and burning all match");
}

/// A new coin that `maker` controls, which the real token program sets up. Each entry of
/// `extensions` is its size, then the instruction that starts it.
fn coin_of(e: &mut Env, program: Pubkey, maker: Pubkey, extensions: &[(usize, Vec<u8>)]) -> Pubkey {
    let at = Pubkey::new_unique();
    let len = if extensions.is_empty() { 82 } else { 166 + extensions.iter().map(|(n, _)| 4 + n).sum::<usize>() };
    e.put(at, vec![0; len], program);
    let mut a = e.svm.get_account(&at).unwrap();
    a.lamports = 1_000_000_000;
    e.svm.set_account(at, a).unwrap();
    for (_, start) in extensions { e.call(program, vec![w(at)], start.clone(), &[]).unwrap(); }
    e.call(program, vec![w(at)], [&[20, 6][..], maker.as_ref(), &[1], maker.as_ref()].concat(), &[]).unwrap();
    at
}

/// `tokens`, with coins of both token programs and with each extension.
fn both_programs(so: &str) {
    let mut e = Env::new(so);
    let maker = e.wallet();
    let k = maker.pubkey();
    let (holder, holder_bump) = Pubkey::find_program_address(&[b"holder"], &e.id);
    let key = k.to_bytes();
    let pointer = |tag: u8| (64, [&[tag, 0][..], &key, &key].concat());
    let some = [&[1][..], &key].concat();
    // An account for `mint` that `owner` controls, made by the real program with all that the coin needs.
    let account = |e: &mut Env, program: Pubkey, mint: Pubkey, owner: Pubkey| {
        let (at, _) = Pubkey::find_program_address(&[owner.as_ref(), program.as_ref(), mint.as_ref()], &ASSOCIATED);
        let payer = e.payer.pubkey();
        e.call(ASSOCIATED, vec![AccountMeta::new(payer, true), w(at), r(owner), r(mint), r(SYSTEM), r(program)], vec![1], &[]).unwrap();
        at
    };
    let amount = |e: &Env, at: Pubkey| number(&e.svm.get_account(&at).unwrap().data[64..72]);
    let go = |e: &mut Env, program: Pubkey, mint: Pubkey, token: Pubkey| {
        let (from, to) = (account(e, program, mint, k), account(e, program, mint, Pubkey::new_unique()));
        e.call(program, vec![w(mint), w(from), s(&maker)], [&[7][..], &100u64.to_le_bytes()].concat(), &[&maker]).unwrap();
        let (vault, bump) = Pubkey::find_program_address(&[b"vault", mint.as_ref()], &e.id);
        let metas = vec![w(from), w(mint), w(to), s(&maker), w(vault), r(holder), r(token), r(SYSTEM)];
        let done = e.send(metas, vec![10, bump, holder_bump], &[&maker]);
        if done.is_ok() { assert_eq!([from, vault, to].map(|at| amount(e, at)), [70, 20, 10]); }
        done
    };

    let mut units = vec![];
    for (what, program, extensions) in [
        ("SPL Token", TOKEN, vec![]),
        ("Token-2022", TOKEN_2022, vec![]),
        ("Token-2022 with a metadata pointer", TOKEN_2022, vec![pointer(39)]),
        ("Token-2022 with all three pointers", TOKEN_2022, vec![pointer(39), pointer(40), pointer(41)]),
    ] {
        let mint = coin_of(&mut e, program, k, &extensions);
        if extensions.len() == 1 {
            // The metadata itself, whose size depends on the name.
            let mut data = vec![210, 225, 30, 162, 88, 184, 77, 141];
            for text in ["Rat", "RAT", "https://example.com/rat.json"] {
                data.extend((text.len() as u32).to_le_bytes());
                data.extend(text.as_bytes());
            }
            e.call(program, vec![w(mint), r(k), r(mint), s(&maker)], data, &[&maker]).unwrap();
            assert_eq!(e.svm.get_account(&mint).unwrap().data[234], 19);
        }
        units.push(go(&mut e, program, mint, program).expect(what));
        println!("  {what}: moves exactly what it's told");
    }

    let mut n = 0;
    let zero = [0u8; 32];
    let fee = (108, [&[26, 0][..], &some, &some, &100u16.to_le_bytes(), &u64::MAX.to_le_bytes()].concat());
    for (what, extensions) in [
        ("a transfer fee", vec![fee.clone()]),
        ("a transfer fee behind a metadata pointer", vec![pointer(39), fee]),
        ("a maker who can close the mint", vec![(32, [&[25][..], &some].concat())]),
        ("confidential transfers", vec![(65, [&[27, 0][..], &key, &[1], &zero].concat())]),
        ("tokens that can't be moved", vec![(0, vec![32])]),
        ("accounts that start frozen", vec![(1, vec![28, 0, 2])]),
        ("interest", vec![(52, [&[33, 0][..], &key, &500i16.to_le_bytes()].concat())]),
        ("someone who can take anyone's tokens", vec![(32, [&[35][..], &key].concat())]),
        ("a program that runs on each transfer", vec![(64, [&[36, 0][..], &key, &key].concat())]),
        ("a scaled balance", vec![(56, [&[43, 0][..], &key, &2f64.to_le_bytes()].concat())]),
        ("a pause button", vec![(33, [&[44, 0][..], &key].concat())]),
    ] {
        let mint = coin_of(&mut e, TOKEN_2022, k, &extensions);
        assert_eq!(e.send(vec![r(mint), r(TOKEN_2022)], vec![12], &[]), custom(9), "{what}");
        n += 1;
        println!("  x a coin with {what}: refused");
    }
    let mint = coin_of(&mut e, TOKEN_2022, k, &[pointer(39)]);
    let real = e.svm.get_account(&mint).unwrap().data;
    let mut fake = |what: &str, change: &dyn Fn(&mut Vec<u8>), owner: Pubkey, token: Pubkey, code: u32| {
        let (at, mut data) = (Pubkey::new_unique(), real.clone());
        change(&mut data);
        e.put(at, data, owner);
        assert_eq!(e.send(vec![r(at), r(token)], vec![12], &[]), custom(code), "{what}");
        n += 1;
        println!("  x {what}: refused");
    };
    let none = |_: &mut Vec<u8>| ();
    fake("an extension that doesn't exist yet", &|d| d[166] = 99, TOKEN_2022, TOKEN_2022, 9);
    fake("a kind above 255", &|d| d[167] = 1, TOKEN_2022, TOKEN_2022, 9);
    fake("a mint that another program owns", &none, Pubkey::new_unique(), TOKEN_2022, 6);
    fake("a Token-2022 mint with SPL Token", &none, TOKEN_2022, TOKEN, 6);
    fake("a program that isn't a token program", &none, TOKEN_2022, Pubkey::new_unique(), 6);
    fake("a token account as the mint", &|d| d[165] = 2, TOKEN_2022, TOKEN_2022, 6);
    fake("a mint that isn't set up", &|d| d[45] = 0, TOKEN_2022, TOKEN_2022, 6);
    fake("a multisig as the mint", &|d| d.resize(355, 0), TOKEN_2022, TOKEN_2022, 6);
    // With a fee, `transfer` must refuse too, not only `coin`.
    let mint = coin_of(&mut e, TOKEN_2022, k, &[(32, [&[35][..], &key].concat())]);
    assert_eq!(go(&mut e, TOKEN_2022, mint, TOKEN_2022), custom(9));

    for program in [TOKEN, TOKEN_2022] {
        let (mint, to) = (Keypair::new(), Pubkey::new_unique());
        let (own, _) = Pubkey::find_program_address(&[k.as_ref(), program.as_ref(), mint.pubkey().as_ref()], &ASSOCIATED);
        let payer = e.wallet();
        let metas = vec![s(&payer), s(&maker), s(&mint), w(own), r(SYSTEM), r(program), r(ASSOCIATED), w(to)];
        e.send(metas, vec![11], &[&payer, &maker, &mint]).unwrap();
        // Token-2022 adds a mark to accounts at this address, which makes them five bytes longer.
        let len = if program == TOKEN { 165 } else { 170 };
        assert_eq!(e.lamports(to), e.svm.minimum_balance_for_rent_exemption(len));
        assert!(e.svm.get_account(&own).is_none());
    }
    println!("tokens: both programs work, {n} coins and fakes refused, {units:?} compute units");
}
