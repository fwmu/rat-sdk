// Uses the TypeScript client that `npx rat-sdk client` makes for the escrow, against the real
// program and the real SPL Token program.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  appendTransactionMessageInstruction, createTransactionMessage, generateKeyPairSigner, getAddressDecoder, getAddressEncoder,
  getProgramDerivedAddress, lamports, pipe, setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners,
} from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";
import { client } from "../../starter/npm/client.js";
import { cancel, make, readOffer, take } from "./escrow.js";

const token = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const system = "11111111111111111111111111111111";
const svm = new LiteSVM();
const [program, maker, taker, mintA, mintB, ...held] = await Promise.all(Array.from({ length: 9 }, () => generateKeyPairSigner()));
const [makerA, makerB, takerA, takerB] = held.map((h) => h.address);
svm.addProgramFromFile(program.address, "../../escrow/target/deploy/escrow.so");
for (const who of [maker, taker]) svm.airdrop(who.address, lamports(1_000_000_000n));

const key = (at) => getAddressEncoder().encode(at);
function put(address, data) {
  svm.setAccount({ address, data, executable: false, lamports: lamports(3_000_000n), programAddress: token, space: BigInt(data.length) });
}
function coin(at) {
  const data = new Uint8Array(82);
  new DataView(data.buffer).setBigUint64(36, 1_000_000n, true);
  data.set([6, 1], 44);
  put(at, data);
}
function tokens(at, mint, owner, amount) {
  const data = new Uint8Array(165);
  data.set(key(mint)), data.set(key(owner), 32);
  new DataView(data.buffer).setBigUint64(64, amount, true);
  data[108] = 1;
  put(at, data);
}
const amount = (at) => new DataView(new Uint8Array(svm.getAccount(at).data).buffer).getBigUint64(64, true);
const alive = (at) => { const a = svm.getAccount(at); return a.exists && a.lamports > 0n; };

async function send(payer, instruction) {
  svm.expireBlockhash();
  const result = svm.sendTransaction(await signTransactionMessageWithSigners(pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m),
    (m) => appendTransactionMessageInstruction(instruction, m),
  )));
  return result instanceof FailedTransactionMetadata ? result.err().err().code : 0;
}

async function offer(id) {
  const [at, bump] = await getProgramDerivedAddress({ programAddress: program.address, seeds: ["offer", key(maker.address), id] });
  const [vault, vaultBump] = await getProgramDerivedAddress({ programAddress: program.address, seeds: ["vault", key(at)] });
  const until = svm.getClock().unixTimestamp + 60n;
  assert.equal(await send(maker, make(program.address,
    { maker, offer: at, vault, tokens: makerA, mint: mintA.address, token, system },
    { bump, vaultBump, id, give: 40n, price: 25n, wanted: mintB.address, until })), 0);
  const deal = readOffer(program.address, svm.getAccount(at));
  assert.deepEqual(deal, { maker: maker.address, vault, mint: mintB.address, price: 25n, until, id, bump: new Uint8Array([bump]) });
  return { at, vault };
}

coin(mintA.address), coin(mintB.address);
tokens(makerA, mintA.address, maker.address, 100n), tokens(makerB, mintB.address, maker.address, 0n);
tokens(takerA, mintA.address, taker.address, 0n), tokens(takerB, mintB.address, taker.address, 100n);

test("makes, reads and takes an offer", async () => {
  const { at, vault } = await offer(new Uint8Array(8).fill(1));
  const accounts = { taker, maker: maker.address, offer: at, vault, takerGets: takerA, takerPays: takerB, makerGets: makerB, token };
  assert.equal(await send(taker, take(program.address, accounts, { most: 24n, least: 40n })), 14, "too expensive");
  assert.equal(await send(taker, take(program.address, accounts, { most: 25n, least: 40n })), 0);
  assert.deepEqual([makerA, makerB, takerA, takerB].map(amount), [60n, 25n, 40n, 75n]);
  assert(!alive(at) && !alive(vault));
});

test("cancels an offer", async () => {
  const { at, vault } = await offer(new Uint8Array(8).fill(2));
  assert.equal(amount(makerA), 20n);
  assert.equal(await send(maker, cancel(program.address, { maker, offer: at, vault, tokens: makerA, token })), 0);
  assert.equal(amount(makerA), 60n);
  assert(!alive(at) && !alive(vault));
});

test("refuses values that don't fit", () => {
  const accounts = { maker, offer: makerA, vault: makerA, tokens: makerA, mint: makerA, token, system };
  const data = { bump: 1, vaultBump: 1, id: new Uint8Array(8), give: 1n, price: 1n, wanted: makerA, until: 1n };
  make(program.address, accounts, data);
  for (const wrong of [{ bump: 256 }, { id: new Uint8Array(7) }, { give: -1n }, { give: 1n << 64n }, { until: 1n << 63n }]) {
    assert.throws(() => make(program.address, accounts, { ...data, ...wrong }), undefined, Object.keys(wrong)[0]);
  }
});

test("refuses accounts that don't hold an offer", () => {
  const data = new Uint8Array(122);
  data[0] = 1;
  const good = { programAddress: program.address, data };
  assert.equal(readOffer(program.address, good).maker, getAddressDecoder().decode(new Uint8Array(32)));
  assert.throws(() => readOffer(program.address, { ...good, programAddress: token }), /doesn't hold an Offer/);
  assert.throws(() => readOffer(program.address, { ...good, data: data.slice(1) }), /doesn't hold an Offer/);
  assert.throws(() => readOffer(program.address, { ...good, data: new Uint8Array(122) }), /doesn't hold an Offer/);
});

test("refuses comments that differ from the code", () => {
  const source = readFileSync("../../escrow/src/lib.rt", "utf8");
  const edits = [
    ["/// data: [most: u64, least: u64]", "/// data: [most: u64]", /take: the data differs/],
    ["give: u64, price: u64", "give: u64, price: i64", /make: the data differs/],
    ["id: [u8; 8], give", "id: [u8; 9], give", /make: the data differs/],
    ["tokens: mut, mint, token, system]", "tokens: mut, mint, token]", /make: it takes 7 accounts, but the comment lists 6/],
    ["taker_gets: mut, taker_pays: mut", "taker_pays: mut, taker_gets: mut", /take: the accounts differ/],
    ["/// accounts: [taker: signer mut", "/// accounts: [taker: mut signer nut", /can't read the account/],
    ["/// data: []\n", "", /cancel: it needs a line above it like `\/\/\/ data/],
    ["args.u64()?, args.u64()?);\n    args.end()?;", "args.u64()?, args.u64()?);", /take: it must finish with/],
    ["price: U64,", "price: Other,", /Offer.price: can't read the type `Other`/],
    ["    2 => cancel,", "    2 => cancel_all,", /cancel_all: there must be one/],
  ];
  for (const [from, to, error] of edits) {
    assert.equal(source.split(from).length, 2, from);
    assert.throws(() => client(source.replace(from, to)), error);
  }
});
