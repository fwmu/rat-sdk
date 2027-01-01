# Fees for holders

Shares the SOL that is sent to it among the people who hold a coin, by how long they have held. Written with rat-sdk.

- Your coins stay in your wallet. The program only reads the token account.
- Your share is your whole coins times the hours you have held them, for up to 60 days. It starts at nothing, so buying right before a payout earns nothing.
- It counts for 10% more for each of up to four programs that the pot names and you have used, and for 1% more for each day that you come back, up to 30.
- Send or sell any, and your hours start again. What you hadn't been paid yet shrinks with what you sold, and the rest goes to the others.
- Anyone can make the program look at any wallet. It always pays the wallet's owner.
- Nobody owns a pot. Nobody can change it, stop it or take from it.

## What to know before using it

- It sees a sale only when someone calls `look`. Coins that leave and come back between two looks go unnoticed, so someone has to call it often and at times that can't be guessed.
- The cap is for each wallet. A person with many wallets gets around it.
- The extras only multiply what someone holds, so using a program from an empty wallet gives nothing.
- Nobody has audited it. It hasn't been on devnet or mainnet yet.

## Calls

| | |
|---|---|
| `open` | Makes a pot for a coin. SOL that arrives at its address is shared. |
| `join` | A holder signs up, once, with their token account. |
| `used` | Shows an account that one of the named programs keeps for the holder. |
| `back` | The holder comes back. Each day counts once. |
| `look` | Counts the coins again and pays what is due. Needs no signature. |
| `leave` | Pays what is due and gives the rent back. |

## Test

`cargo build-sbf --arch v3 --tools-version v1.59 && npm i && npm test`. One of the tests makes 3,000 random moves and checks after each that the pot has what it owes.
