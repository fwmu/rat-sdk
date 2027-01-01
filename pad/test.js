// Trades on the launchpad in LiteSVM, a Solana runtime on your own machine.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AccountRole, address, appendTransactionMessageInstructions, createTransactionMessage, generateKeyPairSigner, getAddressDecoder, getAddressEncoder,
  getProgramDerivedAddress, lamports, pipe, setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners,
} from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";

const SYSTEM = "11111111111111111111111111111111";
const PLATFORM = process.env.PLATFORM ?? "FeMvdbFxcuR77YFf4513acyG5ZkQifwSC4bZVjKVnKig";
const svm = new LiteSVM();
const program = (await generateKeyPairSigner()).address;
svm.addProgramFromFile(program, "target/deploy/ratpad.so");

const bytes = (where) => new Uint8Array(getAddressEncoder().encode(where));
const text = (raw) => getAddressDecoder().decode(raw);
const number = (value, size) => Array.from({ length: size }, (_, i) => Number((BigInt(value) >> BigInt(8 * i)) & 255n));
const own = async (...seeds) => (await getProgramDerivedAddress({ programAddress: program, seeds }))[0];
const signs = (who) => ({ address: who.address, role: AccountRole.WRITABLE_SIGNER, signer: who });
const plain = (where) => ({ address: where.address ?? where, role: AccountRole.WRITABLE });
const reads = (where) => ({ address: where, role: AccountRole.READONLY });
const payer = await person();

async function person(sol = 1_000n) {
  const who = await generateKeyPairSigner();
  svm.airdrop(who.address, lamports(sol * 1_000_000_000n));
  return who;
}
/** Sends instructions. Returns the compute units they used, or the error code as `{ code }`. `payer` pays the fee, so that balances stay easy to check. */
async function send(...instructions) {
  svm.expireBlockhash();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const result = svm.sendTransaction(await signTransactionMessageWithSigners(message));
  if (!(result instanceof FailedTransactionMetadata)) return Number(result.computeUnitsConsumed());
  const error = result.err();
  return { code: typeof error.err === "function" ? error.err().code : undefined };
}
const call = (tag, accounts, data = []) => ({ programAddress: program, accounts, data: Uint8Array.from([tag, ...data]) });
const worked = (used) => assert.equal(typeof used, "number", JSON.stringify(used));
const failed = (result) => assert.equal(typeof result, "object", `it worked, with ${result} compute units`);
const balance = (where) => svm.getBalance(where.address ?? where) ?? 0n;
let seed = 5;
const random = (n) => { seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e37 >>> 0; return Math.floor(seed / 2 ** 32 * n); };

const TOKEN = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", ASSOCIATED = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const [NOT_SIGNED, NOT_MAKER, WRONG_ACCOUNT, BAD_NUMBER, TOO_MUCH, BAD_PRICE, BAD_NAME] = [10, 11, 12, 13, 14, 15, 16];
const START_SOL = 30_000_000_000n, START_TOKENS = 1_073_000_000_000_000n, END = 279_900_000_000_000n, POOL = 206_900_000_000_000n, LEAST = 1_000_000_000_000n, SUPPLY = 10n ** 15n, MAX = 2n ** 64n - 1n;

