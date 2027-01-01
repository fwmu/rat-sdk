// Votes, and tries to cheat, in LiteSVM, a Solana runtime on your own machine.
// LEAN=lean/seen.so runs them on the version in Lean, which is given the whole proposal in place of its hash.
// The vote itself is a transfer of 1 lamport here: what counts is whether it goes through together with the check.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import {
  AccountRole, address, appendTransactionMessageInstructions, createTransactionMessage, generateKeyPairSigner, getAddressDecoder, lamports, pipe,
  setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners,
} from "@solana/kit";
import { FailedTransactionMetadata, InstructionErrorFieldless, LiteSVM } from "litesvm";

const SYSTEM = "11111111111111111111111111111111", SQUADS = "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf";
const NOT_SQUADS = 10, NOT_A_PROPOSAL = 11, OTHER_PROPOSAL = 12, NOT_WHAT_YOU_SAW = 13, ERR_ACCOUNTS = 1, ERR_DUPLICATE = 2, ERR_DATA = 5;
const svm = new LiteSVM(), program = (await generateKeyPairSigner()).address, payer = await generateKeyPairSigner();
const LEAN = process.env.LEAN;
svm.addProgramFromFile(program, LEAN ?? "target/deploy/seen.so");
svm.airdrop(payer.address, lamports(1_000_000_000_000n));

const sha = (...parts) => { const h = createHash("sha256"); for (const p of parts) h.update(p); return new Uint8Array(h.digest()) };
const tag = (name) => sha(`account:${name}`).slice(0, 8);
const number = (value, size) => Uint8Array.from({ length: size }, (_, i) => Number((BigInt(value) >> BigInt(8 * i)) & 255n));
const join = (...parts) => Uint8Array.from(parts.flatMap((p) => [...p]));
/** What the signer signs about the proposal on their screen. */
const says = (shown) => LEAN ? shown : join([0], sha(shown));
const fresh = () => getAddressDecoder().decode(randomBytes(32));
function put(data, owner = SQUADS) {
  const at = fresh();
  svm.setAccount({ address: at, lamports: lamports(100_000_000n), data, executable: false, programAddress: address(owner), space: BigInt(data.length) });
  return at;
}
/** A proposal as Squads keeps it: which multisig, which number, that it's open, and nobody's vote yet. */
const proposal = (multisig, n, name = "Proposal") => join(tag(name), multisig, number(n, 8), [1], number(0, 8), [255], number(0, 12));
/** What it does: one transfer of `amount` from the vault to `to`. */
const content = (multisig, n, to, amount, name = "VaultTransaction") => join(
  tag(name), multisig, randomBytes(32), number(n, 8), [255, 0, 254], number(0, 4), [1, 1, 1], number(3, 4), randomBytes(32), to, new Uint8Array(32),
  number(1, 4), [2], number(2, 4), [0, 1], number(12, 4), number(2, 4), number(amount, 8), number(0, 4),
);
async function vote(p, c, said, { first = true, accounts, data } = {}) {
  const voted = fresh();
  const check = { programAddress: program, accounts: accounts ?? [{ address: p, role: AccountRole.READONLY }, { address: c, role: AccountRole.READONLY }], data: data ?? said };
  const approval = { programAddress: SYSTEM, accounts: [{ address: payer.address, role: AccountRole.WRITABLE_SIGNER, signer: payer }, { address: voted, role: AccountRole.WRITABLE }], data: join(number(2, 4), number(1_000_000, 8)) };
  svm.expireBlockhash();
  const m = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(payer, m), (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m), (m) => appendTransactionMessageInstructions(first ? [check, approval] : [approval, check], m));
  const r = svm.sendTransaction(await signTransactionMessageWithSigners(m)), passed = !(r instanceof FailedTransactionMetadata);
  assert.equal((svm.getBalance(voted) ?? 0n) > 0n, passed, "there is a vote exactly when the check passes");
  if (passed) return "voted";
  const e = r.err(), inner = typeof e.err === "function" ? e.err() : e;
  return inner.code ?? inner;
}
const squad = randomBytes(32), friend = randomBytes(32), thief = randomBytes(32);

