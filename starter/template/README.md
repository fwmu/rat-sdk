# my-program

A Solana program written in Rattle with [rat-sdk](https://github.com/fwmu/rat-sdk). The code is in `src/lib.rt`.

You need Rust and the [Solana CLI](https://solana.com/docs/intro/installation). Then build it:

```sh
cargo build-sbf --tools-version v1.59
```

This makes `target/deploy/my_program.so`. It doesn't run Rattle's compiler, so it proves nothing. rat-sdk's README says how the two fit together.

rat-sdk is experimental and unaudited. Don't use it with real funds.
