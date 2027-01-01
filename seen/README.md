# Seen

Makes a [Squads](https://squads.so) vote count only for what its signer saw.

When you approve a proposal, you sign its address. What the proposal does is on chain, and isn't in what you sign. So a computer that was
broken into can show you one proposal and have you approve another one, even if you sign on a hardware wallet.

This program goes before the approval, in the same transaction. It takes the SHA-256 of the proposal that your screen showed. If the one on
chain is any different, the whole transaction fails, and there is no vote. It holds no money, keeps no accounts and has nothing to set up.

- It works for transfers and other vault transactions, and for changes to the multisig's settings. It refuses batches, which keep what they do in other accounts.
- The screen has to work out the hash itself, from what it shows, and has to read the transaction that it signs. This program can't check that part.
- An account that comes from a lookup table is in the proposal as a number. The screen has to say so.
- Nobody has audited it, and it isn't deployed yet.

`npm test` tries it in LiteSVM, with one changed byte at every place of a proposal. `real.test.js` does it with the real Squads program from
mainnet: a screen shows a friend's address, and the proposal pays a thief. Without the check Squads counts the vote, and with it there is none.
The check adds 323 compute units to a vote.

The idea of checking a proposal's content in the same transaction as the vote is also in
[squads-cs-poc](https://github.com/tiago18c/squads-cs-poc) by Tiago Carvalho, which sends the whole content and not its hash. This code is our own.