test("a vote goes through when the proposal is what the screen showed", async (t) => {
  const seen = content(squad, 42, friend, 5_000_000_000n);
  assert.equal(await vote(put(proposal(squad, 42)), put(seen), says(seen)), "voted");
  assert.equal(await vote(put(proposal(squad, 42)), put(seen), says(seen), { first: false }), "voted");
  const settings = content(squad, 7, friend, 1n, "ConfigTransaction");
  assert.equal(await vote(put(proposal(squad, 7)), put(settings), says(settings)), "voted");
  for (const extra of LEAN ? [0, 1, 2, 3, 4, 5, 6, 7, 700] : [0, 1, 900, 9_000]) { const long = join(seen, randomBytes(extra)); assert.equal(await vote(put(proposal(squad, 42)), put(long), says(long)), "voted") }
});

test("there is no vote when the proposal does something else", async () => {
  const shown = content(squad, 42, friend, 5_000_000_000n), p = put(proposal(squad, 42));
  for (const real of [content(squad, 42, thief, 5_000_000_000n), content(squad, 42, friend, 5_000_000_001n)])
    for (const first of [true, false]) assert.equal(await vote(p, put(real), says(shown), { first }), NOT_WHAT_YOU_SAW);
});

test("any single byte that differs is noticed", async () => {
  const shown = content(squad, 42, friend, 5_000_000_000n), p = put(proposal(squad, 42));
  for (let i = 0; i < shown.length; i++) {
    const real = shown.slice(); real[i] ^= 1 << (i % 8);
    const why = i < 8 ? NOT_A_PROPOSAL : i < 40 || (i >= 72 && i < 80) ? OTHER_PROPOSAL : NOT_WHAT_YOU_SAW;
    assert.equal(await vote(p, put(real), says(shown)), why, `byte ${i}`);
  }
});

test("the content of another proposal doesn't help", async () => {
  const good = content(squad, 42, friend, 1n), g = put(good);
  assert.equal(await vote(put(proposal(squad, 43)), g, says(good)), OTHER_PROPOSAL);
  assert.equal(await vote(put(proposal(thief, 42)), g, says(good)), OTHER_PROPOSAL);
});

test("nor do accounts that aren't from Squads, or are something else", async () => {
  const good = content(squad, 42, friend, 1n), g = put(good), p = put(proposal(squad, 42)), h = says(good);
  assert.equal(await vote(p, put(good, SYSTEM), h), NOT_SQUADS);
  assert.equal(await vote(put(proposal(squad, 42), program), g, h), NOT_SQUADS);
  assert.equal(await vote(g, p, says(proposal(squad, 42))), NOT_A_PROPOSAL);
  assert.equal(await vote(p, p, h), LEAN ? InstructionErrorFieldless.InvalidAccountData : ERR_DUPLICATE);
  const batch = content(squad, 42, friend, 1n, "Batch");
  assert.equal(await vote(p, put(batch), says(batch)), NOT_A_PROPOSAL, "a batch keeps what it does in other accounts");
  for (const size of [0, 7, 8, 39, 40, 79]) { const short = good.slice(0, size); assert.equal(await vote(p, put(short), says(short)), NOT_A_PROPOSAL) }
  for (const size of [0, 7, 39, 47]) assert.equal(await vote(put(proposal(squad, 42).slice(0, size)), g, h), NOT_A_PROPOSAL);
});

test("nor do instructions of the wrong shape", async () => {
  const good = content(squad, 42, friend, 1n), g = put(good), p = put(proposal(squad, 42)), h = says(good);
  for (const data of [[], [0], h.slice(1), h.slice(0, -1), join(h, [0]), join([1], h)]) assert.equal(await vote(p, g, h, { data: Uint8Array.from(data) }), LEAN ? NOT_WHAT_YOU_SAW : ERR_DATA);
  const r = (address) => ({ address, role: AccountRole.READONLY });
  for (const accounts of [[], [r(p)], [r(p), r(g), r(SYSTEM)]]) assert.equal(await vote(p, g, h, { accounts }), LEAN ? InstructionErrorFieldless.NotEnoughAccountKeys : ERR_ACCOUNTS);
});
