# rat-sdk

A small, zero-copy library for writing Solana programs, designed so that its unsafe code can be proven in [Rattle](https://github.com/anthropics/rattle).

> **Status: nothing is proven yet.** This is plain Rust today. It is experimental and unaudited, so don't use it with real funds.

## The plan

1. Prove the vault's rule in Rattle: you can never withdraw more than your balance.
2. Prove the account reader, which holds most of the unsafe code.
3. Compile the same logic for Solana with the normal tools.

The proofs would cover the source, not the final Solana bytecode.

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
| `bench/` | Tests both vaults and compares their compute units |
