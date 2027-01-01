# Rat Run

A running game where you can't fake your score. Play it at [ratsdk.fun/run](https://ratsdk.fun/run/).

The page doesn't send a score. It sends every move you made, two bits each, and this program runs them again on the same track. If you would have hit a crate or a trap, Solana refuses the run. If not, it counts the score itself and puts it on the board.

- [`src/rules.rt`](src/rules.rt) has the game: the track, the moves and the score.
- [`src/lib.rt`](src/lib.rt) is the Solana program. It keeps your best score, and the ten best players of the day and of all time.
- [`model.mjs`](model.mjs) has the same rules for the page.
- [`test.mjs`](test.mjs) plays hundreds of games, honest and tampered with, and checks that the program and the page always agree.

Every player gets their own track each day, so copying somebody else's moves doesn't work. A bot can still play: the program checks that a run is real, not who made it. There are 65,535 tracks, some a little better than others, so somebody with many wallets can look for a good one.

A day ends at 00:00 UTC, and its list is final then. A run that arrives later still counts for the player and for the best of all time.

A run can have 3,600 rows at most. That takes about 250,000 compute units and fits in one transaction.

```sh
cargo build-sbf --arch v3 --tools-version v1.59
npm install && npm test
```

## Runs that are kept

Public Solana servers drop old transactions, and a run's moves are only in its transaction. So the page also sends the signed transaction to a small store, `tapes/worker.js`. The store takes only what the player signed. The page plays what it gets from there again, and shows it only if the score is the one on Solana.

A run that isn't on Solana yet stays in the browser, one for each player and day, until it's sent or too old.