const wallet = async (who, mint) => (await getProgramDerivedAddress({ programAddress: ASSOCIATED, seeds: [bytes(who.address), bytes(TOKEN), bytes(mint)] }))[0];
const words = (name, size) => [...new TextEncoder().encode(name), ...new Array(size)].slice(0, size).map((c) => c ?? 0);
const board = await own("board");
const many = () => { const a = svm.getAccount(board); return a?.data?.length ? new DataView(a.data.buffer, a.data.byteOffset).getUint32(1, true) : 0; };
async function places(maker, id = 0, n = many()) {
  const mint = await own("mint", bytes(maker.address), Uint8Array.from(number(id, 4)));
  return { maker, id, mint, n, coin: await own("coin", Uint8Array.from(number(n, 4))), vault: await own("vault", bytes(mint)) };
}
const make = (c, name = "Big Cheese", ticker = "BRIE") => send({ programAddress: "ComputeBudget111111111111111111111111111111", data: Uint8Array.from([2, ...number(400_000, 4)]) }, call(0, [signs(c.maker), plain(c.mint), plain(c.coin), plain(c.vault), plain(c.board ?? board), reads(c.token ?? TOKEN), reads(SYSTEM)], [...number(c.id, 4), ...words(name, 24), ...words(ticker, 8)]));
async function join(who, mint) {
  const to = await wallet(who, mint);
  worked(await send({ programAddress: ASSOCIATED, accounts: [signs(who), plain(to), reads(who.address), reads(mint), reads(SYSTEM), reads(TOKEN)], data: Uint8Array.of(1) }));
  return to;
}
const buy = async (c, who, amount, most = MAX, to) => send(call(1, [signs(who), plain(c.coin), reads(c.mint), plain(c.vault), plain(to ?? await wallet(who, c.mint)), reads(TOKEN), reads(SYSTEM)], [...number(amount, 8), ...number(most, 8)]));
const sell = async (c, who, amount, least = 0n, from) => send(call(2, [signs(who), plain(c.coin), reads(c.mint), plain(c.vault), plain(from ?? await wallet(who, c.mint)), reads(TOKEN)], [...number(amount, 8), ...number(least, 8)]));
const take = (c, who = c.maker) => send(call(3, [signs(who), plain(c.coin)]));
const collect = (c, to = PLATFORM) => send(call(4, [plain(to), plain(c.coin)]));
const held = (where) => { const d = svm.getAccount(where).data; return new DataView(d.buffer, d.byteOffset).getBigUint64(64, true); };
function read(c) {
  const d = svm.getAccount(c.coin).data, v = new DataView(d.buffer, d.byteOffset, d.length), u64 = (at) => v.getBigUint64(at, true), name = (from, to) => new TextDecoder().decode(d.slice(from, to)).replace(/\0+$/, "");
  assert.equal(d.length, 4123);
  const u32 = (at) => v.getUint32(at, true), candles = (from) => Array.from({ length: 96 }, (_, i) => { const p = from + 20 * i; return { minute: u32(p), high: u32(p + 4), low: u32(p + 8), close: u32(p + 12), volume: u32(p + 16) }; });
  return {
    maker: text(d.slice(1, 33)), mint: text(d.slice(33, 65)), vault: text(d.slice(65, 97)), number: u32(97), pool: d[102] === 1, name: name(103, 127), ticker: name(127, 135), made: u64(135),
    sol: u64(143), tokens: u64(151), fees: u64(159), owed: u64(167), trades: u32(175), prices: Array.from({ length: 24 }, (_, i) => u32(179 + 4 * i)),
    minutes: u32(275), candles: candles(279), quarters: u32(2199), long: candles(2203),
  };
}
/** The SOL that has to be in the coin's account, besides its rent. */
const owed_ = (s) => s.sol - (s.pool ? 0n : START_SOL) + s.fees + s.owed;
const percent = (n) => (n + 99n) / 100n;
/** What a trade costs or pays, and its fee, worked out with big numbers. */
const cost = (s, amount) => { const n = (amount * s.sol) / (s.tokens - amount) + 1n; return [n, percent(n)]; };
const pays = (s, amount) => { const n = (amount * s.sol) / (s.tokens + amount); return [n, percent(n)]; };
async function coin() {
  const c = await places(await person());
  worked(await make(c));
  return { ...c, rent: balance(c.coin) };
}

