# my-program

A launchpad, written in Rattle with [rat-sdk](https://github.com/fwmu/rat-sdk). Anyone makes a coin in one transaction, and it trades at once. [launch.ratsdk.fun](https://launch.ratsdk.fun/) runs a bigger version of it.

You need Node 20.18 or newer, Rust and the [Solana CLI](https://solana.com/docs/intro/installation).

```sh
npm install
npm test             # builds it, and makes 3,000 random trades
npm run deploy       # puts it on devnet, with no SOL and no wallet
```

## How it works

| Who | Instruction | What it does |
| --- | --- | --- |
| Anyone | `make` | Makes a coin with a billion tokens. Nobody can ever make more, or freeze them |
| Anyone | `buy_some` | Buys an exact number of tokens, for at most what they say |
| Anyone | `sell_some` | Sells tokens, for at least what they say |
| The maker | `take` | Takes the fees, one percent of each trade |

A coin starts on a curve, where each buy raises the price. When 793.1 million tokens have sold, the SOL that came in and the 206.9 million that are left become a pool at the same price, in the same account. No instruction takes the pool's SOL out except a sale.

## The numbers

The curve starts at 0.03 SOL, so that small amounts of test SOL move it. `START_SOL` in `src/rules.rt` changes that. For a big one, also change the 30000000 in `backed`, and make `price` in `src/lib.rt` smaller: it holds up to 4.29 SOL for a billion tokens.

## What is proven

The rules in `src/rules.rt`, for every possible input: the long division is exact, a trade never lowers `sol * tokens`, nobody pays more or gets less than they said, and the curve always has the SOL for what it sold. Push to GitHub, and [Rattle](https://github.com/anthropics/rattle)'s compiler checks them. That `src/lib.rt` uses them right is tested, not proven.

## Before real money

This is experimental and nobody outside has audited it. Get an audit first, and find out what your country says about selling coins.
