//! The staking program, with the real SPL Token program, against its own set of attacks.
use crate::escrow::{custom, r, s, w, Env, Out, NOW, SYSTEM, TOKEN};
use solana_instruction::AccountMeta;
use solana_keypair::Keypair;
use solana_pubkey::Pubkey;
use solana_signer::Signer;

const SOL: u64 = 1_000_000_000;

struct Pool { admin: Keypair, at: Pubkey, mint: Pubkey, bumps: [u8; 2] }

impl Pool {
    fn new(e: &mut Env) -> Pool {
        let admin = e.wallet();
        let (at, x) = Pubkey::find_program_address(&[b"pool", admin.pubkey().as_ref()], &e.id);
        let (mint, y) = Pubkey::find_program_address(&[b"rewards", at.as_ref()], &e.id);
        Pool { admin, at, mint, bumps: [x, y] }
    }
    fn open(&self, e: &mut Env, rate: u64, bonus: u64, least: i64) -> Out {
        let data = [&[0][..], &self.bumps, &rate.to_le_bytes(), &bonus.to_le_bytes(), &least.to_le_bytes()].concat();
        e.send(vec![s(&self.admin), w(self.at), w(self.mint), r(TOKEN), r(SYSTEM)], data, &[&self.admin])
    }
    fn stake(&self, e: &mut Env, user: &Keypair, id: u64, lamports: u64, lock: i64) -> (Pubkey, Out) {
        let k = user.pubkey();
        let (at, bump) = Pubkey::find_program_address(&[b"stake", self.at.as_ref(), k.as_ref(), &id.to_le_bytes()], &e.id);
        let data = [&[1, bump][..], &id.to_le_bytes(), &lamports.to_le_bytes(), &lock.to_le_bytes()].concat();
        (at, e.send(vec![s(user), r(self.at), w(at), r(SYSTEM)], data, &[user]))
    }
    fn metas(&self, user: &Keypair, stake: Pubkey, tokens: Pubkey) -> Vec<AccountMeta> {
        vec![s(user), r(self.at), w(stake), w(self.mint), w(tokens), r(TOKEN)]
    }
    fn unstake(&self, e: &mut Env, user: &Keypair, stake: Pubkey, tokens: Pubkey) -> Out {
        e.send(self.metas(user, stake, tokens), vec![2], &[user])
    }
}

/// The reward, worked out again with one big number.
fn model(lamports: u64, rate: u64, bonus: u64, time: u64, lock: u64) -> u64 {
    let part = |t: u64, r: u64| t as u128 * r as u128;
    ((part(time.min(1 << 30), 10_000) + part(lock, bonus)) * lamports as u128 * rate as u128 / 10u128.pow(13)).min(u64::MAX as u128) as u64
}

