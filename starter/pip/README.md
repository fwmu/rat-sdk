# rat-sdk

Starts a Solana program written in Rattle with [rat-sdk](https://github.com/fwmu/rat-sdk).

```sh
pipx run rat-sdk my-program
cd my-program
cargo build-sbf --tools-version v1.59
```

This package only makes the starting files. The library itself is `rat-sdk` on crates.io. You need Rust and the Solana CLI to build.

Experimental and unaudited. Don't use it with real funds.
