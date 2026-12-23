# my-program

A Solana program written in Rattle with [rat-sdk](https://github.com/fwmu/rat-sdk). The code is in `src/lib.rt`.

You need Node 20.18 or newer, Rust and the [Solana CLI](https://solana.com/docs/intro/installation).

```sh
npm install
npm run build
npm test
```

The build makes `target/deploy/my_program.so`, and `test.js` runs it in LiteSVM, a Solana runtime on your own machine. Neither runs Rattle's compiler, so they prove nothing. rat-sdk's README says how the two fit together.

To call it from TypeScript, run `npx rat-sdk client src/lib.rt client.ts`. It uses the comments above each instruction, so keep them up to date.

rat-sdk is experimental and unaudited. Don't use it with real funds.
