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
use rat_sdk::{instructions, refuse, same, state, state::State, system, Address, Input, U64};

state! {
    struct Counter = 1 { owner: Address, count: U64 }
}

instructions! {
    0 => open,
    1 => add,
}

/// [user, counter, system program], and both sign.
fn open(input: Input<3>) -> Result<(), u64> {
    let [mut user, mut counter, _system] = input.accounts;
    let owner = *user.key();
    system::create(&mut user, &mut counter, Counter::SPACE, input.program, &[])?;
    counter.store(input.program, Counter { owner, count: U64::new(0) })
}

/// [user, counter], and the user signs.
fn add(input: Input<2>) -> Result<(), u64> {
    let [user, mut counter] = input.accounts;
    let c = counter.load_mut::<Counter>(input.program)?;
    if !user.is_signer() || !same(&c.owner, user.key()) { return Err(refuse(10)); }
    c.count.set(c.count.get() + 1);
    Ok(())
}
```

That is a whole program. It has no `unsafe` code, and these are refused before your function runs: a missing, extra or repeated account, and an instruction that doesn't exist. `load_mut` refuses an account that another program owns or that holds something else, and `store` refuses one that is already set up.

| Part | What it does |
|---|---|
| `instructions!` | Makes the entrypoint. The first byte of the data picks the function, and its `Input<N>` says how many accounts it takes. |
| `state!` | Declares what an account stores. `load`, `load_mut` and `store` check the owner, the size and the kind. |
| `Args` | Reads numbers and addresses from the instruction's data, and refuses data of the wrong length |
| `Account::close` | Deletes an account and returns its lamports. The account can't be used afterwards, or the code doesn't compile. |
| `system` | Transfers lamports and creates accounts, with the exact rent if you use `create` |
| `token` | Reads token accounts and mints. Creates, mints, transfers, burns and closes. Makes associated accounts. For SPL Token only. |
| `tokens` | The same for both SPL Token and Token-2022. It refuses coins with [extensions](sdk/src/extensions.rt) that can take a fee, run another program, freeze or take tokens, or change a balance. |
| `pda` | Finds and checks program addresses |
| `sysvar` | The time, and what rent costs |
| `log` | Writes text and events to the log |
| `cpi` | Calls any program, with signer seeds |
| `refuse` | Returns an error code without slowing down the calls that succeed |
| `parse_listed`, `parse` | What `instructions!` uses to read accounts, if you write your own entrypoint. `parse_listed` and `instructions!` need [SIMD-0449](https://github.com/anza-xyz/pinocchio/releases/tag/pinocchio%40v0.12.0), which is live on mainnet and devnet. |

An old `solana-test-validator`, such as 3.0, doesn't have what `instructions!` needs, and every call there fails with an access violation. CI uses 4.5. LiteSVM works too.

For a program that does real work, read [`escrow`](escrow/src/lib.rt). Two people swap coins without trusting each other, with a time limit. It has no `unsafe` code either, and [refuses 26 attacks](bench/src/escrow.rs).

[`staking`](staking/src/lib.rt) locks SOL for a time and pays a reward coin for it, in 160 lines. It [refuses 13 attacks](bench/src/staking.rs), and 200 random stakes pay what a separate model says. None of it is proved yet.

To start a program:

```sh
npx rat-sdk my-program
cd my-program
npm install
npm run build
npm test
npm run deploy
```

The last one puts it on devnet for about a week, with no SOL and no wallet. [Draft](https://0tx.io/draft) lends the SOL, when it has room.

The library is [`rat-sdk` on crates.io](https://crates.io/crates/rat-sdk). The [npm package](https://www.npmjs.com/package/rat-sdk) only makes the starting files, which are in [`starter/template`](starter/template).

## How it's built

Rattle's compiler can only make programs for x86-64 Linux so far, so building for Solana takes two steps:

1. **Rattle checks the source.** On each push, its compiler has to accept the library and every example program. They use [its Rust dialect](https://github.com/anthropics/rattle/tree/main/rattle/tests/dialect), where ordinary Rust means the same as in Rust.
2. **Solana's compiler builds it.** [`rat-build`](rat-build/src/lib.rs) takes out what only Rattle reads, such as contracts, and gives the rest to `cargo build-sbf`.

Being accepted by the compiler isn't a proof. Only [what is listed here](#what-is-proven) is proven, from copies with contracts that CI checks are the same code.

## Call it from TypeScript

```sh
npx rat-sdk client src/lib.rt client.ts
```

This writes a typed function for each instruction and a reader for each `state!`, to use with [`@solana/kit`](https://github.com/anza-xyz/kit). It needs two comment lines above each instruction:

```rust
/// accounts: [from: signer mut, to: mut, system]
/// data: [lamports: u64]
fn send(input: Input<3>) -> Result<(), u64> {
```

It refuses to run if the names, the number of accounts or the data differ from the code. It can't check `signer` and `mut`, so take care with those. It reads one file, and data that is always read in the same order.

## Try it on devnet

The [escrow](escrow) is deployed on devnet at [`CcQK2zRd2dBwaFs1F4ZAxXRQspDxaY14mRZ623munxsj`](https://explorer.solana.com/address/CcQK2zRd2dBwaFs1F4ZAxXRQspDxaY14mRZ623munxsj?cluster=devnet). With [free devnet SOL](https://faucet.solana.com) in a keypair of its own, you can run a swap on it:

```sh
cd bench/client && npm ci
npm run swap -- CcQK2zRd2dBwaFs1F4ZAxXRQspDxaY14mRZ623munxsj my-devnet-key.json
```

It makes two coins, offers one for the other, and takes the offer. It refuses to run on mainnet, since the escrow is unaudited.

**[Get the cheese](CHALLENGE.md):** 100 tokens are locked in that escrow, for a price that nobody can pay. Break it, and your name goes at the top of this page.

## Deploy yours

Devnet and mainnet only take new programs built as SBPF v3, so build with `cargo build-sbf --arch v3 --tools-version v1.59`. This needs `rat-build` 0.1.1. The Solana CLI 3.0.13 can't deploy the result, so use a newer one.

## Compute units

The same SOL vault, written with rat-sdk and with Pinocchio 0.12, built as SBPF v3 with platform-tools v1.59 and run in LiteSVM 0.18.5. Lower is better.

| | rat-sdk | Pinocchio, r2 entrypoint | Pinocchio, standard entrypoint |
|---|---:|---:|---:|
| Open | 57 | 61 | 82 |
| Deposit | 1,202 | 1,213 | 1,234 |
| Withdraw | 64 | 66 | 87 |
| Program size, bytes | 1,872 | 1,896 | 2,336 |

The r2 entrypoint is Pinocchio's fastest. The same tricks would work in a Pinocchio program, and this is one small program, so expect others to differ. [The website](https://fwmu.github.io/rat-sdk/) also compares Anchor, Steel, Quasar, solana-program and Rootbit. [CI](.github/workflows/check.yml) prints these numbers on each push.

### A bigger program

A [bonding curve launchpad](launchpad), like pump.fun, with the same price rules in each framework:

| | rat-sdk | Pinocchio, r2 entrypoint | Pinocchio, standard entrypoint | Anchor 1.2.2 |
|---|---:|---:|---:|---:|
| Create a coin | 8,319 | 8,346 | 8,409 | 21,427 |
| Buy | 3,568 | 3,567 | 3,637 | 9,521 |
| Sell | 1,266 | 1,256 | 1,326 | 6,459 |
| Program size, bytes | 9,792 | 9,984 | 12,520 | 190,048 |

Against Pinocchio's r2 entrypoint this is a tie. Anchor's version finds the addresses and rent itself when it creates a coin, which the others leave to the caller. The launchpad is only an example. [Its price rules are proven](#what-is-proven), but the rest of it isn't, it is unaudited, and its fees go to a test address.

## What is proven

Rattle checks these on each push.

- **[Finding the accounts](proofs/walk/src/lib.rt)**, for any number of them:
  - `parse_listed` reads the runtime's list of account addresses without going past its end, returns exactly what is listed, and refuses the list if any two addresses are the same.
  - `parse` walks the input itself. Every read stays inside it, each account is found at its right place, and a repeated account is refused.

  Both assume that the runtime lays out its input [as described here](proofs/walk/specs/Lib.antt). `parse_listed` also trusts the addresses in the list.
- **[The vaults' money rules](proofs/rules/src/lib.rt)**: a withdrawal is allowed only up to the balance, and the balance after a deposit or a withdrawal is exact.
- **[Who may use the SOL vault](proofs/checks/src/lib.rt)**: its checks pass only if the user signed and the program holds the vault. To open it, the vault must also have signed and be empty. To deposit or withdraw, it must belong to the user.
- **[The launchpad's price rules](proofs/curve/src/lib.rt)**, for every trade they accept:
  - The curve's SOL times its tokens never falls, and nothing in the calculation overflows.
  - The new amounts match what moved, and the buyer's or seller's limit is kept.
  - A sale never takes the curve below the SOL it started with. While that product is at least its starting value, a sale is never refused because the curve is short of SOL.
- **[The escrow's checks](proofs/escrow/src/lib.rt)**: they pass only if the maker signed and both amounts are more than zero, if both accounts are the ones in the offer, and if it isn't too late and the taker pays no more and gets no less than they said.
- **[Which Token-2022 coins are refused](proofs/extensions/src/lib.rt)**: `tokens` accepts a mint only if every extension in its list is metadata or a group. This assumes that Token-2022 lists them [as described here](proofs/extensions/specs/Lib.antt).

CI also breaks this code on purpose in seventeen ways and checks that Rattle refuses each one.

## What is trusted or only tested

- **A few tiny functions**: `byte` and `word` in [`walk.rt`](sdk/src/walk.rt), `equal` and `zero` in [`checks.rt`](vault-rat/src/checks.rt), and `refuse` and `same` in [`lib.rt`](sdk/src/lib.rt). The proofs use simple versions of them. [`same.py`](proofs/same.py) checks that everything else in the proven functions is the same code that ships.
- **The rest of the unsafe code**: turning those places into accounts, reading the instruction data and program ID after them, account fields, and calls into other programs. The reader is tested with random inputs and under Miri. The calls are tested in LiteSVM.
- **`instructions!`, `state!`, `Args` and `close`.** They are tested, also under Miri. The clock, rent, logs, addresses and token functions are checked against LiteSVM's own answers.
- **How the vaults and the escrow use their checks**, such as running them in the right order, and all of the token vault's own checks. For the launchpad, everything but its price rules: who may trade, and moving the SOL and tokens. These are tested against attacks in [`bench`](bench/src).
- **The Solana bytecode.** `rat-build` and Solana's Rust compiler make the programs, and no proof here covers them.
- **The Rattle compiler in CI** is an unofficial prebuilt one, pinned by its hash.

## Run it

You need Rust 1.97.1 or newer and the Solana CLI.

```sh
for v in vault-rat vault-pinocchio vault-token escrow staking bench/probe; do (cd $v && cargo build-sbf --arch v3 --tools-version v1.59); done
(cd vault-pinocchio && cargo build-sbf --arch v3 --tools-version v1.59 --features r2 --sbf-out-dir target/r2)
for f in native anchor steel quasar; do (cd frameworks/$f && cargo build-sbf --arch v3 --tools-version v1.59); done
for f in rat pinocchio anchor; do (cd launchpad/$f && cargo build-sbf --arch v3 --tools-version v1.59); done
(cd launchpad/pinocchio && cargo build-sbf --arch v3 --tools-version v1.59 --features r2 --sbf-out-dir target/r2)
(cd bench && cargo run)
(cd sdk && cargo test)
(cd rat-build && cargo test)
```

The proofs need x86-64 Linux with 16 GB of memory. [The workflow](.github/workflows/check.yml) has the steps.
