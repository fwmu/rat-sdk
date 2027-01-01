// A play wallet that lives in this browser, for Solana's test network: its key, free test SOL, and sending instructions.
import { to58, from58, to64, from64 } from "../run/chain.js";
// Two public ways to the test network. When one says to slow down, the other one takes over.
let WAYS = ["https://api.devnet.solana.com", "https://devnet.rpcpool.com"], STORE = "pocket-signer-key", BUDGET = from58("ComputeBudget111111111111111111111111111111");
export const SYSTEM = new Uint8Array(32), pause = ms => new Promise(r => setTimeout(r, ms)), text = s => new TextEncoder().encode(s);
export const number = (value, size) => { let n = BigInt(value); return Array.from({ length: size }, () => { const b = Number(n & 255n); n >>= 8n; return b }) };
export const brief = a => `${a.slice(0, 4)}…${a.slice(-4)}`, see = id => `https://explorer.solana.com/tx/${id}${net.main ? "" : "?cluster=devnet"}`, seen = a => `https://explorer.solana.com/address/${a}${net.main ? "" : "?cluster=devnet"}`;
/** On mainnet, `net.wallet` is the visitor's own wallet: { me, at, sign }. `net.connect` asks for one. */
export const net = { main: false, wallet: null, connect: null };
export function mainnet(ways, connect) { WAYS = ways; net.main = true; net.connect = connect }

let way = 0;
export const rpc = (method, ...params) => ask(false, method, params);
/** For reading that can wait. It stays out of the way of `rpc`. */
export const later = (method, ...params) => ask(true, method, params);
async function ask(other, method, params) {
  let a, at = other ? (way + 1) % WAYS.length : way;
  const turn = () => { at = (at + 1) % WAYS.length; if (!other) way = at };
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(WAYS[at], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      if (!r.ok) throw 0;
      a = await r.json(); if (/blockhash not found/i.test(a.error?.message) && i < 4) { await pause(700); continue } break;
    } catch { if (i > 6) throw Error(`I can’t reach Solana${net.main ? "" : "’s test network"}. Try again in a moment.`); turn(); await pause(i % 2 ? 1000 * i : 150) }
  }
  if (a.error) { const e = Error(a.error.message); e.code = a.error.code; e.data = a.error.data; throw e }
  return a.result;
}
/** The accounts of a program that have this many bytes: [{ at, data }]. */
export const all = async (program, size) => (await rpc("getProgramAccounts", to58(program), { encoding: "base64", commitment: "confirmed", filters: [{ dataSize: size }] })).map(({ pubkey, account }) => ({ at: pubkey, data: from64(account.data[0]), lamports: account.lamports }));
export async function account(at) { const { value } = await rpc("getAccountInfo", at, { encoding: "base64", commitment: "confirmed" }); return value && { at, data: from64(value.data[0]), lamports: value.lamports } }
export const balance = async at => (await rpc("getBalance", at, { commitment: "confirmed" })).value;

