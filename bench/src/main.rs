//! Runs both vaults through the same cases in LiteSVM, checks they agree, prints compute units.
mod escrow;
mod staking;
mod frameworks;
mod launchpad;
mod tokens;
use litesvm::LiteSVM;
use solana_account::Account;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_pubkey::Pubkey;
use solana_signer::Signer;
use solana_transaction::Transaction;

const RENT: u64 = 2_000_000;
fn sys() -> AccountMeta { AccountMeta::new_readonly(Pubkey::default(), false) }
type Out = Result<u64, String>;

/// Where a program must live, how long its vault's data is, and where the balance starts in it.
#[derive(Clone, Copy)]
struct Shape { id: Option<Pubkey>, len: usize, balance: usize }
const PLAIN: Shape = Shape { id: None, len: 40, balance: 32 };

struct Env { svm: LiteSVM, shape: Shape, id: Pubkey, payer: Keypair, user: Keypair, vault: Keypair }

impl Env {
    fn new(so: &str) -> Env { Env::shaped(so, PLAIN) }
    fn shaped(so: &str, shape: Shape) -> Env {
        let mut svm = LiteSVM::new();
        let id = shape.id.unwrap_or_else(Pubkey::new_unique);
        svm.add_program(id, &std::fs::read(so).expect(so)).unwrap();
        let (payer, user, vault) = (Keypair::new(), Keypair::new(), Keypair::new());
        svm.airdrop(&payer.pubkey(), 1_000_000_000_000).unwrap();
        svm.airdrop(&user.pubkey(), 10_000_000_000).unwrap();
        let mut e = Env { svm, shape, id, payer, user, vault };
        e.put_vault(e.id, shape.len);
        e
    }
    fn put_vault(&mut self, owner: Pubkey, len: usize) {
        let a = Account { lamports: RENT, data: vec![0; len], owner, executable: false, rent_epoch: u64::MAX };
        self.svm.set_account(self.vault.pubkey(), a).unwrap();
    }
    fn send(&mut self, metas: Vec<AccountMeta>, data: Vec<u8>, signers: &[&Keypair]) -> Out {
        self.svm.expire_blockhash();
        let ix = Instruction { program_id: self.id, accounts: metas, data };
        let mut all = vec![&self.payer];
        all.extend(signers);
        let m = Message::new(&[ix], Some(&self.payer.pubkey()));
        let tx = Transaction::new(&all, m, self.svm.latest_blockhash());
        match self.svm.send_transaction(tx) {
            Ok(m) => Ok(m.compute_units_consumed),
            Err(f) => { if std::env::var("LOGS").is_ok() { eprintln!("{:?} {:#?}", f.err, f.meta.logs) } Err(format!("{:?}", f.err)) },
        }
    }
    fn call(&mut self, tag: u8, amount: Option<u64>) -> Out {
        let mut d = vec![tag];
        if let Some(a) = amount { d.extend(a.to_le_bytes()) }
        let (u, v) = (self.user.insecure_clone(), self.vault.insecure_clone());
        let open = tag == 0;
        let metas = vec![AccountMeta::new(u.pubkey(), true), AccountMeta::new(v.pubkey(), open), sys()];
        if open { self.send(metas, d, &[&u, &v]) } else { self.send(metas, d, &[&u]) }
    }
    fn lamports(&self, k: &Keypair) -> u64 { self.svm.get_account(&k.pubkey()).map_or(0, |a| a.lamports) }
    fn recorded(&self) -> u64 {
        u64::from_le_bytes(self.svm.get_account(&self.vault.pubkey()).unwrap().data[self.shape.balance..][..8].try_into().unwrap())
    }
}

