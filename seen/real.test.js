// The same with the real Squads program, as it is on mainnet. Fetch it first:
// solana program dump -u m SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf squads.so
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import {
  AccountRole, address, appendTransactionMessageInstructions, createTransactionMessage, generateKeyPairSigner, getAddressEncoder, getProgramDerivedAddress,
  lamports, pipe, setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners,
} from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";

const SQUADS = address("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf"), NOT_WHAT_YOU_SAW = 13;
const svm = new LiteSVM(), program = (await generateKeyPairSigner()).address, member = await generateKeyPairSigner();
const LEAN = process.env.LEAN;
svm.addProgramFromFile(program, LEAN ?? "target/deploy/seen.so");
svm.addProgramFromFile(SQUADS, process.env.SQUADS ?? "squads.so");
svm.airdrop(member.address, lamports(1_000_000_000_000n));
const sha = (...parts) => { const h = createHash("sha256"); for (const p of parts) h.update(p); return new Uint8Array(h.digest()) };
const tag = (name, kind = "account") => sha(`${kind}:${name}`).slice(0, 8), raw = (a) => getAddressEncoder().encode(a);
const says = (shown) => LEAN ? shown : join([0], sha(shown));
const number = (value, size) => Uint8Array.from({ length: size }, (_, i) => Number((BigInt(value) >> BigInt(8 * i)) & 255n));
const join = (...parts) => Uint8Array.from(parts.flatMap((p) => [...p]));
const find = (...seeds) => getProgramDerivedAddress({ programAddress: SQUADS, seeds: ["multisig", ...seeds] });
const put = (at, data) => svm.setAccount({ address: at, lamports: lamports(100_000_000n), data, executable: false, programAddress: SQUADS, space: BigInt(data.length) });

/** A multisig of three where two have to agree, with one open proposal: pay `amount` to `to`. */
async function squad(to, amount, n = 1n) {
  const key = randomBytes(32), [multisig, bump] = await find("multisig", key), members = [raw(member.address), randomBytes(32), randomBytes(32)].sort(Buffer.compare);
  put(multisig, join(tag("Multisig"), key, new Uint8Array(32), number(2, 2), number(0, 4), number(n, 8), number(0, 8), [0], [bump], number(3, 4), ...members.map((m) => join(m, [7])), new Uint8Array(32)));
  const [content, cbump] = await find(raw(multisig), "transaction", number(n, 8)), [proposal, pbump] = await find(raw(multisig), "transaction", number(n, 8), "proposal"), [vault, vbump] = await find(raw(multisig), "vault", [0]);
  put(content, join(tag("VaultTransaction"), raw(multisig), raw(member.address), number(n, 8), [cbump, 0, vbump], number(0, 4), [1, 1, 1], number(3, 4), raw(vault), to, new Uint8Array(32), number(1, 4), [2], number(2, 4), [0, 1], number(12, 4), number(2, 4), number(amount, 8), number(0, 4)));
  put(proposal, join(tag("Proposal"), raw(multisig), number(n, 8), [1], number(1, 8), [pbump], number(0, 12), new Uint8Array(288)));
  return { multisig, content, proposal };
}
async function approve(s, said) {
  const check = { programAddress: program, accounts: [s.proposal, s.content].map((address) => ({ address, role: AccountRole.READONLY })), data: said };
  const vote = { programAddress: SQUADS, accounts: [{ address: s.multisig, role: AccountRole.READONLY }, { address: member.address, role: AccountRole.WRITABLE_SIGNER, signer: member }, { address: s.proposal, role: AccountRole.WRITABLE }], data: join(tag("proposal_approve", "global"), [0]) };
  svm.expireBlockhash();
  const m = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(member, m), (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m), (m) => appendTransactionMessageInstructions(said ? [check, vote] : [vote], m));
  const r = svm.sendTransaction(await signTransactionMessageWithSigners(m));
  if (!(r instanceof FailedTransactionMetadata)) return { cu: r.computeUnitsConsumed() };
  const e = r.err(), inner = typeof e.err === "function" ? e.err() : e;
  return { code: inner.code, logs: r.meta().logs() };
}
const content = (s) => svm.getAccount(s.content).data;
/** The votes for it, as Squads wrote them down. */
const votes = (s) => { const d = svm.getAccount(s.proposal).data; return new DataView(d.buffer, d.byteOffset).getUint32(58, true) };
const friend = randomBytes(32), thief = randomBytes(32);

test("Squads counts the vote when the proposal is what the screen showed", async (t) => {
  const plain = await squad(friend, 5_000_000_000n), a = await approve(plain);
  assert.equal(a.code, undefined, a.logs?.join("\n"));
  assert.equal(votes(plain), 1);
  const s = await squad(friend, 5_000_000_000n), b = await approve(s, says(content(s)));
  assert.equal(b.code, undefined, b.logs?.join("\n"));
  assert.equal(votes(s), 1);
  t.diagnostic(`vote alone ${a.cu} CU, with the check ${b.cu} CU`);
});

test("a hacked computer shows a friend and proposes a thief", async () => {
  const s = await squad(thief, 5_000_000_000n), shown = content(s).slice(), at = Buffer.from(shown).indexOf(thief);
  shown.set(friend, at);
  assert.equal((await approve(s, says(shown))).code, NOT_WHAT_YOU_SAW);
  assert.equal(votes(s), 0, "no vote with the check");
  assert.equal((await approve(s)).code, undefined);
  assert.equal(votes(s), 1, "without the check, the thief gets the vote");
});
