// Runs the built program in LiteSVM, a Solana runtime on your own machine.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AccountRole, appendTransactionMessageInstruction, createTransactionMessage, generateKeyPairSigner, lamports, pipe,
  setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners,
} from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";

const SYSTEM = "11111111111111111111111111111111";
const svm = new LiteSVM();
const [program, payer, from, to] = await Promise.all([1, 2, 3, 4].map(() => generateKeyPairSigner()));
svm.addProgramFromFile(program.address, "target/deploy/my_program.so");
for (const who of [payer, from]) svm.airdrop(who.address, lamports(1_000_000_000n));

/** Calls `send`, and returns the error code, or 0. */
async function send(data, { signed = true, target = to.address } = {}) {
  const accounts = [
    signed ? { address: from.address, role: AccountRole.WRITABLE_SIGNER, signer: from } : { address: from.address, role: AccountRole.WRITABLE },
    { address: target, role: AccountRole.WRITABLE },
    { address: SYSTEM, role: AccountRole.READONLY },
  ];
  svm.expireBlockhash();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m),
    (m) => appendTransactionMessageInstruction({ programAddress: program.address, accounts, data }, m),
  );
  const result = svm.sendTransaction(await signTransactionMessageWithSigners(message));
  return result instanceof FailedTransactionMetadata ? result.err().err().code : 0;
}

/** The instruction's number, then the lamports. */
function data(amount) {
  const bytes = new Uint8Array(9);
  new DataView(bytes.buffer).setBigUint64(1, amount, true);
  return bytes;
}

test("sends lamports", async () => {
  assert.equal(await send(data(5_000_000n)), 0);
  assert.equal(svm.getBalance(to.address), 5_000_000n);
});

test("refuses bad calls", async () => {
  assert.equal(await send(data(1n), { signed: false }), 10, "not signed");
  assert.equal(await send(data(1n), { target: from.address }), 2, "the same account twice");
  assert.equal(await send(data(1n).slice(0, 8)), 5, "short data");
  assert.equal(await send(new Uint8Array([9])), 5, "no such instruction");
  assert.equal(svm.getBalance(to.address), 5_000_000n);
});
