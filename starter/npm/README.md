# rat-sdk

Starts a Solana program written in Rattle with [rat-sdk](https://github.com/fwmu/rat-sdk), and makes a TypeScript client for it.

```sh
npx rat-sdk my-program
cd my-program
npm install
npm run build
npm test
```

This package makes the starting files and the TypeScript client. The library itself is `rat-sdk` on crates.io. You need Rust and the Solana CLI to build.

Experimental and unaudited. Don't use it with real funds.

## Put it on devnet

Put it on devnet with one command. You don't need SOL or a wallet:

```sh
npx rat-sdk deploy
```

[Draft](https://0tx.io/draft) lends the SOL, and anyone can see the program. It stays up for a day, or for as long as the command says. Until then, run it again to update it at the same address, as long as you keep `target/deploy/draft.json`, which holds the key to it. Don't share that file.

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
