//! Runs the program that the starter makes: `cargo run --example starter PATH.so`.
use litesvm::LiteSVM;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_pubkey::Pubkey;
use solana_signer::Signer;
use solana_transaction::Transaction;

fn main() {
    let mut svm = LiteSVM::new();
    let id = Pubkey::new_unique();
    svm.add_program_from_file(id, std::env::args().nth(1).unwrap()).unwrap();
    let (payer, from, to) = (Keypair::new(), Keypair::new(), Pubkey::new_unique());
    svm.airdrop(&payer.pubkey(), 1_000_000_000).unwrap();
    svm.airdrop(&from.pubkey(), 1_000_000_000).unwrap();
    let mut send = |signed: bool, to: Pubkey, data: &[u8]| {
        let system = Pubkey::default();
        let accounts = vec![AccountMeta::new(from.pubkey(), signed), AccountMeta::new(to, false), AccountMeta::new_readonly(system, false)];
        let message = Message::new(&[Instruction { program_id: id, accounts, data: [&[0], data].concat() }], Some(&payer.pubkey()));
        let keys: Vec<&Keypair> = if signed { vec![&payer, &from] } else { vec![&payer] };
        let done = svm.send_transaction(Transaction::new(&keys, message, svm.latest_blockhash()));
        svm.expire_blockhash();
        (done.map(|m| m.compute_units_consumed).map_err(|e| format!("{:?}", e.err)), svm.get_balance(&to).unwrap_or(0))
    };
    let amount = 5_000_000u64.to_le_bytes();
    let (sent, balance) = send(true, to, &amount);
    println!("sent for {} compute units", sent.unwrap());
    assert_eq!(balance, 5_000_000);
    for (signed, to, data, code) in [(false, to, &amount[..], 10), (true, to, &amount[..7], 5), (true, from.pubkey(), &amount[..], 2)] {
        let error = send(signed, to, data).0.unwrap_err();
        assert!(error.contains(&format!("Custom({code})")), "{error}");
    }
    println!("refused: not signed, short data, repeated account");
}