/** This browser's address, if it has one yet. */
export function mine() { if (net.main) return net.wallet?.at ?? null; try { return to58(from64(localStorage.getItem(STORE).split(" ")[1])) } catch { return null } }
/** The same key as the pit's, Rat Run's free play and the Game Boy's test one. It's only for test SOL. */
export async function key() {
  if (net.main) return net.wallet ?? net.connect();
  const kept = await navigator.locks.request(STORE, async () => {
    if (!localStorage.getItem(STORE)) { const p = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]), raw = async (how, k) => new Uint8Array(await crypto.subtle.exportKey(how, k)); localStorage.setItem(STORE, to64((await raw("pkcs8", p.privateKey)).slice(-32)) + " " + to64(await raw("raw", p.publicKey))) }
    return localStorage.getItem(STORE);
  });
  const [seed, me] = kept.split(" ").map(from64);
  return { me, at: to58(me), secret: await crypto.subtle.importKey("pkcs8", Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32, ...seed]), "Ed25519", false, ["sign"]) };
}
async function landed(id, whole, last) {
  for (const from = Date.now(); Date.now() < from + 90000; await pause(1300)) {
    const { value: [s] } = await rpc("getSignatureStatuses", [id]);
    if (s?.err) { const e = Error("refused"); e.data = { err: s.err }; throw e }
    if (s && s.confirmationStatus !== "processed") return id;
    if (last && await rpc("getBlockHeight", { commitment: "confirmed" }) > last + 5) break;
    if (whole) rpc("sendTransaction", whole, { encoding: "base64", skipPreflight: true, maxRetries: 0 }).catch(() => {});
  }
  throw Error("It didn’t get in on time. Try again.");
}
export async function faucet(k) {
  const { value } = await rpc("getLatestBlockhash", { commitment: "confirmed" });
  const r = await fetch("/gameboy/drip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: k.at, blockhash: value.blockhash }) }).catch(() => null);
  if (!r?.ok) throw Error(r?.status === 429 ? "You had some free test SOL within the last hour. Come back in a bit for more." : "The faucet can’t give any test SOL right now. Try again later.");
  return landed(await rpc("sendTransaction", (await r.json()).transaction, { encoding: "base64", preflightCommitment: "confirmed" }));
}
const size = n => n < 128 ? [n] : [n & 127 | 128, n >> 7], W = a => ({ key: a, write: true }), R = a => ({ key: a });
export { W, R };
/** Signs and sends instructions, `{ program, accounts: [W(key), R(key)], data }`. This wallet is the only signer. `tables` are lookup tables, `{ key, has }`. `signed` gets the signed transaction before it goes out, and can still stop it. */
export async function send(k, list, units = 60_000, tables = [], signed = null) {
  const { value } = await rpc("getLatestBlockhash", { commitment: "confirmed" }), names = new Map(), add = (a, write) => { const n = to58(a); names.set(n, { a, write: write || names.get(n)?.write }) };
  list = [{ program: BUDGET, accounts: [], data: [2, ...number(units, 4)] }, ...net.main ? [{ program: BUDGET, accounts: [], data: [3, ...number(50_000, 8)] }] : [], ...list];
  for (const { program, accounts } of list) { for (const { key, write } of accounts) add(key, write); add(program) }
  names.delete(k.at);
  const programs = new Set(list.map(i => to58(i.program))), found = new Map();
  tables = tables.map(t => ({ key: t.key, write: [], read: [], has: new Map(t.has.map((a, i) => [a, i])) }));
  for (const [n, { write }] of names) { const t = !programs.has(n) && tables.find(t => t.has.has(n)); if (t) { found.set(n, t); t[write ? "write" : "read"].push(n) } }
  tables = tables.filter(t => t.write.length + t.read.length);
  const rest = [...names.entries()].filter(([n]) => !found.has(n)).map(([, r]) => r).sort((a, b) => !!b.write - !!a.write), keys = [k.me, ...rest.map(r => r.a)];
  const at = new Map([...keys.map(to58), ...tables.flatMap(t => t.write), ...tables.flatMap(t => t.read)].map((n, i) => [n, i]));
  const m = Uint8Array.from([...tables.length ? [128] : [], 1, 0, rest.filter(r => !r.write).length, keys.length, ...keys.flatMap(a => [...a]), ...from58(value.blockhash), list.length, ...list.flatMap(({ program, accounts, data }) => [at.get(to58(program)), accounts.length, ...accounts.map(({ key }) => at.get(to58(key))), ...size(data.length), ...data]),
    ...tables.length ? [tables.length, ...tables.flatMap(t => [...t.key, t.write.length, ...t.write.map(n => t.has.get(n)), t.read.length, ...t.read.map(n => t.has.get(n))])] : []]);
  if (m.length > 1167) throw Error("That swap is too long for one transaction. Try another amount.");
  let done;
  if (k.sign) { done = await k.sign(Uint8Array.from([1, ...new Uint8Array(64), ...m])); if (done.signature) {
    // This wallet sent it by itself, so it's only here once it's on Solana.
    const id = await landed(to58(done.signature), null, value.lastValidBlockHeight); if (signed) await signed(from64((await rpc("getTransaction", id, { encoding: "base64", commitment: "confirmed", maxSupportedTransactionVersion: 0 })).transaction[0])); return id;
  } done = done.bytes }
  else done = Uint8Array.from([1, ...new Uint8Array(await crypto.subtle.sign("Ed25519", k.secret, m)), ...m]);
  if (signed) await signed(done);
  const whole = to64(done), id = to58(done.slice(1, 65));
  try { await rpc("sendTransaction", whole, { encoding: "base64", preflightCommitment: "confirmed" }) } catch (e) { if (e.code === -32002) throw e }
  return landed(id, whole, value.lastValidBlockHeight);
}
/** The program's own number for what went wrong, if that is what it was. */
export const code = e => e.data?.err?.InstructionError?.[1]?.Custom;
export const poor = e => /debit an account|insufficient|InsufficientFundsForRent/i.test(e.message + JSON.stringify(e.data?.err ?? "")) || code(e) === 1;
/** Test SOL as text: 0.0123. */
export const sol = (n, digits = 4) => (Number(n) / 1e9).toLocaleString("en-US", { maximumFractionDigits: digits });