test("makes a coin, buys it and sells it", async (t) => {
  const c = await places(await person()), made = await make(c), ann = await person();
  worked(made);
  let s = read(c);
  assert.deepEqual([s.maker, s.mint, s.vault, s.name, s.ticker, s.pool, s.sol, s.tokens], [c.maker.address, c.mint, c.vault, "Big Cheese", "BRIE", false, START_SOL, START_TOKENS]);
  assert.equal(held(c.vault), SUPPLY);
  const mint = svm.getAccount(c.mint).data;
  assert.deepEqual([mint[0], mint[46]], [0, 0], "nobody can mint more, or freeze it");
  const inside = Buffer.from(mint).toString("latin1");
  for (const w of ["Big Cheese", "BRIE", `https://launch.ratsdk.fun/c/${Buffer.from(bytes(c.mint)).toString("hex")}`]) assert.ok(inside.includes(w), `${w} is in the mint, where wallets look`);
  const rent = balance(c.coin), to = await join(ann, c.mint), amount = 10n ** 13n, [price, fee] = cost(s, amount), before = balance(ann);
  assert.deepEqual(await buy(c, ann, amount, price + 2n * fee - 1n), { code: BAD_PRICE });
  const used = [await buy(c, ann, amount, price + 2n * fee)];
  assert.equal(before - balance(ann), price + 2n * fee);
  assert.equal(held(to), amount);
  s = read(c);
  assert.equal(balance(c.coin), rent + owed_(s));
  const [back, less] = pays(s, amount);
  assert.deepEqual(await sell(c, ann, amount, back - 2n * less + 1n), { code: BAD_PRICE });
  used.push(await sell(c, ann, amount, back - 2n * less));
  used.forEach(worked);
  assert.ok(balance(ann) < before, "nobody gets rich from going in and out");
  assert.equal(balance(c.coin), rent + owed_(read(c)));
  const [had, fees] = [balance(c.maker), read(c).fees];
  assert.equal(fees, fee + less);
  assert.equal(read(c).owed, fees, "the launchpad gets as much as the maker");
  assert.deepEqual(await take(c, ann), { code: NOT_MAKER });
  worked(await take(c));
  assert.equal(balance(c.maker), had + fees);
  worked(await take(c));
  assert.equal(balance(c.maker), had + fees, "once");
  t.diagnostic(`compute units: make ${made}, buy ${used[0]}, sell ${used[1]}`);
});

test("sells out, and becomes a pool at the same price that can pay everyone", async () => {
  const c = await coin(), [ann, bob] = [await person(50_000n), await person(50_000n)], to = await join(ann, c.mint);
  await join(bob, c.mint);
  assert.deepEqual(await buy(c, ann, START_TOKENS - END + 1n), { code: TOO_MUCH });
  worked(await buy(c, ann, START_TOKENS - END));
  const s = read(c), last = s.prices[1];
  assert.deepEqual([s.pool, s.tokens], [true, POOL]);
  assert.equal(held(c.vault), POOL);
  assert.equal(balance(c.coin), c.rent + owed_(s));
  const now = Number((s.sol * 10n ** 10n) / s.tokens);
  assert.ok(Math.abs(now / last - 1) < 0.002, `the price went from ${last} to ${now}`);
  assert.deepEqual(await buy(c, bob, POOL - LEAST + 1n), { code: TOO_MUCH });
  worked(await buy(c, bob, POOL - LEAST));
  worked(await sell(c, bob, POOL - LEAST));
  worked(await sell(c, ann, held(to)));
  const end = read(c);
  assert.equal(end.tokens, SUPPLY);
  assert.ok(end.sol > 0n);
  assert.equal(balance(c.coin), c.rent + owed_(end));
});

test("3,000 random trades match the math, and the coin always has its SOL", async (t) => {
  const c = await coin(), people = await Promise.all([1, 2, 3, 4].map(() => person(100_000n))), bags = [];
  for (const who of people) bags.push(await join(who, c.mint));
  let [pools, refused, most] = [0, 0, 0];
  for (let i = 0; i < 3_000; i++) {
    const n = random(4), s = read(c), has = held(bags[n]), buys = random(100) < (i < 1_500 ? 62 : 45), end = s.pool ? LEAST : END;
    const some = BigInt(Math.floor(10 ** (random(1_500) / 100))) + BigInt(random(3)), amount = random(40) ? some : buys ? s.tokens - end : has, before = balance(people[n]);
    const used = buys ? await buy(c, people[n], amount) : await sell(c, people[n], amount), now = read(c);
    const possible = amount > 0n && (buys ? amount <= s.tokens - end : amount <= has), [moved, fee] = !possible ? [0n, 0n] : buys ? cost(s, amount) : pays(s, amount);
    if (!possible || (!buys && 2n * fee > moved)) {
      failed(used);
      refused++;
      assert.equal(balance(people[n]), before);
      assert.deepEqual(now, s);
    } else {
      worked(used);
      most = Math.max(most, used);
      assert.equal(balance(people[n]) - before, buys ? -moved - 2n * fee : moved - 2n * fee);
      assert.equal(held(bags[n]), buys ? has + amount : has - amount);
      assert.deepEqual([now.fees, now.owed], [s.fees + fee, s.owed + fee]);
      assert.equal(now.trades, s.trades + 1);
      if (now.pool === s.pool) assert.ok(now.sol * now.tokens >= s.sol * s.tokens);
      if (!random(20)) {
        const had = balance(PLATFORM);
        worked(await collect(c));
        assert.equal(balance(PLATFORM), had + now.owed);
        now.owed = 0n;
      }
    }
    assert.equal(balance(c.coin), c.rent + owed_(now));
    assert.equal(bags.reduce((sum, bag) => sum + held(bag), held(c.vault)), SUPPLY);
    pools += now.pool;
  }
  assert.ok(pools > 100 && refused > 20, `${pools} trades in the pool, ${refused} refused`);
  t.diagnostic(`a trade takes at most ${most} compute units; ${refused} were refused, and ${pools} were in the pool`);
});

