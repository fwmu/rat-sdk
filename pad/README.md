# The launchpad of launch.ratsdk.fun

Anyone makes a coin in one transaction, and it trades at once. Each trade pays one percent to whoever made the coin, and one percent to the launchpad.

It grew out of the smaller [`starter/launchpad`](../starter/launchpad). What is different here:

- It starts at 30 SOL instead of 0.03, and the pool can grow far past the curve.
- Coins are Token-2022, with their name inside the mint, so that wallets show it. Nobody can make more of a coin, freeze it or rename it.
- It keeps a candle for each of the last 96 minutes that had a trade, and for each of the last 96 quarters of an hour, so the chart comes out of the coin itself.
- The coins are numbered, so a page finds them all without an indexer.

`src/rules.rt` holds the prices. Rattle proves, for every possible input, that a trade never lowers `sol * tokens`, that nobody pays more or gets less than they said, and that the curve always has the SOL for what it sold. That `src/lib.rt` uses them right is tested, not proven.

## Make your own

You need Node 20.18 or newer, Rust and the [Solana CLI](https://solana.com/docs/intro/installation).

```sh
git clone https://github.com/fwmu/rat-sdk && cd rat-sdk/pad
cargo build-sbf --arch v3 --tools-version v1.59
npm install && npm test
```

Before you deploy it, change `PLATFORM` in `src/lib.rt` to your own wallet, and the same address in `test.js`. That wallet gets the launchpad's one percent, and until you change it, it is ours. Then build and test again, and try it on devnet first:

```sh
solana program deploy target/deploy/ratpad.so --url devnet
```

Nobody outside has audited it.
