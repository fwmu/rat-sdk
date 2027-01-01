# The launchpad of launch.ratsdk.fun

Anyone makes a coin in one transaction, and it trades at once. Each trade pays one percent to whoever made the coin, and one percent to the launchpad.

It grew out of [`starter/launchpad`](../starter/launchpad), which is the one to start your own from. What is different here:

- It starts at 30 SOL instead of 0.03, and the pool can grow far past the curve.
- Coins are Token-2022, with their name inside the mint, so that wallets show it. Nobody can make more of a coin, freeze it or rename it.
- It keeps a candle for each of the last 96 minutes that had a trade, and for each of the last 96 quarters of an hour, so the chart comes out of the coin itself.
- The coins are numbered, so a page finds them all without an indexer.

`src/rules.rt` holds the prices. Rattle proves, for every possible input, that a trade never lowers `sol * tokens`, that nobody pays more or gets less than they said, and that the curve always has the SOL for what it sold. That `src/lib.rt` uses them right is tested, not proven.

```sh
cargo build-sbf --arch v3 --tools-version v1.59
npm install && npm test
```

Nobody outside has audited it.