pub fn run(so: &str) {
    let mut e = Env::new(so);
    let (p, user, thief) = (Pool::new(&mut e), e.wallet(), e.wallet());
    e.svm.airdrop(&user.pubkey(), 100 * SOL).unwrap();
    e.svm.airdrop(&thief.pubkey(), 100 * SOL).unwrap();
    let mut n = 0;
    let mut no = |what: &str, got: Out, code: u32| {
        assert_eq!(got, custom(code), "{what}");
        n += 1;
        println!("  x {what}: refused");
    };

    no("a pool with too high a rate", p.open(&mut e, 65_536, 0, 60), 15);
    no("a pool with a lock below zero", p.open(&mut e, 1, 0, -1), 13);
    let opened = p.open(&mut e, 1_000, 500, 60).unwrap();
    assert!(p.open(&mut e, 9, 9, 9).is_err(), "a pool can't be opened twice");
    let tokens = e.tokens(p.mint, user.pubkey(), 0);
    let theirs = e.tokens(p.mint, thief.pubkey(), 0);

    no("a stake of nothing", p.stake(&mut e, &user, 1, 0, 60).1, 12);
    no("a lock that's too short", p.stake(&mut e, &user, 1, SOL, 59).1, 13);
    no("a lock that's too long", p.stake(&mut e, &user, 1, SOL, (1 << 27) + 1).1, 13);
    let before = e.lamports(user.pubkey());
    let (at, staked) = p.stake(&mut e, &user, 1, 2 * SOL, 60);
    let staked = staked.unwrap();
    let rent = before - e.lamports(user.pubkey()) - 2 * SOL;
    assert_eq!(e.lamports(at), 2 * SOL + rent);
    assert!(p.stake(&mut e, &user, 1, SOL, 60).1.is_err(), "a stake can't be made twice");

    e.time(NOW + 59);
    no("taking it out a second early", p.unstake(&mut e, &user, at, tokens), 14);
    e.time(NOW - 5);
    no("a clock that went back", p.unstake(&mut e, &user, at, tokens), 14);
    e.time(NOW + 100);
    no("a thief who takes someone's stake", p.unstake(&mut e, &thief, at, theirs), 11);
    let mut metas = p.metas(&user, at, theirs);
    metas[0] = w(user.pubkey());
    no("a user who didn't sign", e.send(metas, vec![2], &[]), 10);

    // A pool with a far better rate, which anyone can open.
    let rich = Pool::new(&mut e);
    rich.open(&mut e, 65_535, 65_535, 0).unwrap();
    let rich_tokens = e.tokens(rich.mint, user.pubkey(), 0);
    no("the rate of another pool", rich.unstake(&mut e, &user, at, rich_tokens), 11);
    let mut metas = p.metas(&user, at, rich_tokens);
    metas[3] = w(rich.mint);
    no("the coin of another pool", e.send(metas, vec![2], &[&user]), 11);
    let fake = |e: &mut Env, which: usize, from: Pubkey| {
        let data = e.svm.get_account(&from).unwrap().data;
        let copy = Pubkey::new_unique();
        e.put(copy, data, Pubkey::new_unique());
        let mut metas = p.metas(&user, at, tokens);
        metas[which].pubkey = copy;
        e.send(metas, vec![2], &[&user])
    };
    for (what, which, from) in [("a copy of the pool that we don't own", 1, p.at), ("a copy of a stake that we don't own", 2, at)] {
        assert!(fake(&mut e, which, from).is_err(), "{what}");
        println!("  x {what}: refused");
    }
    let mut metas = p.metas(&user, at, tokens);
    metas[2] = w(p.at);
    assert!(e.send(metas, vec![2], &[&user]).is_err(), "a pool isn't a stake");
    assert!(e.send(p.metas(&user, at, tokens), vec![2, 0], &[&user]).is_err(), "extra data");
    assert_eq!((e.held(tokens), e.lamports(at)), (0, 2 * SOL + rent), "nothing moved so far");

    let unstaked = p.unstake(&mut e, &user, at, tokens).unwrap();
    assert_eq!(e.held(tokens), 206_000, "1,000 a second for each SOL for 100 s, and 5% more for the 60 s lock");
    assert_eq!(e.lamports(user.pubkey()), before, "all the lamports and the rent come back");
    assert!(p.unstake(&mut e, &user, at, tokens).is_err(), "nobody can take it twice");

    // Random stakes, at every size, against the model.
    let mut x = 0x9e3779b97f4a7c15u64;
    let mut next = |bits: u32| { x ^= x << 13; x ^= x >> 7; x ^= x << 17; x >> (64 - bits) };
    for id in 0..200 {
        let q = Pool::new(&mut e);
        let (rate, bonus, lock) = (next(16), next(16), next(27) as i64);
        q.open(&mut e, rate, bonus, 0).unwrap();
        let (bits, time_bits) = (1 + next(6) as u32 % 60, 1 + next(5) as u32);
        let (lamports, time) = (1 + next(bits), lock + next(time_bits) as i64);
        // Set, since the test's faucet runs out long before the biggest stake.
        let mut a = e.svm.get_account(&user.pubkey()).unwrap();
        a.lamports = lamports + SOL;
        e.svm.set_account(user.pubkey(), a).unwrap();
        e.time(NOW);
        let (at, done) = q.stake(&mut e, &user, id, lamports, lock);
        done.unwrap();
        e.time(NOW + time);
        let tokens = e.tokens(q.mint, user.pubkey(), 0);
        q.unstake(&mut e, &user, at, tokens).unwrap();
        assert_eq!(e.held(tokens), model(lamports, rate, bonus, time as u64, lock as u64));
    }
    println!("staking: {} attacks refused, 200 random stakes match the model, open {opened}, stake {staked}, unstake {unstaked} compute units", n + 2);
}
