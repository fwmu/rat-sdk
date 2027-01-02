// Who can change the programs in use on Solana.
// Takes the list that bench/versions.mjs wrote and reads each program's upgrade authority from a public node. Three answers:
//   nobody     there is no authority, or an old loader that has no upgrades
//   signature  the authority is an ordinary public key, so one signature from it is enough (who holds the key, and how, isn't on chain)
//   program    the authority has no private key: only a program can sign for it, as with a multisig
// node bench/keys.mjs <list from versions.mjs> [file to write to]
import { readFileSync, writeFileSync } from "node:fs";
const U = "https://solana-rpc.publicnode.com", A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const rpc = async (method, params) => { for (let i = 0; i < 5; i++) { try { const j = await (await fetch(U, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(20000) })).json(); if (j.result !== undefined) return j.result; } catch {} await new Promise((r) => setTimeout(r, 900)); } throw Error(method + " didn't answer"); };
const base58 = (b) => { let n = BigInt("0x" + b.toString("hex")), s = ""; while (n) { s = A[Number(n % 58n)] + s; n /= 58n; } for (const x of b) { if (x) break; s = "1" + s; } return s; };
const get = async (keys, length) => { const out = []; for (let i = 0; i < keys.length; i += 40) { const parts = []; for (let j = i; j < Math.min(i + 40, keys.length); j += 10) parts.push(rpc("getMultipleAccounts", [keys.slice(j, j + 10), { encoding: "base64", dataSlice: { offset: 0, length } }])); for (const r of await Promise.all(parts)) out.push(...r.value); } return out.map((x) => x && { owner: x.owner, data: Buffer.from(x.data[0], "base64") }); };

const P = 2n ** 255n - 19n, mod = (x) => ((x % P) + P) % P;
const pow = (b, e) => { let r = 1n; for (b = mod(b); e; e >>= 1n) { if (e & 1n) r = r * b % P; b = b * b % P; } return r; };
const D = mod(-121665n * pow(121666n, P - 2n));
/** Whether these 32 bytes are a point on ed25519. Solana makes sure that a program's own addresses aren't. */
export function onCurve(bytes) {
  const le = Buffer.from(bytes).reverse(); le[0] &= 127;
  const y = mod(BigInt("0x" + le.toString("hex"))), x2 = mod((y * y - 1n) * pow(D * y * y + 1n, P - 2n));
  return x2 === 0n || pow(x2, (P - 1n) / 2n) === 1n;
}

const from = JSON.parse(readFileSync(process.argv[2])), list = from.list.map(([key, , calls]) => ({ key, calls }));
const accounts = await get(list.map((p) => p.key), 36), later = [];
list.forEach((p, i) => {
  const a = accounts[i];
  if (!a) p.who = "unread";
  else if (a.owner.startsWith("BPFLoaderUpgradeab1e")) { p.file = base58(a.data.subarray(4, 36)); later.push(p); }
  else p.who = a.owner.startsWith("BPFLoader") ? "nobody" : "unread";
});
const files = await get(later.map((p) => p.file), 45);
later.forEach((p, i) => {
  const d = files[i]?.data;
  if (!d || d.readUInt32LE(0) !== 3) { p.who = "unread"; return; }
  if (!d[12]) { p.who = "nobody"; return; }
  const key = d.subarray(13, 45); p.key2 = base58(key); p.who = onCurve(key) ? "signature" : "program";
});
const all = list.reduce((s, p) => s + p.calls, 0), sum = {};
for (const p of list) { const s = sum[p.who] ??= { programs: 0, calls: 0, "% of calls": 0 }; s.programs++; s.calls += p.calls; s["% of calls"] = +(s.calls / all * 100).toFixed(1); }
console.table(sum);
for (const who of ["signature", "program", "nobody"]) console.log(who, list.filter((p) => p.who === who).sort((a, b) => b.calls - a.calls).slice(0, 16).map((p) => p.key.slice(0, 8) + ":" + p.calls).join(" "));
const many = {}; for (const p of list) if (p.who === "signature") (many[p.key2] ??= []).push(p);
console.log("different keys:", Object.keys(many).length, "| most programs for one key:", Object.values(many).map((x) => x.length).sort((a, b) => b - a).slice(0, 8).join(" "));
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ ...from, packed: undefined, read: new Date().toISOString().slice(0, 10), list: list.map((p) => [p.key, p.who, p.calls, p.key2]) }));
