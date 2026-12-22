<p align="center"><img src="assets/logo.svg" width="160" alt="rat-sdk logo: a white rat running on a red square"></p>

# rat-sdk

rat-sdk is a small library for writing Solana programs in [Rattle](https://github.com/anthropics/rattle).

- **Written in Rattle.** The library and the example programs are `.rt` files that Rattle's own compiler accepts. [How they are built](#how-its-built) is below.
- **Proven where it matters most.** A machine checks that finding the accounts never reads outside what the runtime provides, and that the example vault only lets the right person in and gets its balances exactly right.
- **Strict by default.** An extra, missing or repeated account is refused before your code runs.
- **Fast.** It uses [slightly less compute than Pinocchio 0.12](#compute-units) on the same small vault.

> **Experimental and unaudited. Don't use it with real funds.** Some of it is proven and some is only tested. [The list is below](#what-is-proven).

```rust
#![dialect(Rust)]
#![targets("x86_64-linux")]
use rat_sdk::{parse_listed, refuse, system};

#[unsafe(no_mangle)]
pub unsafe extern "C" fn entrypoint(input: *mut u8, data: *const u8) -> u64 {
    // Exactly three accounts, none of them repeated.
    match parse_listed::<3>(input, data) {
        Ok(i) => {
            let [mut from, mut to, _system] = i.accounts;
            if !from.is_signer() { return refuse(10); }
            system::transfer(&mut from, &mut to, 1_000).err().unwrap_or(0)
        }
        Err(e) => e,
    }
}
```

| Module | What it does |
|---|---|
| `parse_listed` | Reads the accounts, instruction data and program ID without copying them. It needs [SIMD-0449](https://github.com/anza-xyz/pinocchio/releases/tag/pinocchio%40v0.12.0), which is live on mainnet. |
| `parse` | The same without SIMD-0449, for a few more compute units |
| `refuse` | Returns an error code without slowing down the calls that succeed |
| `system` | Transfers lamports and creates accounts |
| `token` | Creates, mints and transfers SPL tokens. Token-2022 isn't supported. |
| `pda` | Derives program addresses |
| `cpi` | Calls any program, with signer seeds |

To start a program:

```sh
npx rat-sdk my-program
cd my-program
cargo build-sbf --tools-version v1.59
```

The library is [`rat-sdk` on crates.io](https://crates.io/crates/rat-sdk). The [npm package](https://www.npmjs.com/package/rat-sdk) only makes the starting files, which are in [`starter/template`](starter/template).

## How it's built

Rattle's compiler can only make programs for x86-64 Linux so far, so building for Solana takes two steps:

1. **Rattle checks the source.** On each push, its compiler has to accept the library and every example program. They use [its Rust dialect](https://github.com/anthropics/rattle/tree/main/rattle/tests/dialect), where ordinary Rust means the same as in Rust.
2. **Solana's compiler builds it.** [`rat-build`](rat-build/src/lib.rs) takes out what only Rattle reads, such as contracts, and gives the rest to `cargo build-sbf`.

Being accepted by the compiler isn't a proof. Only [what is listed here](#what-is-proven) is proven, from copies with contracts that CI checks are the same code.

## Compute units

The same SOL vault, written with rat-sdk and with Pinocchio 0.12, built with platform-tools v1.59 and run in LiteSVM 0.18.5. Lower is better.

| | rat-sdk | Pinocchio, r2 entrypoint | Pinocchio, standard entrypoint |
|---|---:|---:|---:|
| Open | 57 | 61 | 82 |
| Deposit | 1,202 | 1,213 | 1,234 |
| Withdraw | 64 | 66 | 87 |
| Program size, bytes | 2,520 | 2,544 | 2,984 |

The r2 entrypoint is Pinocchio's fastest. The same tricks would work in a Pinocchio program, and this is one small program, so expect others to differ. [The website](https://fwmu.github.io/rat-sdk/) also compares Anchor, Steel, Quasar, solana-program and Rootbit. [CI](.github/workflows/check.yml) prints these numbers on each push.

### A bigger program

A [bonding curve launchpad](launchpad), like pump.fun, with the same price rules in each framework:

| | rat-sdk | Pinocchio, r2 entrypoint | Pinocchio, standard entrypoint | Anchor 1.2.2 |
|---|---:|---:|---:|---:|
| Create a coin | 8,319 | 8,346 | 8,409 | 21,482 |
| Buy | 3,568 | 3,567 | 3,637 | 9,576 |
| Sell | 1,266 | 1,256 | 1,326 | 6,514 |
| Program size, bytes | 10,872 | 11,024 | 13,560 | 200,416 |

Against Pinocchio's r2 entrypoint this is a tie. Anchor's version finds the addresses and rent itself when it creates a coin, which the others leave to the caller. The launchpad is only an example: it isn't proven or audited, and its fees go to a test address.

## What is proven

Rattle checks these on each push.

- **[Finding the accounts](proofs/walk/src/lib.rt)**, for any number of them:
  - `parse_listed` reads the runtime's list of account addresses without going past its end, returns exactly what is listed, and refuses the list if any two addresses are the same.
  - `parse` walks the input itself. Every read stays inside it, each account is found at its right place, and a repeated account is refused.

  Both assume that the runtime lays out its input [as described here](proofs/walk/specs/Lib.antt). `parse_listed` also trusts the addresses in the list.
- **[The vaults' money rules](proofs/rules/src/lib.rt)**: a withdrawal is allowed only up to the balance, and the balance after a deposit or a withdrawal is exact.
- **[Who may use the SOL vault](proofs/checks/src/lib.rt)**: its checks pass only if the user signed and the program holds the vault. To open it, the vault must also have signed and be empty. To deposit or withdraw, it must belong to the user.

CI also breaks this code on purpose in seven ways and checks that Rattle refuses each one.

## What is trusted or only tested

- **A few tiny functions**: `byte` and `word` in [`walk.rt`](sdk/src/walk.rt), and `equal`, `zero` and `refuse` in [`checks.rt`](vault-rat/src/checks.rt). The proofs use simple versions of them. [`same.py`](proofs/same.py) checks that everything else in the proven functions is the same code that ships.
- **The rest of the unsafe code**: turning those places into accounts, reading the instruction data and program ID after them, account fields, and calls into other programs. The reader is tested with random inputs and under Miri. The calls are tested in LiteSVM.
- **How the vaults use their checks**, such as running them in the right order, and all of the token vault's and the launchpad's own checks. These are tested against attacks in [`bench`](bench/src).
- **The Solana bytecode.** `rat-build` and Solana's Rust compiler make the programs, and no proof here covers them.
- **The Rattle compiler in CI** is an unofficial prebuilt one, pinned by its hash.

## Run it

You need Rust 1.97.1 or newer and the Solana CLI.

```sh
for v in vault-rat vault-pinocchio vault-token; do (cd $v && cargo build-sbf --tools-version v1.59); done
(cd vault-pinocchio && cargo build-sbf --tools-version v1.59 --features r2 --sbf-out-dir target/r2)
for f in native anchor steel quasar; do (cd frameworks/$f && cargo build-sbf --tools-version v1.59); done
for f in rat pinocchio anchor; do (cd launchpad/$f && cargo build-sbf --tools-version v1.59); done
(cd launchpad/pinocchio && cargo build-sbf --tools-version v1.59 --features r2 --sbf-out-dir target/r2)
(cd bench && cargo run)
(cd sdk && cargo test)
(cd rat-build && cargo test)
```

The proofs need x86-64 Linux with 16 GB of memory. [The workflow](.github/workflows/check.yml) has the steps.
