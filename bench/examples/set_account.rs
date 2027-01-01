//! Median time of one `set_account`, for accounts that no program reads as code.
use litesvm::LiteSVM;
use solana_account::Account;
use solana_pubkey::Pubkey;
use std::time::Instant;
fn main() {
    let a = || Account { lamports: 2_000_000, data: vec![0; 165], owner: Pubkey::default(), executable: false, rent_epoch: u64::MAX };
    let mut svm = LiteSVM::new();
    let keys: Vec<Pubkey> = (0..10_000).map(|_| Pubkey::new_unique()).collect();
    for k in &keys { svm.set_account(*k, a()).unwrap(); }
    let mut each = vec![];
    for _ in 0..101 {
        let ready: Vec<Account> = keys.iter().map(|_| a()).collect();
        let t = Instant::now();
        for (k, x) in keys.iter().zip(ready) { svm.set_account(*k, x).unwrap(); }
        each.push(t.elapsed().as_nanos() as f64 / keys.len() as f64);
    }
    each.sort_by(f64::total_cmp);
    println!("{:.1}", each[50]);
}
