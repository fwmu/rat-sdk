// Runs the escrow on a real network: makes two coins, offers one for the other, and takes the offer.
//
//   node swap.js <program> <keypair.json> [rpc] [ws]
//
// The keypair pays, and needs about 0.05 SOL. Use devnet's, which is free. This refuses mainnet.
import { readFileSync } from "node:fs";
import { getCreateAccountInstruction, getTransferSolInstruction } from "@solana-program/system";
import {
  findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstructionAsync, getInitializeMint2Instruction, getMintSize, getMintToInstruction,
} from "@solana-program/token";
import {
  address, appendTransactionMessageInstructions, assertIsTransactionWithBlockhashLifetime, createKeyPairSignerFromBytes, createSolanaRpc,
  createSolanaRpcSubscriptions, createTransactionMessage, fetchEncodedAccount, generateKeyPairSigner, getAddressEncoder, getProgramDerivedAddress,
  getSignatureFromTransaction, pipe, sendAndConfirmTransactionFactory, setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
} from "@solana/kit";
import { make, readOffer, take } from "./escrow.js";

const [at, file, url = "https://api.devnet.solana.com", ws = url.replace("http", "ws")] = process.argv.slice(2);
if (!at || !file) throw new Error("Usage: node swap.js <program> <keypair.json> [rpc] [ws]");
const program = address(at);
const rpc = createSolanaRpc(url);
if ((await rpc.getGenesisHash().send()) === "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d") throw new Error("This is mainnet. The escrow is unaudited, so use devnet.");
const confirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions: createSolanaRpcSubscriptions(ws) });

const token = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const system = address("11111111111111111111111111111111");
const key = (of) => getAddressEncoder().encode(of);
const maker = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(file, "utf8"))));
const [taker, coinA, coinB] = await Promise.all([1, 2, 3].map(() => generateKeyPairSigner()));

async function send(what, payer, instructions) {
  const { value: latest } = await rpc.getLatestBlockhash().send();
  const signed = await signTransactionMessageWithSigners(pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  ));
  assertIsTransactionWithBlockhashLifetime(signed);
  await confirm(signed, { commitment: "confirmed" });
  console.log(`${what}: ${getSignatureFromTransaction(signed)}`);
}
const account = async (owner, mint) => (await findAssociatedTokenPda({ owner: owner.address, mint: mint.address, tokenProgram: token }))[0];
const held = async (where) => Number((await rpc.getTokenAccountBalance(where, { commitment: "confirmed" }).send()).value.amount);

const [makerA, makerB, takerA, takerB] = await Promise.all([account(maker, coinA), account(maker, coinB), account(taker, coinA), account(taker, coinB)]);
const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(getMintSize())).send();
const coin = (mint) => [
  getCreateAccountInstruction({ payer: maker, newAccount: mint, lamports: rent, space: getMintSize(), programAddress: token }),
  getInitializeMint2Instruction({ mint: mint.address, decimals: 0, mintAuthority: maker.address }),
];
const open = (owner, mint) => getCreateAssociatedTokenIdempotentInstructionAsync({ payer: maker, owner: owner.address, mint: mint.address });
await send("two coins", maker, [...coin(coinA), ...coin(coinB)]);
await send("their accounts", maker, [
  ...await Promise.all([open(maker, coinA), open(maker, coinB), open(taker, coinA), open(taker, coinB)]),
  getMintToInstruction({ mint: coinA.address, token: makerA, mintAuthority: maker, amount: 100n }),
  getMintToInstruction({ mint: coinB.address, token: takerB, mintAuthority: maker, amount: 100n }),
  getTransferSolInstruction({ source: maker, destination: taker.address, amount: 2_000_000n }),
]);

const id = crypto.getRandomValues(new Uint8Array(8));
const [offer, bump] = await getProgramDerivedAddress({ programAddress: program, seeds: ["offer", key(maker.address), id] });
const [vault, vaultBump] = await getProgramDerivedAddress({ programAddress: program, seeds: ["vault", key(offer)] });
const until = BigInt(Math.floor(Date.now() / 1000) + 3600);
await send("make: 40 of A for 25 of B", maker, [make(program,
  { maker, offer, vault, tokens: makerA, mint: coinA.address, token, system },
  { bump, vaultBump, id, give: 40n, price: 25n, wanted: coinB.address, until })]);
const deal = readOffer(program, await fetchEncodedAccount(rpc, offer, { commitment: "confirmed" }));
await send("take", taker, [take(program,
  { taker, maker: maker.address, offer, vault, takerGets: takerA, takerPays: takerB, makerGets: makerB, token },
  { most: deal.price, least: 40n })]);

const now = await Promise.all([makerA, makerB, takerA, takerB].map(held));
if (now.join() !== "60,25,40,75") throw new Error(`The balances are wrong: ${now}`);
if ((await fetchEncodedAccount(rpc, offer, { commitment: "confirmed" })).exists) throw new Error("The offer is still there");
console.log("The maker has 60 A and 25 B, the taker has 40 A and 75 B, and the offer is gone.");
