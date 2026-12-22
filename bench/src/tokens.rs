//! The token vault, with the real SPL Token program, against its own set of attacks.
use litesvm::LiteSVM;
use solana_account::Account;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_pubkey::Pubkey;
use solana_signer::Signer;
use solana_transaction::Transaction;

const RENT: u64 = 3_000_000;

struct Env { svm: LiteSVM, id: Pubkey, token: Pubkey, mint: Pubkey }

/// One user: their wallet, state, own tokens and the vault's tokens for them.
struct User { key: Keypair, state: Pubkey, bump: u8, own: Pubkey, held: Pubkey }

impl Env {
    fn tokens(&mut self, owner: Pubkey, amount: u64) -> Pubkey {
        let mut d = vec![0; 165];
        d[..32].copy_from_slice(self.mint.as_ref());
        d[32..64].copy_from_slice(owner.as_ref());
        d[64..72].copy_from_slice(&amount.to_le_bytes());
        d[108] = 1;
        let at = Pubkey::new_unique();
        self.put(at, d, self.token);
        at
    }
    fn put(&mut self, at: Pubkey, data: Vec<u8>, owner: Pubkey) {
        self.svm.set_account(at, Account { lamports: RENT, data, owner, executable: false, rent_epoch: u64::MAX }).unwrap();
    }
    fn user(&mut self) -> User {
        let key = Keypair::new();
        self.svm.airdrop(&key.pubkey(), 1_000_000_000).unwrap();
        let own = self.tokens(key.pubkey(), 1_000);
        let held = Pubkey::new_unique();
        let (state, bump) = Pubkey::find_program_address(&[b"vault", key.pubkey().as_ref(), held.as_ref()], &self.id);
        let made = self.tokens(state, 0);
        let a = self.svm.get_account(&made).unwrap();
        self.svm.set_account(held, a).unwrap();
        User { key, state, bump, own, held }
    }
    fn send(&mut self, by: &Keypair, state: Pubkey, own: Pubkey, held: Pubkey, data: Vec<u8>) -> Result<u64, String> {
        self.svm.expire_blockhash();
        let accounts = vec![AccountMeta::new(by.pubkey(), true), AccountMeta::new(state, false), AccountMeta::new(own, false),
            AccountMeta::new(held, false), AccountMeta::new_readonly(self.token, false), AccountMeta::new_readonly(Pubkey::default(), false)];
        let m = Message::new(&[Instruction { program_id: self.id, accounts, data }], Some(&by.pubkey()));
        let tx = Transaction::new(&[by], m, self.svm.latest_blockhash());
        self.svm.send_transaction(tx).map(|m| m.compute_units_consumed).map_err(|f| format!("{:?}", f.err))
    }
    fn open(&mut self, u: &User) -> Result<u64, String> {
        self.send(&u.key, u.state, u.own, u.held, [&[0, u.bump][..], &RENT.to_le_bytes()].concat())
    }
    fn held(&self, at: Pubkey) -> u64 {
        u64::from_le_bytes(self.svm.get_account(&at).unwrap().data[64..72].try_into().unwrap())
    }
    fn recorded(&self, u: &User) -> u64 {
        u64::from_le_bytes(self.svm.get_account(&u.state).unwrap().data[32..40].try_into().unwrap())
    }
}

fn call(tag: u8, amount: u64) -> Vec<u8> { [&[tag][..], &amount.to_le_bytes()].concat() }

