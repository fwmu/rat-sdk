//! The same vault in every framework: compute units, sizes, and what each one accepts.
//! Writes `results.json`, which the website shows.
use super::*;

/// (name, version, program, shape)
fn all() -> [(&'static str, &'static str, &'static str, Shape); 7] {
    let fixed = |len| Shape { id: Some(Pubkey::from_str_const("33333333333333333333333333333333333333333333")), len, balance: len - 8 };
    [
        ("rat-sdk", "0.0.1", "../vault-rat/target/deploy/vault_rat.so", PLAIN),
        ("Pinocchio, r2", "0.12.0", "../vault-pinocchio/target/r2/vault_pinocchio.so", PLAIN),
        ("Pinocchio", "0.12.0", "../vault-pinocchio/target/deploy/vault_pinocchio.so", PLAIN),
        ("Quasar", "b0de7db", "../frameworks/quasar/target/deploy/vault_quasar.so", fixed(41)),
        ("Steel", "4.0.9", "../frameworks/steel/target/deploy/vault_steel.so", fixed(48)),
        ("solana-program", "4", "../frameworks/native/target/deploy/vault_native.so", PLAIN),
        ("Anchor", "1.2.2", "../frameworks/anchor/target/deploy/vault_anchor.so", fixed(41)),
    ]
}

/// Accepting these is a design choice, not a hole. All the other bad calls must be refused.
const CHOICES: [&str; 2] = ["x vault too big", "x vault too small"];

fn one(name: &str, version: &str, so: &str, shape: Shape) -> String {
    let results = shaped_cases(so, shape);
    let cu = |n: &str| results.iter().find(|r| r.0 == n).unwrap().1.clone().unwrap_or_else(|e| panic!("{name}: {n}: {e}"));
    let bad: Vec<_> = results.iter().filter(|r| r.0.starts_with("x ") && !CHOICES.contains(&r.0)).collect();
    for (n, r) in &bad {
        assert!(r.is_err(), "{name} accepted: {n}");
    }
    random(so, shape, 0x9e3779b97f4a7c15, 300);
    let mut e = Env::shaped(so, shape);
    e.call(0, None).unwrap();
    e.call(1, Some(1_000)).unwrap();
    let (u, v) = (e.user.insecure_clone(), e.vault.insecure_clone());
    let extra = vec![AccountMeta::new(u.pubkey(), true), AccountMeta::new(v.pubkey(), false), sys(), AccountMeta::new_readonly(Pubkey::new_unique(), false)];
    let d = [&[1u8][..], &5u64.to_le_bytes()].concat();
    let extra = e.send(extra, d, &[&u]).is_err();
    // The user again, in place of an account that the program never looks at.
    let again = vec![AccountMeta::new(u.pubkey(), true), AccountMeta::new(v.pubkey(), false), AccountMeta::new(u.pubkey(), true)];
    let again = e.send(again, [&[2u8][..], &1u64.to_le_bytes()].concat(), &[&u]).is_err();
    let size = std::fs::metadata(so).unwrap().len();
    // What the loader asks for: 45 bytes of its own, 128 of overhead, and a 36-byte account.
    let lamports = (size + 45 + 128) * 2575 + 422_300;
    let yes = |b| if b { "refused" } else { "accepted" };
    println!("{name:<16} {:>7} {:>8} {:>9} {size:>8} bytes  extra account {}, repeated account {}", cu("open"), cu("deposit"), cu("withdraw"), yes(extra), yes(again));
    format!(
        r#"{{"name":"{name}","version":"{version}","open":{},"deposit":{},"withdraw":{},"bytes":{size},"lamports":{lamports},"attacks_refused":{},"refuses_extra":{extra},"refuses_repeated":{again}}}"#,
        cu("open"), cu("deposit"), cu("withdraw"), bad.len(),
    )
}

/// We found no way for Rootbit to take part of the lamports out of its own account, so its
/// vault has no withdraw. Its open and
/// deposit are a program each, which saves it from having to tell them apart.
fn rootbit() -> Option<String> {
    let so = |call| format!("../frameworks/rootbit/{call}.so");
    if !std::path::Path::new(&so("open")).exists() {
        assert!(std::env::var("CI").is_err(), "Rootbit isn't built");
        return None;
    }
    let mut e = Env::new(&so("open"));
    let open = e.call(0, None).expect("Rootbit: open");
    let opened = e.svm.get_account(&e.vault.pubkey()).unwrap().data;
    assert_eq!(opened, [e.user.pubkey().as_ref(), &[0; 8]].concat());
    assert!(e.call(0, None).is_err(), "Rootbit opened twice");
    let mut e = Env::new(&so("deposit"));
    let state = [e.user.pubkey().as_ref(), &[0; 8]].concat();
    let a = Account { lamports: RENT, data: state, owner: e.id, executable: false, rent_epoch: u64::MAX };
    e.svm.set_account(e.vault.pubkey(), a).unwrap();
    let deposit = e.call(1, Some(5_000_000)).expect("Rootbit: deposit");
    assert_eq!((e.recorded(), e.lamports(&e.vault)), (5_000_000, RENT + 5_000_000));
    assert!(e.call(1, Some(u64::MAX)).is_err(), "Rootbit accepted too much");
    let (u, v) = (e.user.insecure_clone(), e.vault.insecure_clone());
    let d = [&[1u8][..], &5u64.to_le_bytes()].concat();
    let metas = [AccountMeta::new(u.pubkey(), true), AccountMeta::new(v.pubkey(), false)];
    let extra = [&metas[..], &[sys(), AccountMeta::new_readonly(Pubkey::new_unique(), false)]].concat();
    let extra = e.send(extra, d.clone(), &[&u]).is_err();
    let again = [&metas[..], &metas[..1]].concat();
    let again = e.send(again, d, &[&u]).is_err();
    let size = |call| std::fs::metadata(so(call)).unwrap().len();
    println!("{:<16} {open:>7} {deposit:>8} {:>9} open is {} bytes and deposit {}", "Rootbit", "-", size("open"), size("deposit"));
    Some(format!(r#"{{"name":"Rootbit","version":"3.5","open":{open},"deposit":{deposit},"open_bytes":{},"deposit_bytes":{},"refuses_extra":{extra},"refuses_repeated":{again}}}"#, size("open"), size("deposit")))
}

pub fn run() {
    println!("\n{:<16} {:>7} {:>8} {:>9}", "", "open", "deposit", "withdraw");
    let mut rows: Vec<_> = all().into_iter().filter(|(name, _, so, _)| {
        let built = std::path::Path::new(so).exists();
        assert!(built || std::env::var("CI").is_err(), "{name} isn't built");
        built
    }).map(|(n, v, so, s)| one(n, v, so, s)).collect();
    rows.extend(rootbit());
    std::fs::write("results.json", format!("[\n{}\n]\n", rows.join(",\n"))).unwrap();
}