test("refuses cheats", async () => {
  const c = await coin(), other = await coin(), [ann, thief] = [await person(), await person()], to = await join(ann, c.mint), bag = await join(thief, c.mint);
  await join(thief, other.mint);
  const e6 = 10n ** 12n;
  worked(await buy(c, ann, e6));
  worked(await buy(other, thief, e6));
  assert.deepEqual(await buy(c, ann, 0n), { code: BAD_NUMBER });
  assert.deepEqual(await sell(c, ann, 0n), { code: BAD_NUMBER });
  assert.deepEqual(await buy(c, ann, MAX), { code: TOO_MUCH });
  assert.deepEqual(await sell(c, ann, MAX), { code: TOO_MUCH });
  failed(await sell(c, thief, e6, 0n, to));
  failed(await sell(c, thief, 1n, 0n, bag));
  failed(await sell(c, thief, e6, 0n, await wallet(thief, other.mint)));
  assert.deepEqual(await sell({ ...c, vault: other.vault }, thief, e6, 0n, await wallet(thief, other.mint)), { code: WRONG_ACCOUNT });
  assert.deepEqual(await buy({ ...c, vault: other.vault }, thief, e6), { code: WRONG_ACCOUNT });
  assert.deepEqual(await sell({ ...c, vault: bag }, ann, e6), { code: WRONG_ACCOUNT });
  failed(await buy(c, ann, e6, MAX, c.vault));
  failed(await buy({ ...c, coin: c.vault }, ann, e6));
  const accounts = [plain(ann), plain(c.coin), plain(c.vault), plain(to), reads(TOKEN)];
  accounts.splice(2, 0, reads(c.mint));
  assert.deepEqual(await send(call(2, accounts, [...number(e6, 8), ...number(0, 8)])), { code: NOT_SIGNED });
  assert.deepEqual(await send(call(1, [...accounts, reads(SYSTEM)], [...number(e6, 8), ...number(MAX, 8)])), { code: NOT_SIGNED });
  assert.deepEqual(await send(call(3, [plain(c.maker), plain(c.coin)])), { code: NOT_SIGNED });
  failed(await make(c));
  const next = await places(c.maker, 1);
  for (const [name, ticker] of [["", "A"], ["A", ""], [" A", "A"], ["A  B", "A"], ["A\nB", "A"], ["Ann\u0430", "A"], ["<b>", "A"], ["A", "a"], ["A", "A B"], ["A\0B", "A"]]) assert.deepEqual(await make(next, name, ticker), { code: BAD_NAME }, `${name}, ${ticker}`);
  assert.deepEqual(await make({ ...next, vault: c.vault }), { code: WRONG_ACCOUNT });
  svm.airdrop(next.mint, lamports(1n));
  svm.airdrop(next.coin, lamports(5_000_000n));
  assert.deepEqual(await make({ ...next, board: c.coin }), { code: WRONG_ACCOUNT });
  assert.deepEqual(await make({ ...next, token: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" }), { code: WRONG_ACCOUNT });
  assert.deepEqual(await make(await places(c.maker, 1, many() + 1)), { code: WRONG_ACCOUNT }, "a number can't be skipped");
  assert.deepEqual(await buy({ ...c, mint: other.mint }, ann, e6, MAX, to), { code: WRONG_ACCOUNT });
  assert.deepEqual(await collect(c, thief), { code: WRONG_ACCOUNT });
  worked(await make(next, "Twenty four letters long", "ABCDEFGH"));
  assert.equal(read(next).name, "Twenty four letters long");
});

test("the launchpad's wallet gets its fees, and can never stop a trade", async () => {
  const s2 = await coin(), ann = await person(), rent = svm.minimumBalanceForRentExemption(0n);
  await join(ann, s2.mint);
  svm.setAccount({ address: address(PLATFORM), lamports: lamports(0n), data: new Uint8Array(), executable: false, programAddress: SYSTEM, space: 0n });
  worked(await buy(s2, ann, 10n ** 9n));
  const { owed } = read(s2);
  assert.ok(owed > 0n && owed < rent);
  worked(await collect(s2));
  assert.equal(read(s2).owed, owed, "too little for an empty wallet, so it waits");
  worked(await buy(s2, ann, 10n ** 13n));
  const all = read(s2).owed;
  assert.ok(all > rent);
  worked(await collect(s2));
  assert.deepEqual([read(s2).owed, balance(PLATFORM)], [0n, all]);
  worked(await collect(s2));
  assert.equal(balance(PLATFORM), all, "once");
  assert.equal(read(s2).fees, all, "the maker's are still there");
  assert.equal(balance(s2.coin), s2.rent + owed_(read(s2)));
});

test("the price can rise a thousandfold in the pool", async () => {
  const c = await coin(), whale = await person(50_000n), to = await join(whale, c.mint);
  worked(await buy(c, whale, START_TOKENS - END));
  const before = read(c).prices[1];
  worked(await buy(c, whale, POOL - LEAST));
  const s = read(c);
  assert.ok(s.prices[2] > 1_000 * before, `${before} to ${s.prices[2]}`);
  worked(await sell(c, whale, held(to)));
  assert.equal(balance(c.coin), c.rent + owed_(read(c)));
});

test("keeps a candle for each minute with trades, and for each quarter of an hour", async () => {
  const c = await coin(), ann = await person(), clock = svm.getClock();
  await join(ann, c.mint);
  const all = [{ ...read(c).candles[0] }], long = [{ ...read(c).long[0] }];
  assert.equal(long[0].minute % 15, 0);
  let minute = Number(clock.unixTimestamp) / 60 | 0;
  for (let i = 0; i < 120; i++) {
    const gap = random(3) - (i % 17 === 5 ? 3 : 0);
    minute += gap;
    clock.unixTimestamp = BigInt(minute * 60 + random(60));
    svm.setClock(clock);
    for (let k = 1 + random(3); k--;) {
      const s = read(c), buys = random(3) || !held(await wallet(ann, c.mint)), amount = buys ? BigInt(1 + random(1e12)) : held(await wallet(ann, c.mint)) / 3n + 1n;
      worked(buys ? await buy(c, ann, amount) : await sell(c, ann, amount));
      const now = read(c), close = now.prices[now.trades % 24], volume = Number((buys ? cost(s, amount) : pays(s, amount))[0] / 1000n);
      assert.equal(BigInt(close), now.sol * 10n ** 10n / now.tokens);
      for (const [list, at] of [[all, minute], [long, minute - (minute % 15)]]) {
        const last = list.at(-1);
        if (at > last.minute) list.push({ minute: at, high: Math.max(last.close, close), low: Math.min(last.close, close), close, volume });
        else Object.assign(last, { high: Math.max(last.high, close), low: Math.min(last.low, close), close, volume: last.volume + volume });
      }
    }
  }
  const s = read(c), want = all.slice(-96);
  assert.ok(all.length > 60 && s.minutes === all.length - 1);
  assert.deepEqual(want.map((_, i) => s.candles[(s.minutes - want.length + 1 + i) % 96]), want);
  const slow = long.slice(-96);
  assert.ok(long.length > 5 && s.quarters === long.length - 1);
  assert.deepEqual(slow.map((_, i) => s.long[(s.quarters - slow.length + 1 + i) % 96]), slow);
});

test("the coins are numbered, so a page finds them all", async () => {
  for (let n = 0; n < many(); n++) assert.equal(read({ coin: await own("coin", Uint8Array.from(number(n, 4))) }).number, n);
});
