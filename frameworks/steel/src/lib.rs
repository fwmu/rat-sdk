//! The same vault on Steel. Its accounts start with an eight-byte discriminator.
use steel::*;

declare_id!("33333333333333333333333333333333333333333333");

#[repr(u8)]
#[derive(Clone, Copy, Debug, Eq, PartialEq, IntoPrimitive, TryFromPrimitive)]
pub enum VaultAccount { Vault = 1 }

#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct Vault { pub owner: Pubkey, pub balance: u64 }
account!(VaultAccount, Vault);

#[repr(u8)]
#[derive(Clone, Copy, Debug, Eq, PartialEq, TryFromPrimitive)]
pub enum VaultInstruction { Open = 0, Deposit = 1, Withdraw = 2 }

#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct Deposit { pub amount: [u8; 8] }
instruction!(VaultInstruction, Deposit);

#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct Withdraw { pub amount: [u8; 8] }
instruction!(VaultInstruction, Withdraw);

fn run(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let (ix, data) = parse_instruction::<VaultInstruction>(&ID, program, data)?;
    let [user, vault, _system] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
    user.is_signer()?;
    match ix {
        VaultInstruction::Open => {
            vault.is_signer()?.has_owner(&ID)?;
            let mut bytes = vault.try_borrow_mut_data()?;
            if bytes.len() != 8 + size_of::<Vault>() || bytes.iter().any(|b| *b != 0) { return Err(ProgramError::AccountAlreadyInitialized); }
            bytes[0] = VaultAccount::Vault.into();
            drop(bytes);
            vault.as_account_mut::<Vault>(&ID)?.owner = *user.key;
        }
        VaultInstruction::Deposit => {
            let amount = u64::from_le_bytes(Deposit::try_from_bytes(data)?.amount);
            let s = vault.as_account_mut::<Vault>(&ID)?.assert_mut(|v| v.owner == *user.key)?;
            s.balance = s.balance.checked_add(amount).ok_or(ProgramError::ArithmeticOverflow)?;
            solana_program::program::invoke(&solana_program::system_instruction::transfer(user.key, vault.key, amount), &[user.clone(), vault.clone()])?;
        }
        VaultInstruction::Withdraw => {
            let amount = u64::from_le_bytes(Withdraw::try_from_bytes(data)?.amount);
            let s = vault.as_account_mut::<Vault>(&ID)?.assert_mut(|v| v.owner == *user.key)?;
            s.balance = s.balance.checked_sub(amount).ok_or(ProgramError::InsufficientFunds)?;
            vault.send(amount, user);
        }
    }
    Ok(())
}
entrypoint!(run);
