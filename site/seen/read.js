// Reads a Squads proposal, byte by byte, and says in plain words what it does. What it doesn't know, it says so.
// It never skips a byte: if anything is left over or cut short, it refuses to read the rest.
import { from58, own, to58 } from "../run/chain.js";

export const SQUADS = "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf";
const PROGRAMS = {
  "11111111111111111111111111111111": "System", TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: "Token", TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: "Token-2022",
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: "Token accounts", ComputeBudget111111111111111111111111111111: "Compute budget", MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr: "Memo",
  BPFLoaderUpgradeab1e11111111111111111111111: "Program loader", Stake11111111111111111111111111111111111111: "Stake", Vote111111111111111111111111111111111111111: "Vote", [SQUADS]: "Squads",
};
// Tokens whose address we know by heart. For all others the address has to do.
const TOKENS = { EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC", Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT", So11111111111111111111111111111111111111112: "wrapped SOL" };
const KINDS = { "1a5ebdbb74883521": "proposal", a8faa264510ea2cf: "transfers", "5e080423718b8b70": "settings", e07479ba44a14fec: "multisig", "9cc2462c1658892c": "batch" };
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** Takes bytes from the front. Throws when they run out. */
class Bytes {
  constructor(data) { this.data = data; this.at = 0 }
  take(n) { if (this.at + n > this.data.length) throw Error("It ends too early."); return this.data.subarray(this.at, this.at += n) }
  u8() { return this.take(1)[0] }
  number(size) { let n = 0n; this.take(size).forEach((b, i) => n |= BigInt(b) << BigInt(8 * i)); return n }
  size() { return Number(this.number(4)) }
  flag() { const b = this.u8(); if (b > 1) throw Error("A yes or no that is neither."); return b === 1 }
  key() { return to58(this.take(32)) }
  list(f) { const n = this.size(); if (n > this.data.length) throw Error("A list that is too long."); return Array.from({ length: n }, () => f()) }
  end(pad = false) { const rest = this.data.subarray(this.at); if (pad ? rest.some((b) => b) : rest.length) throw Error("There are bytes left over.") }
}

const STATUS = ["Draft", "Open for votes", "Rejected", "Approved", "Executing", "Done", "Cancelled"];
function proposal(b) {
  const p = { kind: "proposal", multisig: b.key(), number: b.number(8) }, s = b.u8();
  p.status = STATUS[s]; if (!p.status) throw Error("A status that Squads doesn’t have.");
  if (s !== 4) b.number(8);
  b.u8(); p.yes = b.list(() => b.key()); p.no = b.list(() => b.key()); b.list(() => b.key());
  return p;   // Squads keeps room for more votes after this, so the rest is not ours to judge.
}
function multisig(b) {
  b.key(); const control = b.key(), need = Number(b.number(2)), wait = Number(b.number(4)); b.number(16); if (b.flag()) b.key(); b.u8();
  return { kind: "multisig", control: control === to58(new Uint8Array(32)) ? null : control, need, wait, members: b.list(() => { const key = b.key(); b.u8(); return key }) };
}
function transfers(b) {
  const t = { kind: "transfers", multisig: b.key(), by: b.key(), number: b.number(8) };
  b.u8(); t.vaultNumber = b.u8(); b.u8(); b.take(b.size());
  const signers = b.u8(), writableSigners = b.u8(), writable = b.u8(), keys = b.list(() => b.key());
  t.keys = keys.map((at, i) => ({ at, signs: i < signers, writes: i < writableSigners || (i >= signers && i < signers + writable) }));
  t.steps = b.list(() => ({ program: b.u8(), accounts: [...b.take(b.size())], data: b.take(b.size()) }));
  t.tables = b.list(() => ({ at: b.key(), writes: [...b.take(b.size())], reads: [...b.take(b.size())] }));
  b.end(); return t;
}
const spell = (mask) => ["propose", "vote", "execute"].filter((_, i) => mask >> i & 1).join(", ") || "nothing";
const PERIOD = ["once", "a day", "a week", "a month"];
function settings(b) {
  const t = { kind: "settings", multisig: b.key(), by: b.key(), number: b.number(8) }; b.u8();
  t.lines = b.list(() => {
    const what = b.u8();
    if (what === 0) { const key = b.key(), mask = b.u8(); return { say: "Add a member", to: key, more: `They may ${spell(mask)}.`, care: true } }
    if (what === 1) return { say: "Remove a member", to: b.key(), care: true };
    if (what === 2) return { say: `Change the votes needed to ${b.number(2)}`, care: true };
    if (what === 3) return { say: `Wait ${b.number(4)} seconds between the vote and the payment`, care: true };
    if (what === 4) {
      b.key(); const vault = b.u8(), mint = b.key(), amount = b.number(8), period = PERIOD[b.u8()], members = b.list(() => b.key()), to = b.list(() => b.key());
      if (!period) throw Error("A period that Squads doesn’t have.");
      const sol = mint === to58(new Uint8Array(32));
      return { say: `Let members spend without a vote: ${sol ? `${coin(amount, 9)} SOL` : `${amount} units of a token`} ${period}`, more: `From vault ${vault}. ${members.length} ${members.length === 1 ? "member" : "members"}, to ${to.length ? `${to.length} addresses` : "any address"}.`, list: [...(sol ? [] : [mint]), ...members, ...to], care: true };
    }
    if (what === 5) return { say: "Remove a spending limit", to: b.key() };
    if (what === 6) return b.flag() ? { say: "Change who gets rent back", to: b.key() } : { say: "Nobody gets rent back" };
    throw Error("A change that we don’t know.");
  });
  b.end(true); return t;
}
/** What an account of Squads says. Null if it isn't one that we know. */
export function read(data) {
  const b = new Bytes(data); if (data.length < 8) return null;
  const kind = KINDS[hex(b.take(8))];
  return kind === "batch" ? { kind } : kind ? { proposal, multisig, transfers, settings }[kind](b) : null;
}

