// Sets up the challenge in ../../CHALLENGE.md: locks every CHEESE there is in the escrow, for a price that nobody can pay.
//
//   node cheese.js <program> <keypair.json> [rpc] [ws]
import { readFileSync } from "node:fs";
import { getCreateAccountInstruction } from "@solana-program/system";
import {
  AuthorityType, findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstructionAsync, getInitializeMint2Instruction, getMintSize, getMintToInstruction, getSetAuthorityInstruction,
} from "@solana-program/token";
import {
  address, appendTransactionMessageInstructions, assertIsTransactionWithBlockhashLifetime, createKeyPairSignerFromBytes, createSolanaRpc,
  createSolanaRpcSubscriptions, createTransactionMessage, fetchEncodedAccount, generateKeyPairSigner, getAddressEncoder, getProgramDerivedAddress,
  getSignatureFromTransaction, pipe, sendAndConfirmTransactionFactory, setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
} from "@solana/kit";
import { make, readOffer } from "./escrow.js";

const [at, file, url = "https://api.devnet.solana.com", ws = url.replace("http", "ws")] = process.argv.slice(2);
if (!at || !file) throw new Error("Usage: node cheese.js <program> <keypair.json> [rpc] [ws]");
const program = address(at);
const rpc = createSolanaRpc(url);
if ((await rpc.getGenesisHash().send()) === "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d") throw new Error("This is mainnet. The escrow is unaudited, so use devnet.");
const confirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions: createSolanaRpcSubscriptions(ws) });

const token = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const system = address("11111111111111111111111111111111");
const key = (of) => getAddressEncoder().encode(of);
const maker = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(file, "utf8"))));
const [cheese, never] = await Promise.all([1, 2].map(() => generateKeyPairSigner()));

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
const UNTIL = BigInt(Date.UTC(2027, 0, 31, 23, 59, 59) / 1000);
const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(getMintSize())).send();
const coin = (mint) => [
  getCreateAccountInstruction({ payer: maker, newAccount: mint, lamports: rent, space: getMintSize(), programAddress: token }),
  getInitializeMint2Instruction({ mint: mint.address, decimals: 0, mintAuthority: maker.address }),
];
// Nobody can make more of this coin.
const end = (mint) => getSetAuthorityInstruction({ owned: mint.address, owner: maker, authorityType: AuthorityType.MintTokens, newAuthority: null });
const [tokens] = await findAssociatedTokenPda({ owner: maker.address, mint: cheese.address, tokenProgram: token });
await send("100 CHEESE, and a coin with no supply", maker, [
  ...coin(cheese),
  ...coin(never),
  await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: maker, owner: maker.address, mint: cheese.address }),
  getMintToInstruction({ mint: cheese.address, token: tokens, mintAuthority: maker, amount: 100n }),
  end(cheese),
  end(never),
]);

const id = new TextEncoder().encode("cheese01");
const [offer, bump] = await getProgramDerivedAddress({ programAddress: program, seeds: ["offer", key(maker.address), id] });
const [vault, vaultBump] = await getProgramDerivedAddress({ programAddress: program, seeds: ["vault", key(offer)] });
await send("lock it", maker, [make(program,
  { maker, offer, vault, tokens, mint: cheese.address, token, system },
  { bump, vaultBump, id, give: 100n, price: 1n, wanted: never.address, until: UNTIL })]);
console.log({ cheese: cheese.address, never: never.address, offer, vault });
console.log(readOffer(program, await fetchEncodedAccount(rpc, offer, { commitment: "confirmed" })));
