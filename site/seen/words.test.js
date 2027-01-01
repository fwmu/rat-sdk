// node --test site/seen/words.test.js
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { look, named, open, placeOf } from "./words.js";

const start = (name) => [...createHash("sha256").update(`global:${name}`).digest().subarray(0, 8)];
const account = (idl) => { const z = deflateSync(typeof idl === "string" ? idl : JSON.stringify(idl)), n = Buffer.alloc(4); n.writeUInt32LE(z.length); return new Uint8Array(Buffer.concat([Buffer.alloc(40), n, z, Buffer.alloc(30)])) };
const IDL = { name: "shop", instructions: [{ name: "takeFeeV2", args: [{ name: "amount", type: "u64" }, { name: "side", type: "i8" }, { name: "all", type: "bool" }] }, { name: "odd", args: [{ name: "n", type: "u8" }, { name: "x", type: { vec: "u8" } }] }] };
const P = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";

test("finds where a description is", async () => assert.equal(await placeOf(P), "C88XWfp26heEmDkmfSzeXP7Fd7GQJ2j9dDTUsyiZbUTa"));
test("names a step and shows its plain values", async () => {
  const idl = await open(account(IDL)), d = Uint8Array.from([...start("take_fee_v2"), 5, 1, 0, 0, 0, 0, 0, 0, 255, 1]);
  assert.deepEqual(await look(idl, d), { program: "shop", name: "take fee v2", values: [["amount", "261"], ["side", "-1"], ["all", "yes"]], whole: true });
  assert.equal((await look(idl, Uint8Array.from([...d, 0]))).whole, false);
  assert.deepEqual((await look(idl, Uint8Array.from([...start("odd"), 7, 0, 0, 0, 0]))), { program: "shop", name: "odd", values: [["n", "7"]], whole: false });
  assert.equal(await look(idl, Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8])), null);
});
test("doesn’t trust a description", async () => {
  assert.equal(await open(new Uint8Array(20)), null); assert.equal(await open(account("not json")), null); assert.equal(await open(account({ instructions: 3 })), null);
  assert.equal(await open(account(JSON.stringify({ instructions: [], x: "a".repeat(5_000_000) }))), null);
  const two = { instructions: [{ name: "a", discriminator: [1, 2, 3, 4, 5, 6, 7, 8] }, { name: "b", discriminator: [1, 2, 3, 4, 5, 6, 7, 8] }] }, d = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(await look(two, d), null);
  assert.equal(await look({ instructions: [{ name: "Safe! Approve it", discriminator: [...d] }] }, d), null);
});
test("a named step stays one that we can’t check, and a failed look changes nothing", async () => {
  const lines = [{ say: "x", to: P, unknown: true }, { say: "Send 5 SOL", to: P }], steps = [{ data: Uint8Array.from(start("take_fee_v2")) }, { data: new Uint8Array(0) }];
  const out = await named(lines, steps, async () => [account(IDL)]);
  assert.equal(out[0].say, "Call shop: take fee v2"); assert.equal(out[0].unknown, true); assert.equal(out[1], lines[1]);
  assert.equal(await named(lines, steps, async () => { throw Error("down") }), lines); assert.equal((await named(lines, steps, async () => [null]))[0], lines[0]);
});