pub fn run(so: &str) {
    let mut svm = LiteSVM::new();
    let id = Pubkey::new_unique();
    svm.add_program(id, &std::fs::read(so).expect(so)).unwrap();
    let token = Pubkey::from_str_const("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
    let mut e = Env { svm, id, token, mint: Pubkey::new_unique() };
    let mut mint = vec![0; 82];
    mint[36..44].copy_from_slice(&1_000_000u64.to_le_bytes());
    mint[45] = 1;
    e.put(e.mint, mint, token);
    let (a, b) = (e.user(), e.user());

    println!("token vault: open {}, deposit {}, withdraw {} compute units",
        e.open(&a).unwrap(),
        e.send(&a.key, a.state, a.own, a.held, call(1, 600)).unwrap(),
        e.send(&a.key, a.state, a.own, a.held, call(2, 100)).unwrap());
    e.open(&b).unwrap();
    e.send(&b.key, b.state, b.own, b.held, call(1, 300)).unwrap();
    let totals = |e: &Env| (e.held(a.own), e.held(a.held), e.recorded(&a), e.held(b.own), e.held(b.held), e.recorded(&b));
    assert_eq!(totals(&e), (500, 500, 500, 700, 300, 300));

    let custom = |n: u32| Err(format!("InstructionError(0, Custom({n}))"));
    let refused = |what: &str, got: Result<u64, String>, want: Result<u64, String>| {
        assert_eq!(got, want, "{what}");
        println!("  x {what}: refused");
    };
    refused("withdraw more than the balance", e.send(&a.key, a.state, a.own, a.held, call(2, 501)), custom(14));
    refused("withdraw u64::MAX", e.send(&a.key, a.state, a.own, a.held, call(2, u64::MAX)), custom(14));
    refused("deposit more than they have", e.send(&a.key, a.state, a.own, a.held, call(1, 501)), custom(1));
    refused("take from another user's vault", e.send(&b.key, a.state, b.own, a.held, call(2, 1)), custom(13));
    refused("own state with another user's tokens", {
        // The derived address is either not `state` or not a valid one.
        let r = e.send(&b.key, b.state, b.own, a.held, call(2, 1));
        assert!(r.is_err());
        custom(0)
    }, custom(0));
    refused("open twice", e.open(&a), custom(0));
    let theirs = e.tokens(b.key.pubkey(), 0);
    let (s, bump) = Pubkey::find_program_address(&[b"vault", b.key.pubkey().as_ref(), theirs.as_ref()], &e.id);
    refused("open with tokens the program can't move",
        e.send(&b.key, s, b.own, theirs, [&[0, bump][..], &RENT.to_le_bytes()].concat()), custom(12));
    // The same data at an address that the seeds don't give, though the program owns it.
    let fake = Pubkey::new_unique();
    let mut data = e.svm.get_account(&a.state).unwrap().data;
    data[32..40].copy_from_slice(&400u64.to_le_bytes());
    e.put(fake, data, e.id);
    refused("state at another address", e.send(&a.key, fake, a.own, a.held, call(2, 1)), custom(12));
    let data = e.svm.get_account(&a.state).unwrap().data;
    let real = e.svm.get_account(&a.state).unwrap();
    e.put(a.state, data, Pubkey::new_unique());
    refused("state owned by another program", e.send(&a.key, a.state, a.own, a.held, call(2, 1)), custom(12));
    e.svm.set_account(a.state, real).unwrap();
    refused("one account as both token accounts", e.send(&a.key, a.state, a.held, a.held, call(2, 1)), custom(2));
    refused("short data", e.send(&a.key, a.state, a.own, a.held, vec![2, 1]), custom(10));
    refused("unknown tag", e.send(&a.key, a.state, a.own, a.held, call(7, 1)), custom(10));
    assert_eq!(totals(&e), (500, 500, 500, 700, 300, 300), "a refused call moved something");

    let (mut x, mut ok) = (0x2545f4914f6cdd1du64, 0);
    for _ in 0..600 {
        x ^= x << 13; x ^= x >> 7; x ^= x << 17;
        let (u, tag, amount) = (if x & 2 == 0 { &a } else { &b }, 1 + (x & 1) as u8, (x >> 8) % 700);
        let (own, held) = (e.held(u.own), e.held(u.held));
        let want = amount <= if tag == 1 { own } else { held };
        assert_eq!(e.send(&u.key, u.state, u.own, u.held, call(tag, amount)).is_ok(), want);
        ok += want as u32;
        assert_eq!(e.held(u.own) + e.held(u.held), 1_000);
        assert_eq!(e.held(u.held), e.recorded(u));
    }
    println!("  600 random calls by two users: {ok} accepted, balances always right");
}
