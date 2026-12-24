# my-program

A Solana program written in Rattle with [rat-sdk](https://github.com/fwmu/rat-sdk). The code is in `src/lib.rt`.

You need Node 20.18 or newer, Rust and the [Solana CLI](https://solana.com/docs/intro/installation).

```sh
npm install
npm run build
npm test
```

The build makes `target/deploy/my_program.so`, and `test.js` runs it in LiteSVM, a Solana runtime on your own machine. Neither runs Rattle's compiler, so they prove nothing. rat-sdk's README says how the two fit together.

Put it on devnet with one command. You don't need SOL or a wallet:

```sh
npm run deploy
```

[Draft](https://0tx.io/draft) lends the SOL, and anyone can see the program. It stays up for a day, or for as long as the command says. Until then, run it again to update it at the same address, as long as you keep `target/deploy/draft.json`, which holds the key to it. Don't share that file.

On GitHub, every pull request gets its own copy of the program on devnet, with the link in a comment. `.github/workflows/preview.yml` does that, with [Draft's action](https://github.com/0sumTX/draft-preview). It needs no secret. Delete the file if you don't want it.

To call it from TypeScript, run `npx rat-sdk client src/lib.rt client.ts`. It uses the comments above each instruction, so keep them up to date.

rat-sdk is experimental and unaudited. Don't use it with real funds.
