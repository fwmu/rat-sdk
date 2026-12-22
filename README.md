<p align="center"><img src="assets/logo.svg" width="200" alt="rat-sdk logo: the outline of a rat with a rattle at the end of its tail"></p>

# rat-sdk

A small, zero-copy library for writing Solana programs, designed so that its unsafe code can be proven in [Rattle](https://github.com/anthropics/rattle).

> **Status: the example vault's money rules are proven. The library's unsafe code is not.** It is experimental and unaudited, so don't use it with real funds.

## What is proven

Rattle checks [these contracts](proofs/rules/src/lib.rt) for every `u64` balance and amount, on each push.

- **Withdraw**: it is allowed only if the amount is at most the balance, and the new balance is exactly the old one minus the amount.
- **Deposit**: the new balance is exactly the sum, and it is refused only if that overflows.

CI also breaks the withdraw rule on purpose and checks that Rattle rejects it. `proofs/same.py` checks that the proven functions and the ones in the vault have the same code.

## What is not

- **The account reader and the call into the System program**, which hold the unsafe code. The reader is tested with random inputs and under Miri. Proving it is next.
- **The rest of the vault**: its signer and owner checks, and that it uses the rules correctly. These are only tested.
- **The Solana bytecode.** The vault is compiled by Solana's Rust compiler, which no proof here covers.

CI uses an unofficial prebuilt Rattle compiler, pinned by its hash.

## Compute units

The same vault, written with rat-sdk and with Pinocchio 0.9.3, run in LiteSVM. Lower is better.

| | rat-sdk | Pinocchio |
|---|---:|---:|
| Open | 103 | 103 |
| Deposit | 1,324 | 1,452 |
| Withdraw | 101 | 99 |

This is one small program. `parse` also refuses repeated or extra accounts.

## Run it

You need Rust and the Solana CLI.

```sh
(cd vault-rat && cargo build-sbf)
(cd vault-pinocchio && cargo build-sbf)
(cd bench && cargo run)
```

| Folder | Contents |
|---|---|
| `sdk/` | The library |
| `rules.rs` | The vault's money rules, shared by both programs |
| `vault-rat/`, `vault-pinocchio/` | The same vault on each library |
| `proofs/` | The rules with their contracts, in Rattle |
| `bench/` | Tests both vaults and compares their compute units |
