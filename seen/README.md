# Seen

Makes a [Squads](https://squads.so) vote count only for what its signer saw.

When you approve a proposal, you sign its address. What the proposal does is on chain, and isn't in what you sign. So a computer that was
broken into can show you one proposal and have you approve another one, even if you sign on a hardware wallet.

Seen goes before the approval, in the same transaction. Its data is the whole proposal, as your screen showed it. If the one on chain differs in
a single byte, the whole transaction fails, and there is no vote. It holds no money, keeps no accounts and has nothing to set up.

## What is proven

[`lean/Seen.lean`](lean/Seen.lean) is the program, compiled with [lean-svm](https://github.com/aeyakovenko/lean-svm). Lean checks two proofs, on every push:

1. **The program does what we say.** `seen_sound` in [`lean/SeenProof.lean`](lean/SeenProof.lean): whatever the input, if the program lets the transaction
   go on, there are exactly two accounts, both owned by Squads v4. The first is a proposal, and the second is what that proposal does, with the same multisig and
   the same number. Every byte of it is the byte that was signed, and the program changed nothing. It rests on Lean's three standard axioms only.
2. **The compiled file does what the program does.** That is the certificate that `lean-svm certify --kernel-proof` writes about the exact bytes of the file, 2,528 of them, with
   SHA-256 `34c553e70372a640e54de089e2ca8d2f24c09abff55e3cdab10e6385cd5f4d1a`. If the program refuses, the file never succeeds.

That file is on mainnet and on devnet, at `A6zkTwVGEXBqKLJujrPyKfkMkrjnuNSTEPzuQxAJwBqv`. To compare: `solana program dump -u m A6zkTwVGEXBqKLJujrPyKfkMkrjnuNSTEPzuQxAJwBqv seen.so && shasum -a 256 seen.so`.

You still have to trust Lean, lean-svm's model of Solana's virtual machine and of how the runtime passes accounts, and that Squads v4 keeps its proposals the way we read them.

## What it doesn't do

- It works for transfers and other vault transactions, and for changes to the multisig's settings. It refuses batches, which keep what they do in other accounts.
- The proposal has to fit in the transaction, next to the vote. Large ones don't.
- The device that signs has to read the proposal by itself, and show it. This program can't check that part. Our
  [Game Boy signer](https://github.com/fwmu/gameboy-signer) does it for proposals that send SOL.
- An account that comes from a lookup table is in the proposal as a number. The screen has to say so.
- We can still upgrade it, on both. Compare the hash before you rely on it.
- Nobody has audited it. It's an experiment, and it isn't part of Squads' app.

## Two versions

`src` has an earlier version in [Rattle](https://github.com/anthropics/rattle), which takes the SHA-256 of the proposal in place of all of it. So it works for a proposal of any size, but a
device that only sees the transaction can't read the proposal in it. The proof of the compiled file is only about the version in Lean.

`npm test` tries to cheat both, with one changed byte at every place of a proposal. `real.test.js` does it with the real Squads program from
mainnet: a screen shows a friend's address, and the proposal pays a thief. Without the check Squads counts the vote, and with it there is none.

On mainnet, with the real Squads: [a vote that is refused](https://explorer.solana.com/tx/369bMYzjfrKiFQra54B4jVpYcMeRjsfhSHu3JLqrLaMcBkexAuAe5b2k67KeqrgjeJtAPK3mi9ir7k8Q2k9g8LaR) and [one that counts](https://explorer.solana.com/tx/5U1xh6HfsoHKdAsRAoHK5o4g2G82LxkRTrJ8xpCXLjNmJxxjniTRMs7CobHR3TjSD3Cgo8L2fJjpUVsgmZB9fiW3). In that one the check took 597 compute units, and the vote 8,562.

`node devnet.js KEYFILE` does it on devnet, with the real Squads and the Seen that is deployed there. It makes a multisig, a proposal, [a vote that is refused](https://explorer.solana.com/tx/BH67V7aqSwfEZyFGvgcFYpPJQoRd8ggREYbWUSEq2eMqiPKRaGqyiLgWR5ggaFDrprTmoDEpToTn5Yt7JaERvzy?cluster=devnet)
and [one that counts](https://explorer.solana.com/tx/5jR2EKnWzdYqecMgVEGgpUyW7i62d9QhFif46n1Moo6PdGMuK9kfxq1rGMFmXgzEKzx5Caeuwjq78EuJeKv1B9dM?cluster=devnet). In that one the check took 597 compute units, and the vote 8,622. If you get a vote past it with a
byte that differs, please open an issue with the transaction.

The idea of checking a proposal's content in the same transaction as the vote is also in
[squads-cs-poc](https://github.com/tiago18c/squads-cs-poc) by Tiago Carvalho, which sends the whole content too. This code is our own.
