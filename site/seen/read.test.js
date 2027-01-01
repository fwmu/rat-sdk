// node --test site/seen/read.test.js. The accounts in real.json are public ones from mainnet.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { contentAt, coin, explain, proposalAt, read } from "./read.js";

const real = Object.entries(JSON.parse(readFileSync(new URL("./real.json", import.meta.url)))).map(([at, a]) => ({ at, kind: a.kind, data: new Uint8Array(Buffer.from(a.data, "base64")) }));
const NAME = { P: "proposal", V: "transfers", C: "settings" };

test("reads real proposals to the last byte, and knows where they live", async () => {
  for (const { at, kind, data } of real) {
    const r = read(data); assert.equal(r.kind, NAME[kind], at);
    assert.equal(await (kind === "P" ? proposalAt : contentAt)(r.multisig, r.number), at);
  }
});
test("refuses an account that is cut short or has more at the end", () => {
  for (const { kind, data } of real) if (kind === "V") {
    for (let n = 8; n < data.length; n++) assert.throws(() => read(data.slice(0, n)), undefined, String(n));
    assert.throws(() => read(Uint8Array.from([...data, 0])));
  }
  assert.equal(read(new Uint8Array(7)), null); assert.equal(read(new Uint8Array(300)), null);
});
test("says so when it can’t read a step", () => {
  const keys = ["a", "b", "11111111111111111111111111111111"].map((at) => ({ at })), step = (data, accounts = [0, 1], program = 2) => explain({ keys, steps: [{ program, accounts, data: Uint8Array.from(data) }] })[0];
  const pay = [2, 0, 0, 0, 0, 242, 5, 42, 1, 0, 0, 0];
  assert.deepEqual(step(pay), { say: "Send 5 SOL", from: "a", to: "b" });
  for (const s of [step([...pay, 0]), step(pay.slice(0, -1)), step(pay, [0]), step(pay, [0, 1], 0), step(pay, [0, 1], 9), step([99, 0, 0, 0])]) assert.equal(s.unknown, true);
});
test("writes amounts out in full", () => {
  assert.deepEqual([coin(1n, 9), coin(1234567890123456789n, 9), coin(0n, 9), coin(1500000n, 6), coin(7n, 0)], ["0.000000001", "1,234,567,890.123456789", "0", "1.5", "7"]);
});
