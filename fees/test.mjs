import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { AccountRole, appendTransactionMessageInstruction, createTransactionMessage, generateKeyPairSigner, getAddressEncoder, getProgramDerivedAddress, lamports, pipe, setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners } from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";

const svm = new LiteSVM(), SYSTEM = "11111111111111111111111111111111", TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const HOUR = 3_600n, T = 1_800_000_000n, M = 1_000_000n, FINE = 10n ** 12n, [TOO_BIG, NOT_SIGNED, WRONG_ACCOUNT] = [10, 11, 12];
const key = () => generateKeyPairSigner(), [program, payer] = await Promise.all([key(), key()]);
svm.addProgramFromFile(program.address, process.env.SO || "target/deploy/fees.so");
svm.airdrop(payer.address, lamports(1_000_000_000_000n));
const signs = (who) => ({ address: who.address, role: AccountRole.WRITABLE_SIGNER, signer: who }), plain = (who) => ({ address: who.address ?? who, role: AccountRole.WRITABLE }), reads = (who) => ({ address: who.address ?? who, role: AccountRole.READONLY });
const setTime = (t) => { const c = svm.getClock(); c.unixTimestamp = t; svm.setClock(c); }, encode = (a) => getAddressEncoder().encode(a);
let units = 0;
async function call(tag, accounts, ...numbers) {
  const data = Uint8Array.from([tag, ...numbers.flatMap((n) => [...(typeof n === "bigint" ? u64(n) : n)])]);
  svm.expireBlockhash();
  const m = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(payer, m), (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m), (m) => appendTransactionMessageInstruction({ programAddress: program.address, accounts, data }, m));
  const r = svm.sendTransaction(await signTransactionMessageWithSigners(m));
  if (r instanceof FailedTransactionMetadata) { const e = r.err(); try { return e.err().code ?? String(e); } catch { return String(e); } }
  units = Number(r.computeUnitsConsumed()); return "ok";
}
const put = (address, data, owner) => svm.setAccount({ address, data, executable: false, lamports: lamports(5_000_000n), programAddress: owner, space: BigInt(data.length) });
/** A mint. `extension` is a Token-2022 one, as its number and how long it is. */
async function coin(by, extension) {
  const at = (await key()).address, d = new Uint8Array(extension ? 166 + 4 + extension[1] : 82), v = new DataView(d.buffer);
  v.setBigUint64(36, 10n ** 15n, true); d[44] = 6; d[45] = 1;
  if (extension) { d[165] = 1; v.setUint16(166, extension[0], true); v.setUint16(168, extension[1], true); }
  put(at, d, by); return at;
}
const bal = (at) => svm.getBalance(at.address ?? at) ?? 0n, TOK = TOKEN_2022, CAP = 20_000_000n * M;
const pda = async (...seeds) => (await getProgramDerivedAddress({ programAddress: program.address, seeds }))[0];
const u64 = (n) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, n, true); return b; };
let now = T; const go = (s) => { now += BigInt(s); setTime(now); };
const setCoins = (w, n, owner = w.who.address, mint = w.pot.mint) => { const d = new Uint8Array(165); d.set(encode(mint)); d.set(encode(owner), 32); new DataView(d.buffer).setBigUint64(64, n, true); d[108] = 1; put(w.coins, d, TOK); w.has = n; };
const PROGRAMS = (await Promise.all([key(), key(), key()])).map((k) => k.address), LIST = Uint8Array.from([...PROGRAMS.flatMap((a) => [...encode(a)]), ...new Uint8Array(32)]);
async function pot(cap = CAP) {
  const mint = await coin(TOK), at = await pda("pot", encode(mint), createHash("sha256").update(u64(cap)).update(LIST).digest()); setTime(now);
  assert.equal(await call(0, [signs(payer), plain(at), reads(mint), reads(TOK), reads(SYSTEM)], cap, LIST), "ok"); return { mint, at, empty: bal(at) };
}
async function person(pot, n, sol = 1_000_000_000n) {
  const who = await key(), w = { who, pot, coins: (await key()).address }; svm.airdrop(who.address, lamports(sol)); setCoins(w, n); w.at = await pda("holder", encode(pot.at), encode(w.coins)); return w;
}
const join = (w, x = {}) => call(1, [x.as ?? signs(w.who), reads(w.pot.at), plain(x.at ?? w.at), reads(x.coins ?? w.coins), reads(TOK), reads(SYSTEM)]);
const look = (w, x = {}) => call(2, [plain(x.pot ?? w.pot.at), plain(x.at ?? w.at), reads(x.coins ?? w.coins), plain(x.to ?? w.who), reads(TOK)]);
const leave = (w) => call(3, [plain(w.pot.at), plain(w.at), reads(w.coins), signs(w.who), reads(TOK)]);
const fee = (p, n) => svm.airdrop(p.at, lamports(n));
const got = async (w, f = look) => { const b = bal(w.who); assert.equal(await f(w), "ok"); return bal(w.who) - b; };
const SOL = 1_000_000_000n, near = (a, b, why) => assert.ok(a <= b && b - a <= b / 100_000n + 2n, `${why}: ${a} for ${b}`);