fn cases(so: &str) -> Vec<(&'static str, Out)> { shaped_cases(so, PLAIN) }

fn shaped_cases(so: &str, shape: Shape) -> Vec<(&'static str, Out)> {
    let mut r = vec![];
    let mut e = Env::shaped(so, shape);
    r.push(("open", e.call(0, None)));
    r.push(("deposit", e.call(1, Some(5_000_000))));
    r.push(("withdraw", e.call(2, Some(2_000_000))));
    assert_eq!((e.recorded(), e.lamports(&e.vault)), (3_000_000, RENT + 3_000_000), "{r:?}");
    r.push(("x open twice", e.call(0, None)));
    r.push(("x withdraw too much", e.call(2, Some(3_000_001))));
    r.push(("x withdraw u64::MAX", e.call(2, Some(u64::MAX))));
    r.push(("x deposit u64::MAX", e.call(1, Some(u64::MAX))));
    r.push(("x deposit more than you have", e.call(1, Some(1 << 50))));
    r.push(("x unknown tag", e.call(9, Some(1))));
    r.push(("x short data", e.call(2, None)));
    let (u, v) = (e.user.insecure_clone(), e.vault.insecure_clone());
    let take = [&[2u8][..], &1u64.to_le_bytes()].concat();
    r.push(("x user did not sign", e.send(
        vec![AccountMeta::new(u.pubkey(), false), AccountMeta::new(v.pubkey(), false), sys()], take.clone(), &[])));
    let thief = Keypair::new();
    e.svm.airdrop(&thief.pubkey(), 1_000_000_000).unwrap();
    r.push(("x someone else withdraws", e.send(
        vec![AccountMeta::new(thief.pubkey(), true), AccountMeta::new(v.pubkey(), false), sys()], take.clone(), &[&thief])));
    r.push(("x one account", e.send(vec![AccountMeta::new(u.pubkey(), true)], take.clone(), &[&u])));
    assert_eq!((e.recorded(), e.lamports(&e.vault)), (3_000_000, RENT + 3_000_000), "a refused call changed state");
    // Fake state in an account that another program owns.
    let mut fake = e.svm.get_account(&v.pubkey()).unwrap();
    fake.owner = Pubkey::new_unique();
    e.svm.set_account(v.pubkey(), fake).unwrap();
    r.push(("x vault owned by another program", e.call(2, Some(1))));
    for (n, len) in [("x vault too small", shape.len - 1), ("x vault too big", shape.len + 1)] {
        e.put_vault(e.id, len);
        r.push((n, e.call(0, None)));
    }
    r
}

/// Random calls against a simple model of the vault.
fn random(so: &str, shape: Shape, seed: u64, steps: usize) -> (u64, u64) {
    let mut e = Env::shaped(so, shape);
    e.svm.airdrop(&e.user.pubkey(), 100_000_000_000).unwrap();
    e.call(0, None).unwrap();
    let (mut x, mut model, mut ok, mut refused) = (seed, 0u64, 0, 0);
    for _ in 0..steps {
        x ^= x << 13; x ^= x >> 7; x ^= x << 17;
        let tag = 1 + (x & 1) as u8;
        let amount = (x >> 8) % (model + model / 2 + 1_000).min(5_000_000);
        let (user, vault) = (e.lamports(&e.user), e.lamports(&e.vault));
        let want = if tag == 1 { true } else { amount <= model };
        assert_eq!(e.call(tag, Some(amount)).is_ok(), want, "tag {tag} amount {amount} balance {model}");
        let (mut u2, mut v2) = (user, vault);
        if want {
            ok += 1;
            if tag == 1 { model += amount; u2 -= amount; v2 += amount } else { model -= amount; u2 += amount; v2 -= amount }
        } else { refused += 1 }
        assert_eq!((e.recorded(), e.lamports(&e.user), e.lamports(&e.vault)), (model, u2, v2));
    }
    (ok, refused)
}

fn main() {
    let sos = ["../vault-rat/target/deploy/vault_rat.so", "../vault-pinocchio/target/deploy/vault_pinocchio.so", "../vault-pinocchio/target/r2/vault_pinocchio.so"];
    let [a, b, c] = sos.map(cases);
    for so in sos { println!("{:>6} bytes {so}", std::fs::metadata(so).unwrap().len()); }
    println!("{:<34} {:>8} {:>10} {:>10}", "", "rat-sdk", "pinocchio", "with r2");
    let mut differ = 0;
    for (((n, x), (_, y)), (_, z)) in a.iter().zip(&b).zip(&c) {
        assert_eq!(x.is_err(), n.starts_with("x "), "rat-sdk: {n}: {x:?}");
        match (x, y, z) {
            (Ok(p), Ok(q), Ok(r)) => println!("{n:<34} {p:>8} {q:>10} {r:>10}"),
            (Err(p), Err(q), Err(r)) if p == q && q == r => println!("{n:<34} refused by all: {p}"),
            _ => { differ += 1; println!("{n:<34} DIFFERS {x:?} | {y:?} | {z:?}") }
        }
    }
    // Same account twice, and one too many: rat-sdk is stricter by design.
    for so in sos {
        let mut e = Env::new(so);
        e.call(0, None).unwrap();
        let (u, v) = (e.user.insecure_clone(), e.vault.insecure_clone());
        let d = [&[1u8][..], &5u64.to_le_bytes()].concat();
        let (mu, mv) = (AccountMeta::new(u.pubkey(), true), AccountMeta::new(v.pubkey(), false));
        println!("{}: repeated {:?} | extra account {:?}", so.trim_start_matches("../"),
            e.send(vec![mu.clone(), mu.clone(), sys()], d.clone(), &[&u]),
            e.send(vec![mu, mv, sys(), AccountMeta::new_readonly(Pubkey::new_unique(), false)], d, &[&u]));
    }
    std::thread::scope(|s| for so in sos { s.spawn(move || {
        let (ok, no) = random(so, PLAIN, 0x9e3779b97f4a7c15, 1500);
        println!("{}: 1500 random calls match the model ({ok} accepted, {no} refused)", so.trim_start_matches("../"));
    }); });
    tokens::run("../vault-token/target/deploy/vault_token.so");
    escrow::run("../escrow/target/deploy/escrow.so", "probe/target/deploy/probe.so");
    staking::run("../staking/target/deploy/staking.so");
    frameworks::run();
    launchpad::run();
    println!("{differ} unexpected differences");
    std::process::exit((differ > 0) as i32);
}