export function coin(n, digits) {
  const s = String(n).padStart(digits + 1, "0"), whole = s.slice(0, s.length - digits), rest = digits ? s.slice(-digits).replace(/0+$/, "") : "";
  return whole.replace(/\B(?=(\d{3})+$)/g, ",") + (rest && `.${rest}`);
}
/** One line for each step. `from` holds the addresses in the order that the steps point at them, lookup tables included. */
export function explain(t, all = t.keys.map((k) => k.at)) {
  return t.steps.map((step) => {
    const at = (i) => all[step.accounts[i]] ?? null, program = all[step.program], name = PROGRAMS[program], d = new Bytes(step.data), unknown = { say: `Call ${name ?? "a program that we can’t read"}`, to: program, raw: hex(step.data), list: step.accounts.map((i) => all[i] ?? "?"), unknown: true };
    if (!program) return { ...unknown, say: "Call a program from a lookup table" };
    try {
      const need = (n) => { if (step.accounts.length < n) throw Error("Too few accounts.") };
      if (name === "System") {
        const what = Number(d.number(4));
        if (what === 2) { const amount = d.number(8); d.end(); need(2); return { say: `Send ${coin(amount, 9)} SOL`, from: at(0), to: at(1) } }
        if (what === 0) { const amount = d.number(8), size = d.number(8), owner = d.key(); d.end(); need(2); return { say: `Make an account with ${coin(amount, 9)} SOL`, to: at(1), more: `${size} bytes, owned by ${owner}` } }
        if (what === 1) { const owner = d.key(); d.end(); need(1); return { say: "Hand an account over to another program", from: at(0), to: owner, care: true } }
        if (what === 3) { const base = d.key(), seed = new TextDecoder("utf-8", { fatal: true }).decode(d.take(Number(d.number(8)))), amount = d.number(8), size = d.number(8), owner = d.key(); d.end(); need(2); return { say: `Make an account with ${coin(amount, 9)} SOL`, to: at(1), more: `${size} bytes, owned by ${owner}. Its address comes from ${base} and “${seed}”.` } }
        if (what === 4) { d.end(); need(3); return { say: "Use up a durable nonce", to: at(0) } }
      }
      if (name === "Token" || name === "Token-2022") {
        const what = d.u8();
        if (what === 3) { const amount = d.number(8); d.end(); need(3); return { say: "Send tokens", amount, digits: null, from: at(0), to: at(1), care: true, more: `${amount} units. This kind of transfer doesn’t say which token.` } }
        if (what === 12) { const amount = d.number(8), digits = d.u8(); d.end(); need(4); return { say: `Send ${coin(amount, digits)} ${TOKENS[at(1)] ?? "tokens"}`, from: at(0), mint: at(1), to: at(2) } }
        if (what === 4) { const amount = d.number(8); d.end(); need(3); return { say: `Let someone else spend ${amount} units of a token`, from: at(0), to: at(1), care: true } }
        if (what === 13) { const amount = d.number(8), digits = d.u8(); d.end(); need(4); return { say: `Let someone else spend ${coin(amount, digits)} tokens`, from: at(0), mint: at(1), to: at(2), care: true } }
        if (what === 5) { d.end(); need(2); return { say: "Stop someone else from spending tokens", to: at(0) } }
        if (what === 6) { const which = d.u8(), to = d.flag() ? d.key() : null; d.end(); need(2); const s = ["who can mint", "who can freeze", "who owns the account", "who can close the account"][which]; if (s) return { say: to ? `Change ${s}` : `Give up forever ${s}`, from: at(0), to, care: true } }
        if (what === 7) { const amount = d.number(8); d.end(); need(3); return { say: "Mint new tokens", more: `${amount} units`, mint: at(0), to: at(1), care: true } }
        if (what === 14) { const amount = d.number(8), digits = d.u8(); d.end(); need(3); return { say: `Mint ${coin(amount, digits)} new tokens`, mint: at(0), to: at(1), care: true } }
        if (what === 8) { const amount = d.number(8); d.end(); need(3); return { say: "Burn tokens", more: `${amount} units`, mint: at(1), from: at(0), care: true } }
        if (what === 15) { const amount = d.number(8), digits = d.u8(); d.end(); need(3); return { say: `Burn ${coin(amount, digits)} tokens`, mint: at(1), from: at(0), care: true } }
        if (what === 17) { d.end(); need(1); return { say: "Count the wrapped SOL in an account again", to: at(0) } }
        if (what === 9) { d.end(); need(3); return { say: "Close a token account", from: at(0), to: at(1), more: "What is left in SOL goes to the address above." } }
      }
      if (name === "Vote") { const what = Number(d.number(4)); if (what === 3) { const amount = d.number(8); d.end(); need(3); return { say: `Take ${coin(amount, 9)} SOL out of a vote account`, from: at(0), to: at(1) } } }
      if (name === "Token accounts" && (step.data.length === 0 || (step.data.length === 1 && step.data[0] < 2))) { need(4); return { say: "Make a token account", to: at(1), mint: at(3), more: `For ${at(2)}` } }
      if (name === "Program loader") {
        const what = Number(d.number(4));
        if (what === 3) { need(7); return { say: "Replace a program’s code", to: at(1), from: at(2), more: "Check that the new code is the code you were promised.", care: true } }
        if (what === 4) { d.end(); need(2); return { say: at(2) ? "Change who can replace a program’s code" : "Make a program’s code final", from: at(0), to: at(2), care: true } }
        if (what === 7) { d.end(); need(3); return { say: "Change who can replace a program’s code", from: at(0), to: at(2), care: true } }
        if (what === 5) { need(2); return { say: "Close a program and take its SOL", from: at(0), to: at(1), care: true } }
      }
      if (name === "Stake") {
        const what = Number(d.number(4));
        if (what === 2) { d.end(); need(2); return { say: "Stake with a validator", from: at(0), to: at(1) } }
        if (what === 3) { const amount = d.number(8); d.end(); need(2); return { say: `Split off ${coin(amount, 9)} staked SOL`, from: at(0), to: at(1) } }
        if (what === 4) { const amount = d.number(8); d.end(); need(2); return { say: `Take ${coin(amount, 9)} SOL out of staking`, from: at(0), to: at(1) } }
        if (what === 5) { d.end(); need(1); return { say: "Stop staking", from: at(0) } }
      }
      if (name === "Memo") return { say: "Leave a note", more: new TextDecoder("utf-8", { fatal: true }).decode(step.data) };
      if (name === "Compute budget") return { say: "Set what the payment may cost to run", to: null };
    } catch {}
    return unknown;
  });
}

// Where Squads keeps its accounts follows from the multisig and the number.
const text = (s) => new TextEncoder().encode(s), eight = (n) => Uint8Array.from({ length: 8 }, (_, i) => Number(BigInt(n) >> BigInt(8 * i) & 255n));
const place = async (...seeds) => to58(await own(from58(SQUADS), ...seeds));
export const contentAt = (multisig, n) => place(text("multisig"), from58(multisig), text("transaction"), eight(n));
export const proposalAt = (multisig, n) => place(text("multisig"), from58(multisig), text("transaction"), eight(n), text("proposal"));
export const vaultAt = (multisig, n) => place(text("multisig"), from58(multisig), text("vault"), Uint8Array.of(n));