test("hours count, and buying right before the payout gets nothing", async () => {
  const p = await pot(), [early, half, late] = await Promise.all([person(p, 1000n * M), person(p, 1000n * M), person(p, 1_000_000n * M)]);
  assert.equal(await join(early), "ok"); go(10n * HOUR); assert.equal(await join(half), "ok"); go(10n * HOUR); assert.equal(await join(late), "ok");
  for (const w of [early, half, late]) assert.equal(await look(w), "ok");
  fee(p, 3n * SOL); near(await got(early), 2n * SOL, "20 hours"); near(await got(half), SOL, "10 hours"); assert.equal(await got(late), 0n, "0 hours");
});
test("a sale starts the clock again, and what it cost goes to the others", async () => {
  const p = await pot(), [a, b] = [await person(p, 1000n * M), await person(p, 1000n * M)]; await join(a); await join(b); go(100n * HOUR); await look(a); await look(b);
  fee(p, 2n * SOL); setCoins(a, 250n * M); near(await got(a), SOL / 4n, "a quarter kept"); near(await got(b), SOL * 7n / 4n, "b's own half, and what a gave up");
  fee(p, SOL); assert.equal(await got(a), 0n, "a counts from zero"); near(await got(b), SOL, "all to b");
});
test("the same coins can't be counted in two wallets once anyone looks", async () => {
  const p = await pot(), [a, b, honest] = [await person(p, 1000n * M), await person(p, 0n), await person(p, 1000n * M)]; for (const w of [a, b, honest]) await join(w);
  go(50n * HOUR); setCoins(a, 0n); setCoins(b, 1000n * M); await look(a); await look(b); await look(honest); fee(p, SOL); assert.equal(await got(a), 0n); assert.equal(await got(b), 0n); near(await got(honest), SOL, "all to the one who held");
});
test("more coins bring the average down, and 60 days and the cap are the most", async () => {
  const p = await pot(100n * M), [a, b, c] = [await person(p, 10n * M), await person(p, 100n * M), await person(p, 100n * M)]; for (const w of [a, b, c]) await join(w);
  go(40n * HOUR); setCoins(a, 40n * M); await look(a); setCoins(b, 100_000n * M); svm.expireBlockhash(); // a: 40 coins at 10 hours. c: 100 at 40
  await look(c); fee(p, 44n * SOL / 10n); near(await got(a), 4n * SOL / 10n, "400 of 4400"); near(await got(c), 4n * SOL, "4000 of 4400");
  go(5000n * HOUR); setCoins(c, 100n * M); const q = await pot(1000n * M), [d, e] = [await person(q, 1000n * M), await person(q, 5000n * M)]; await join(d); go(3000n * HOUR); await join(e); await look(d); go(1440n * HOUR); await look(d); await look(e);
  fee(q, 2n * SOL); near(await got(d), SOL, "past 60 days and at 60 days count the same"); near(await got(e), SOL, "past the cap and at the cap too");
});
test("nobody can pass off something else", async () => {
  const p = await pot(), a = await person(p, 1000n * M), b = await person(p, 5n * M), other = await pot();
  assert.equal(await join(a, { as: reads(a.who) }), NOT_SIGNED); assert.equal(await join(a, { as: signs(b.who) }), WRONG_ACCOUNT); assert.equal(await join(a, { at: b.at }), WRONG_ACCOUNT);
  setCoins(a, 9n * M, undefined, other.mint); assert.equal(await join(a), WRONG_ACCOUNT); setCoins(a, 1000n * M); assert.equal(await join(a), "ok"); assert.notEqual(await join(a), "ok"); await join(b); go(10n * HOUR); await look(a); await look(b); fee(p, SOL);
  for (const x of [{ to: b.who }, { coins: b.coins }, { pot: other.at }]) assert.equal(await look(a, x), WRONG_ACCOUNT); assert.notEqual(await look(a, { at: p.at }), "ok"); assert.notEqual(await look(a, { at: a.coins }), "ok");
  setCoins(a, 1000n * M, b.who.address); assert.equal(await got(a), 0n, "an account that changed hands");
});
const used = (w, proof, x = {}) => call(4, [reads(x.pot ?? w.pot.at), plain(w.at), reads(proof)]), back = (w, as) => call(5, [as ?? signs(w.who), plain(w.at)]);
const record = async (program, who, kind = 1, size = 80) => { const at = (await key()).address, d = new Uint8Array(size); d[0] = kind; if (size > 32) d.set(encode(who), 1); put(at, d, program); return at; };
test("using our programs and coming back count, once each, and only with an account that says so", async () => {
  const p = await pot(), [a, b] = [await person(p, 1000n * M), await person(p, 1000n * M)]; await join(a); await join(b); const me = a.who.address, stranger = (await key()).address;
  for (const bad of [await record(stranger, me), await record(PROGRAMS[0], b.who.address), await record(PROGRAMS[0], me, 0), await record(PROGRAMS[0], me, 1, 32), await record(SYSTEM, me), a.coins]) assert.equal(await used(a, bad), WRONG_ACCOUNT);
  const mine = await record(PROGRAMS[0], me); assert.equal(await used(a, mine, { pot: (await pot()).at }), WRONG_ACCOUNT);
  for (let i = 0; i < 3; i++) assert.equal(await used(a, mine), "ok"); assert.equal(await used(a, await record(PROGRAMS[2], me)), "ok"); // 120
  assert.equal(await back(a, reads(a.who)), NOT_SIGNED); assert.equal(await back(a, signs(b.who)), WRONG_ACCOUNT);
  for (let i = 0; i < 5; i++) { for (let j = 0; j < 3; j++) assert.equal(await back(a), "ok"); go(24n * HOUR); } // 125
  await look(a); await look(b); fee(p, 225n * SOL / 100n); near(await got(a), 125n * SOL / 100n, "125 of 225"); near(await got(b), SOL, "100 of 225");
  for (let i = 0; i < 40; i++) { await back(a); go(24n * HOUR); } await look(a); await look(b); await look(a); await look(b);
  fee(p, 25n * SOL / 10n); near(await got(a), 15n * SOL / 10n, "no more than 30 days: 150 of 250"); near(await got(b), SOL, "100 of 250");
});
test("a wallet with no SOL waits until it can exist, and leaving takes everything", async () => {
  const p = await pot(), a = await person(p, 1000n * M, 3_000_000n); await join(a); go(5n * HOUR); await look(a);
  svm.setAccount({ address: a.who.address, data: new Uint8Array(), executable: false, lamports: lamports(0n), programAddress: SYSTEM, space: 0n });
  const least = svm.minimumBalanceForRentExemption(0n), part = least * 3n / 5n; fee(p, part); assert.equal(await got(a), 0n); fee(p, part); near(await got(a), 2n * part, "both parts");
  fee(p, SOL); const rent = bal(a.at); near(await got(a, leave) - rent, SOL, "the last part and the rent"); assert.equal(svm.getAccount(a.at)?.data?.length ?? 0, 0);
});
test("3,000 random moves: the pot always has what it owes, and pays out what came in", async () => {
  let seed = 7; const r = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff, Math.floor(seed / 0x7fffffff * n));
  const p = await pot(500n * M), all = []; let came = 0n, paid = 0n; for (let i = 0; i < 6; i++) all.push(await person(p, BigInt(r(1000)) * M));
  const inside = new Set(), num = (at, o) => { const d = svm.getAccount(at).data; return new DataView(d.buffer, d.byteOffset).getBigUint64(o, true); };
  for (let i = 0; i < 3000; i++) { const w = all[r(6)], k = r(10); go(r(200_000));
    if (k < 2) { const n = BigInt(1 + r(50_000_000)); fee(p, n); came += n; } else if (k < 4) setCoins(w, r(5) ? BigInt(r(1000)) * M + BigInt(r(999_999)) : 0n);
    else if (!inside.has(w)) { assert.equal(await join(w), "ok"); inside.add(w); } else if (k === 9 && !r(4)) { const rent = bal(w.at); paid += await got(w, leave) - rent; inside.delete(w); } else { if (k === 5) await back(w); else if (k === 6) assert.equal(await used(w, await record(PROGRAMS[r(3)], w.who.address)), "ok"); paid += await got(w); }
    const owes = num(p.at, 1 + 32 + 8 + 128 + 8), shares = num(p.at, 1 + 32 + 8 + 128); assert.ok(bal(p.at) - p.empty >= owes, "owes more than it has"); assert.equal(bal(p.at) - p.empty, came - paid, "lost count");
    assert.equal([...inside].reduce((n, x) => n + num(x.at, 1 + 96 + 16), 0n), shares, "shares don't add up"); }
  for (const w of inside) { const rent = bal(w.at); paid += await got(w, leave) - rent; } assert.ok(paid <= came && paid > came * 9n / 10n); assert.equal(num(p.at, 1 + 32 + 8 + 128), 0n); console.log(`came in ${came}, paid ${paid}; look costs ${units} units`);
});
