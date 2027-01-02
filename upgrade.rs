
/// Our addition: an upgrade, instead of a close, in a transaction that fails.
#[test]
fn test_failed_transaction_discards_upgrade() {
    use {mollusk_svm::file::load_program_elf, solana_loader_v3_interface::instruction::upgrade};
    std::env::set_var("SBF_OUT_DIR", "../target/deploy");
    let program_id = Pubkey::new_unique();
    let mut mollusk = Mollusk::new(&program_id, "test_program_primary");
    mollusk.warp_to_slot(1);
    let elf = load_program_elf("test_program_primary");
    let programdata_address =
        Pubkey::find_program_address(&[program_id.as_ref()], &loader_keys::LOADER_V3).0;
    let (authority, buffer, spill) = (Pubkey::new_unique(), Pubkey::new_unique(), Pubkey::new_unique());
    let (program, mut programdata) = create_program_account_pair_loader_v3(&program_id, &elf);
    let header = bincode::serialize(&UpgradeableLoaderState::ProgramData { slot: 0, upgrade_authority_address: Some(authority) }).unwrap();
    programdata.data[..header.len()].copy_from_slice(&header);
    let mut data = bincode::serialize(&UpgradeableLoaderState::Buffer { authority_address: Some(authority) }).unwrap();
    data.resize(UpgradeableLoaderState::size_of_buffer_metadata(), 0);
    data.extend_from_slice(&elf);
    let system = Account::new(1_000_000_000, 0, &solana_sdk_ids::system_program::id());
    let accounts = vec![
        (program_id, program),
        (programdata_address, programdata),
        (authority, system.clone()),
        (spill, system),
        (buffer, Account { lamports: 10_000_000_000, data, owner: loader_keys::LOADER_V3, executable: false, rent_epoch: 0 }),
        mollusk.sysvars().keyed_account_for_rent_sysvar(),
        mollusk.sysvars().keyed_account_for_clock_sysvar(),
    ];
    let noop = Instruction::new_with_bytes(program_id, NOOP, vec![]);
    let up = upgrade(&program_id, &buffer, &authority, &spill);
    // The upgrade alone works.
    let fresh = { let mut m = Mollusk::new(&program_id, "test_program_primary"); m.warp_to_slot(1); m };
    fresh.process_and_validate_instruction(&up, &accounts, &[Check::success()]);
    // An upgraded program can't be called in the same slot, so this transaction fails and rolls back.
    mollusk.process_and_validate_transaction_instructions(
        &[up, noop.clone()],
        &accounts,
        &[Check::instruction_err(InstructionError::UnsupportedProgramId)],
        None,
    );
    mollusk.process_and_validate_instruction(&noop, &accounts, &[Check::success()]);
}

/// Our addition: a deploy or upgrade after `warp_to_slot`. The clock moves, the program cache's slot has to move with it.
fn upgrade_at(slot: u64) {
    upgrade_then(slot, None);
}

fn upgrade_then(slot: u64, call_at: Option<u64>) {
    use {mollusk_svm::file::load_program_elf, solana_loader_v3_interface::instruction::upgrade};
    std::env::set_var("SBF_OUT_DIR", "../target/deploy");
    let program_id = Pubkey::new_unique();
    let mut mollusk = Mollusk::new(&program_id, "test_program_primary");
    mollusk.warp_to_slot(slot);
    let elf = load_program_elf("test_program_primary");
    let programdata_address =
        Pubkey::find_program_address(&[program_id.as_ref()], &loader_keys::LOADER_V3).0;
    let (authority, buffer, spill) = (Pubkey::new_unique(), Pubkey::new_unique(), Pubkey::new_unique());
    let (program, mut programdata) = create_program_account_pair_loader_v3(&program_id, &elf);
    let header = bincode::serialize(&UpgradeableLoaderState::ProgramData { slot: 0, upgrade_authority_address: Some(authority) }).unwrap();
    programdata.data[..header.len()].copy_from_slice(&header);
    let mut data = bincode::serialize(&UpgradeableLoaderState::Buffer { authority_address: Some(authority) }).unwrap();
    data.resize(UpgradeableLoaderState::size_of_buffer_metadata(), 0);
    data.extend_from_slice(&elf);
    let system = Account::new(1_000_000_000, 0, &solana_sdk_ids::system_program::id());
    let accounts = vec![
        (program_id, program),
        (programdata_address, programdata),
        (authority, system.clone()),
        (spill, system),
        (buffer, Account { lamports: 10_000_000_000, data, owner: loader_keys::LOADER_V3, executable: false, rent_epoch: 0 }),
        mollusk.sysvars().keyed_account_for_rent_sysvar(),
        mollusk.sysvars().keyed_account_for_clock_sysvar(),
    ];
    let result = mollusk.process_and_validate_instruction(&upgrade(&program_id, &buffer, &authority, &spill), &accounts, &[Check::success()]);
    if let Some(later) = call_at {
        mollusk.warp_to_slot(later);
        let noop = Instruction::new_with_bytes(program_id, NOOP, vec![]);
        mollusk.process_and_validate_instruction(&noop, &result.resulting_accounts, &[Check::success()]);
    }
}

#[test]
fn test_upgrade_at_slot_1() { upgrade_at(1) }
#[test]
fn test_upgrade_at_slot_2() { upgrade_at(2) }
#[test]
fn test_upgrade_at_slot_100() { upgrade_at(100) }
/// Upgrade, then call the new program some slots later.
#[test]
fn test_upgrade_then_call_later() { upgrade_then(1, Some(5)) }
