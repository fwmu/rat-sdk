# Get the cheese

There are 100 CHEESE on Solana devnet, and every one of them is locked in our [escrow](escrow/src/lib.rt). The offer asks for one of another coin that has no supply and that nobody can ever make, so you can't pay. If your wallet holds any CHEESE, you broke the program.

| | |
|---|---|
| CHEESE | [`3Z3hbvJ3DBapKq8jmeua6fVN7F5KowRarT25nyxHH5nK`](https://explorer.solana.com/address/3Z3hbvJ3DBapKq8jmeua6fVN7F5KowRarT25nyxHH5nK?cluster=devnet) |
| The vault that holds it | [`Hb2brBxxV4ywpkeMW3acf3GpRQBkxtecXbrd6tK5yK6P`](https://explorer.solana.com/address/Hb2brBxxV4ywpkeMW3acf3GpRQBkxtecXbrd6tK5yK6P?cluster=devnet) |
| The offer | `BTRunGAMVze8WFUMgCbHKiaR7eyXkjc8ubVyTmfkSREX` |
| The coin it asks for | `8xWunpjFByMfbCLRXU2ZEjSFVUjUzDjaS2gXBscySrqC` |
| The program | [`CcQK2zRd2dBwaFs1F4ZAxXRQspDxaY14mRZ623munxsj`](https://explorer.solana.com/address/CcQK2zRd2dBwaFs1F4ZAxXRQspDxaY14mRZ623munxsj?cluster=devnet) |

**To win:** get at least 1 CHEESE out by 31 January 2027, 23:59 UTC, then [open an issue](https://github.com/fwmu/rat-sdk/issues/new) with the transaction.

**The prize:** your name and how you did it at the top of the README, and a post from [@ratsdk](https://x.com/ratsdk). There's no money in it, and CHEESE is worth nothing.

**What counts:** a bug in the program or in rat-sdk. We hold the key that can cancel the offer or replace the program, and we won't use either one before the end. Stealing that key, tricking anyone or attacking devnet itself doesn't count.

**Where to start:** [what is proven](README.md#what-is-proven), and more usefully what isn't, then the [26 attacks](bench/src/escrow.rs) that already failed. [`cheese.js`](bench/client/cheese.js) is the script that set this up, and `npx rat-sdk client escrow/src/lib.rt escrow.ts` writes a TypeScript client for the calls.

Found something that doesn't get the cheese but still looks wrong? Open an issue for that too. We'll credit you.
