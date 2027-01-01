# Second screen

A Lua app for the Solana Breakpoint badge. It reads a [Squads](https://squads.xyz) v4 proposal from the chain and says what each step does, on a screen that isn't your laptop's.

- It works out the addresses of the multisig's proposals itself (`solana.pda`), and refuses an account that belongs to another program or says it is for another multisig.
- It reads every byte. What is cut short or has something left over is refused, and a step it doesn't know says so.
- It only reads. No key, no signing, one permission: `rpc`.

**What it can't do.** The badge asks the chain through the badge server, so it trusts that server and its node. It knows the common steps of the System, Token, Stake and Loader programs, and no others. It has run in Solana's emulator, not yet on a real badge. Nobody has audited it.

## Try it

Copy `second-screen/` onto a badge, or open the [emulator](https://solana.com/breakpoint/badge/emulator) and put the files there with `lua put`. The emulator needs a signed-in test run before `rpc` answers. The branch [`badge-demo`](https://github.com/fwmu/rat-sdk/tree/badge-demo) has the same app with two real proposals in a file, which needs no network.

RIGHT opens the keyboard for your multisig's address. The badge keeps it.

## Test

The tests run on the badge's own Lua (32-bit numbers), which is in [solana-os](https://github.com/solana-foundation/solana-os), and compare every line with our [web reader](../site/seen/read.js) on real accounts from mainnet.

```sh
git clone --depth 1 https://github.com/solana-foundation/solana-os /tmp/solana-os
cd badge/test && V=/tmp/solana-os/main/lua/vendor
cc -O2 -w -I$V -o lua run.c $V/*.c -lm && node gold.mjs && ./lua test.lua ../second-screen
```
