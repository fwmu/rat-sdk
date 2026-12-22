//! The launchpad in each framework, with the real SPL Token program, against the same attacks
//! and the same random trades. Writes `launchpad.json`, which the website shows.
use litesvm::LiteSVM;
use solana_account::Account;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_pubkey::Pubkey;
use solana_signer::Signer;
use solana_transaction::Transaction;

#[path = "../../launchpad/curve.rt"]
mod curve;
use curve::*;

const ID: Pubkey = Pubkey::from_str_const("33333333333333333333333333333333333333333333");
const TOKEN: Pubkey = Pubkey::from_str_const("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const RICH: u64 = 1_000_000_000_000;

type Out = Result<u64, String>;

struct Env { svm: LiteSVM, anchor: bool, payer: Keypair }

struct Coin { mint: Keypair, curve: Pubkey, vault: Pubkey, bumps: [u8; 2] }

/// What a trade is sent with. The attacks change one of these at a time.
#[derive(Clone)]
struct With { fees: Pubkey, curve: Pubkey, vault: Pubkey, tokens: Pubkey, signed: bool }

impl Env {
    fn new(so: &str, anchor: bool) -> Env {
        let mut svm = LiteSVM::new();
        svm.add_program(ID, &std::fs::read(so).expect(so)).unwrap();
        let payer = Keypair::new();
        svm.airdrop(&payer.pubkey(), RICH).unwrap();
        svm.airdrop(&Pubkey::new_from_array(FEES), 1_000_000_000).unwrap();
        Env { svm, anchor, payer }
    }
    fn user(&mut self) -> Keypair {
        let k = Keypair::new();
        self.svm.airdrop(&k.pubkey(), RICH).unwrap();
        k
    }
    /// An empty token account for this coin.
    fn tokens(&mut self, owner: Pubkey, mint: Pubkey) -> Pubkey {
        let mut data = vec![0; 165];
        data[..32].copy_from_slice(mint.as_ref());
        data[32..64].copy_from_slice(owner.as_ref());
        data[108] = 1;
        let at = Pubkey::new_unique();
        self.svm.set_account(at, Account { lamports: 3_000_000, data, owner: TOKEN, executable: false, rent_epoch: u64::MAX }).unwrap();
        at
    }
    fn send(&mut self, accounts: Vec<AccountMeta>, data: Vec<u8>, signers: &[&Keypair]) -> Out {
        self.svm.expire_blockhash();
        let m = Message::new(&[Instruction { program_id: ID, accounts, data }], Some(&self.payer.pubkey()));
        let signers = [&[&self.payer][..], signers].concat();
        let tx = Transaction::new(&signers, m, self.svm.latest_blockhash());
        self.svm.send_transaction(tx).map(|m| m.compute_units_consumed).map_err(|f| format!("{:?}", f.err))
    }
    fn create(&mut self, by: &Keypair, c: &Coin) -> Out { self.create_with(by, c, c.curve, c.vault, [true, true]) }
    fn create_with(&mut self, by: &Keypair, c: &Coin, curve: Pubkey, vault: Pubkey, signed: [bool; 2]) -> Out {
        let accounts = vec![AccountMeta::new(by.pubkey(), signed[0]), AccountMeta::new(c.mint.pubkey(), signed[1]), AccountMeta::new(curve, false),
            AccountMeta::new(vault, false), AccountMeta::new_readonly(TOKEN, false), AccountMeta::new_readonly(Pubkey::default(), false)];
        let mut data = vec![0];
        if !self.anchor {
            data.extend(c.bumps);
            for space in [82, 113, 165] { data.extend(self.svm.minimum_balance_for_rent_exemption(space).to_le_bytes()); }
        }
        let signers: Vec<_> = [by, &c.mint].into_iter().zip(signed).filter(|s| s.1).map(|s| s.0).collect();
        self.send(accounts, data, &signers)
    }
    fn trade(&mut self, by: &Keypair, w: &With, data: Vec<u8>) -> Out {
        let accounts = vec![AccountMeta::new(by.pubkey(), w.signed), AccountMeta::new(w.fees, false), AccountMeta::new(w.curve, false),
            AccountMeta::new(w.vault, false), AccountMeta::new(w.tokens, false), AccountMeta::new_readonly(TOKEN, false), AccountMeta::new_readonly(Pubkey::default(), false)];
        let signers = [by];
        self.send(accounts, data, &signers[..w.signed as usize])
    }
    fn held(&self, at: Pubkey) -> u64 {
        u64::from_le_bytes(self.svm.get_account(&at).unwrap().data[64..72].try_into().unwrap())
    }
    fn lamports(&self, at: Pubkey) -> u64 { self.svm.get_account(&at).map_or(0, |a| a.lamports) }
    /// The curve's `sol` and `tokens`.
    fn price(&self, c: &Coin) -> (u64, u64) {
        let data = self.svm.get_account(&c.curve).unwrap().data;
        let at = |i: usize| u64::from_le_bytes(data[i..i + 8].try_into().unwrap());
        let start = self.anchor as usize; // Its discriminator comes first.
        (at(start), at(start + 8))
    }
    /// The curve can pay everyone back, and its record matches what it really holds.
    fn check(&self, c: &Coin) {
        let (sol, tokens) = self.price(c);
        let a = self.svm.get_account(&c.curve).unwrap();
        assert_eq!(a.lamports, self.svm.minimum_balance_for_rent_exemption(a.data.len()) + (sol - START_SOL));
        assert_eq!(self.held(c.vault), SUPPLY - (START_TOKENS - tokens));
        assert!(sol as u128 * tokens as u128 >= START_SOL as u128 * START_TOKENS as u128, "the curve lost value");
    }
}

/// The `n`th coin whose addresses both have the bump 255. Anchor searches for bumps, so this is
/// its cheapest case, and it's the same for every framework.
fn coin(n: usize) -> Coin {
    (0u64..).map(|i| {
        let mut seed = [9; 32];
        seed[..8].copy_from_slice(&i.to_le_bytes());
        let mint = Keypair::new_from_array(seed);
        let (curve, a) = Pubkey::find_program_address(&[b"curve", mint.pubkey().as_ref()], &ID);
        let (vault, b) = Pubkey::find_program_address(&[b"vault", mint.pubkey().as_ref()], &ID);
        Coin { mint, curve, vault, bumps: [a, b] }
    }).filter(|c| c.bumps == [255, 255]).nth(n).unwrap()
}

fn call(tag: u8, amount: u64, limit: u64) -> Vec<u8> { [&[tag][..], &amount.to_le_bytes(), &limit.to_le_bytes()].concat() }

fn one(name: &str, version: &str, so: &str, anchor: bool) -> String {
    let mut e = Env::new(so, anchor);
    let (a, b, c, other) = (e.user(), e.user(), coin(0), coin(1));
    let m = 1_000_000; // One token.

    let mut refused = 0;
    let mut no = |what: &str, got: Out| {
        assert!(got.is_err(), "{name} accepted: {what}");
        refused += 1;
    };
    no("create without the creator's signature", e.create_with(&a, &c, c.curve, c.vault, [false, true]));
    no("create without the mint's signature", e.create_with(&a, &c, c.curve, c.vault, [true, false]));
    no("create with another curve", e.create_with(&a, &c, other.curve, c.vault, [true, true]));
    no("create with another vault", e.create_with(&a, &c, c.curve, other.vault, [true, true]));
    let create = e.create(&a, &c).unwrap_or_else(|x| panic!("{name}: create: {x}"));
    no("create twice", e.create(&a, &c));
    // Anyone can send lamports to an address before it's used. It must not block the coin.
    let payer = e.payer.insecure_clone();
    for at in [other.curve, other.vault] { e.svm.airdrop(&at, 1_000_000).unwrap(); }
    e.create(&b, &other).unwrap_or_else(|x| panic!("{name}: create after a gift: {x}"));
    let mint = e.svm.get_account(&c.mint.pubkey()).unwrap().data;
    assert_eq!((&mint[..4], &mint[46..50]), (&[0; 4][..], &[0; 4][..]), "someone can still mint or freeze");
    assert_eq!((u64::from_le_bytes(mint[36..44].try_into().unwrap()), mint[44]), (SUPPLY, DECIMALS));
    assert_eq!(e.price(&c), (START_SOL, START_TOKENS));
    e.check(&c);

    let mine = e.tokens(a.pubkey(), c.mint.pubkey());
    let theirs = e.tokens(b.pubkey(), c.mint.pubkey());
    let foreign = e.tokens(a.pubkey(), other.mint.pubkey());
    let with = With { fees: Pubkey::new_from_array(FEES), curve: c.curve, vault: c.vault, tokens: mine, signed: true };
    let before = e.lamports(a.pubkey());
    let buy = e.trade(&a, &with, call(1, 1_000_000 * m, u64::MAX)).unwrap_or_else(|x| panic!("{name}: buy: {x}"));
    let paid = before - e.lamports(a.pubkey());
    let sell = e.trade(&a, &with, call(2, 400_000 * m, 0)).unwrap_or_else(|x| panic!("{name}: sell: {x}"));
    assert_eq!(e.held(mine), 600_000 * m);
    e.check(&c);
    e.trade(&b, &With { tokens: theirs, ..with.clone() }, call(1, 5_000_000 * m, u64::MAX)).unwrap();

    let state = (e.price(&c), e.held(mine), e.held(theirs), e.lamports(a.pubkey()), e.lamports(b.pubkey()));
    let (sol, tokens) = e.price(&c);
    let t = curve::buy(sol, tokens, 1_000 * m, u64::MAX).unwrap_or_else(|x| panic!("{x}"));
    no("pay one lamport less than the price", e.trade(&a, &with, call(1, 1_000 * m, t.moved + t.fee - 1)));
    let t = curve::sell(sol, tokens, 1_000 * m, 0).unwrap_or_else(|x| panic!("{x}"));
    no("get one lamport more than the price", e.trade(&a, &with, call(2, 1_000 * m, t.moved - t.fee + 1)));
    no("buy more than there is", e.trade(&a, &with, call(1, tokens - END_TOKENS + 1, u64::MAX)));
    no("buy u64::MAX", e.trade(&a, &with, call(1, u64::MAX, u64::MAX)));
    no("buy nothing", e.trade(&a, &with, call(1, 0, u64::MAX)));
    no("sell more than they have", e.trade(&a, &with, call(2, 600_001 * m, 0)));
    no("sell u64::MAX", e.trade(&a, &with, call(2, u64::MAX, 0)));
    no("sell nothing", e.trade(&a, &with, call(2, 0, 0)));
    no("buy without signing", e.trade(&a, &With { signed: false, ..with.clone() }, call(1, m, u64::MAX)));
    no("sell without signing", e.trade(&a, &With { signed: false, ..with.clone() }, call(2, m, 0)));
    no("sell someone else's tokens", e.trade(&a, &With { tokens: theirs, ..with.clone() }, call(2, m, 0)));
    no("send the fee to themselves", e.trade(&a, &With { fees: b.pubkey(), ..with.clone() }, call(1, m, u64::MAX)));
    no("buy from another coin's vault", e.trade(&a, &With { vault: other.vault, tokens: foreign, ..with.clone() }, call(1, m, u64::MAX)));
    no("sell into their own account", e.trade(&a, &With { vault: theirs, ..with.clone() }, call(2, m, 0)));
    no("sell another coin's tokens", e.trade(&a, &With { tokens: foreign, ..with.clone() }, call(2, m, 0)));
    let mut fake = e.svm.get_account(&c.curve).unwrap();
    fake.owner = Pubkey::new_unique();
    let at = Pubkey::new_unique();
    e.svm.set_account(at, fake).unwrap();
    no("a made-up curve", e.trade(&a, &With { curve: at, ..with.clone() }, call(2, m, 0)));
    no("unknown tag", e.trade(&a, &with, call(7, m, 0)));
    no("short data", e.trade(&a, &with, vec![1, 5]));
    let after = (e.price(&c), e.held(mine), e.held(theirs), e.lamports(a.pubkey()), e.lamports(b.pubkey()));
    assert_eq!(state, after, "a refused call moved something");

    let (mut x, mut ok) = (0x9e3779b97f4a7c15u64, 0);
    for _ in 0..400 {
        x ^= x << 13; x ^= x >> 7; x ^= x << 17;
        let (who, at) = if x & 2 == 0 { (&a, mine) } else { (&b, theirs) };
        let (tag, amount) = (1 + (x & 1) as u8, (x >> 8) % (30_000_000 * m));
        let ((sol, tokens), had, wallet) = (e.price(&c), e.held(at), e.lamports(who.pubkey()));
        let want = if tag == 1 { curve::buy(sol, tokens, amount, u64::MAX) } else { curve::sell(sol, tokens, amount, 0) };
        let want = want.ok().filter(|_| tag == 1 || amount <= had);
        let got = e.trade(who, &With { tokens: at, ..with.clone() }, call(tag, amount, if tag == 1 { u64::MAX } else { 0 }));
        assert_eq!(got.is_ok(), want.is_some(), "{name}: {got:?}");
        if let Some(t) = want {
            ok += 1;
            assert_eq!(e.price(&c), (t.sol, t.tokens));
            let (held, left) = if tag == 1 { (had + amount, wallet - t.moved - t.fee) } else { (had - amount, wallet + t.moved - t.fee) };
            assert_eq!((e.held(at), e.lamports(who.pubkey())), (held, left));
        }
        e.check(&c);
    }

    // Everyone sells out, and the curve is back to nothing but dust. Then it sells out for good.
    for (who, at) in [(&a, mine), (&b, theirs)] {
        let all = e.held(at);
        if all > 0 { e.trade(who, &With { tokens: at, ..with.clone() }, call(2, all, 0)).unwrap(); }
    }
    assert_eq!(e.price(&c).1, START_TOKENS);
    let dust = e.price(&c).0 - START_SOL;
    assert!(dust < 1_000, "{dust} lamports left over");
    let all = e.price(&c).1 - END_TOKENS;
    e.trade(&a, &with, call(1, all, u64::MAX)).unwrap();
    e.check(&c);
    no("buy after it has sold out", e.trade(&a, &with, call(1, 1, u64::MAX)));
    no("sell after it has sold out", e.trade(&a, &with, call(2, m, 0)));
    let raised = e.price(&c).0 - START_SOL;
    let _ = payer;

    let size = std::fs::metadata(so).unwrap().len();
    let lamports = (size + 45 + 128) * 2575 + 422_300;
    println!("{name:<16} {create:>7} {buy:>8} {sell:>9} {size:>8} bytes  {refused} attacks refused, {ok} of 400 random trades accepted, first buy {paid} lamports, raised {raised}");
    format!(r#"{{"name":"{name}","version":"{version}","create":{create},"buy":{buy},"sell":{sell},"bytes":{size},"lamports":{lamports},"attacks_refused":{refused}}}"#)
}

/// `mul_div` against 128-bit maths, at the edges of what it allows and at random.
fn check_mul_div() {
    let (top, top_b) = ((1u64 << 50) - 1, (1u64 << 39) - 1);
    let same = |a: u64, b: u64, d: u64| {
        let want = a as u128 * b as u128 / d as u128;
        if want <= u64::MAX as u128 { assert_eq!(mul_div(a, b, d) as u128, want, "{a} * {b} / {d}"); }
    };
    let edges = |top: u64| [0, 1, 2, 8191, 8192, 8193, (1 << 26) - 1, 1 << 26, top / 2, top - 1, top];
    for a in edges(top) { for b in edges(top_b) { for d in edges(top) { if d > 0 { same(a, b, d); } } } }
    let mut x = 0x9e3779b97f4a7c15u64;
    let mut next = || { x ^= x << 13; x ^= x >> 7; x ^= x << 17; x };
    for _ in 0..3_000_000 { same(next() & top, next() & top_b, (next() & top).max(1)); }
}

pub fn run() {
    check_mul_div();
    println!("\n{:<16} {:>7} {:>8} {:>9}", "launchpad", "create", "buy", "sell");
    let all = [
        ("rat-sdk", "0.0.2", "rat/target/deploy/launchpad_rat.so", false),
        ("Pinocchio, r2", "0.12.0", "pinocchio/target/r2/launchpad_pinocchio.so", false),
        ("Pinocchio", "0.12.0", "pinocchio/target/deploy/launchpad_pinocchio.so", false),
        ("Anchor", "1.2.2", "anchor/target/deploy/launchpad_anchor.so", true),
    ];
    let rows: Vec<_> = all.into_iter().filter_map(|(name, version, so, anchor)| {
        let so = format!("../launchpad/{so}");
        if !std::path::Path::new(&so).exists() {
            assert!(std::env::var("CI").is_err(), "{name}'s launchpad isn't built");
            return None;
        }
        Some(one(name, version, &so, anchor))
    }).collect();
    std::fs::write("launchpad.json", format!("[\n{}\n]\n", rows.join(",\n"))).unwrap();
}
