<p align="center"><img src="assets/logo.svg" width="160" alt="rat-sdk logo: a white rat running on a red square"></p>

# rat-sdk

A small, zero-copy library for writing Solana programs in Rust, with its riskiest arithmetic proven in [Rattle](https://github.com/anthropics/rattle).

> **Experimental and unaudited. Don't use it with real funds.** Some of it is proven and some is only tested. [The list is below](#what-is-proven).

```rust
use rat_sdk::{parse, system};

#[no_mangle]
pub unsafe extern "C" fn entrypoint(input: *mut u8) -> u64 {
    // Exactly three accounts, none of them repeated.
    match parse::<3>(input) {
        Ok(i) => {
            let [mut from, mut to, _system] = i.accounts;
            if !from.is_signer() { return 10; }
            system::transfer(&mut from, &mut to, 1_000).err().unwrap_or(0)
        }
        Err(e) => e,
    }
}
```

| Module | What it does |
|---|---|
| `parse` | Reads the accounts, instruction data and program ID without copying them |
| `system` | Transfers lamports and creates accounts |
| `token` | Transfers SPL tokens. Token-2022 isn't supported. |
| `pda` | Derives program addresses |
| `cpi` | Calls any program, with signer seeds |

It isn't on crates.io. To try it, copy [`vault-rat`](vault-rat) or [`vault-token`](vault-token) and change its path to `sdk`.

## Compute units

The same SOL vault, written with rat-sdk and with Pinocchio 0.12, both built with platform-tools v1.59 and run in LiteSVM. Lower is better.

| | rat-sdk | Pinocchio |
|---|---:|---:|
| Open | 102 | 100 |
| Deposit | 1,318 | 1,290 |
| Withdraw | 94 | 90 |

This is one small program, so expect other programs to differ.

## What is proven

Rattle checks these on each push.

- **[Finding the accounts](proofs/walk/src/lib.rt)**: for any number of accounts, every read that finds them stays inside the input, each account is found at its right place, and an input with a repeated account is refused. This assumes that the runtime lays out its input [as described here](proofs/walk/specs/Lib.antt).
- **[The vaults' money rules](proofs/rules/src/lib.rt)**: a withdrawal is allowed only up to the balance, and the balance after a deposit or a withdrawal is exact.

CI also breaks this code on purpose in three ways and checks that Rattle refuses each one.

## What is trusted or only tested

- **Two one-line reads**, `byte` and `word` in [`walk.rs`](sdk/src/walk.rs). The proof uses safe versions of them. [`same.py`](proofs/same.py) checks that everything else in the proven functions is the same code that ships.
- **The rest of the unsafe code**: turning those places into accounts, reading the instruction data and program ID after them, account fields, and calls into other programs. The reader is tested with random inputs and under Miri. The calls are tested in LiteSVM.
- **The vaults' other checks**, such as who signed and who owns what. These are tested against attacks in [`bench`](bench/src).
- **The Solana bytecode.** Solana's Rust compiler builds the programs, and no proof here covers it.
- **The Rattle compiler in CI** is an unofficial prebuilt one, pinned by its hash.

## Run it

You need Rust and the Solana CLI.

```sh
for v in vault-rat vault-pinocchio vault-token; do (cd $v && cargo build-sbf --tools-version v1.59); done
(cd bench && cargo run)
(cd sdk && cargo test)
```

The proofs need x86-64 Linux with 16 GB of memory. [The workflow](.github/workflows/check.yml) has the steps.
