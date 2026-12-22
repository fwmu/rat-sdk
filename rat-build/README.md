# rat-build

The build step of [rat-sdk](https://github.com/fwmu/rat-sdk), a small library for writing Solana programs in Rattle.

It takes out of your `.rt` files what only Rattle reads, such as contracts, so that Solana's own compiler can build the rest. It changes no other code. It doesn't check or prove anything: Rattle's compiler does that.

Experimental and unaudited. To start a program that uses it, run `npx rat-sdk my-program` or `pipx run rat-sdk my-program`.
