import { from58, to58 } from "../run/chain.js";
import { account, mainnet, rpc, seen } from "../play/pocket.js";
import { SQUADS, contentAt, explain, proposalAt, read, vaultAt } from "./read.js";
import { named } from "./words.js";

if (top !== self) { document.body.textContent = "Open this page by itself."; throw new Error("framed") }
mainnet(["https://solana-rpc.publicnode.com"], null);
const $ = (id) => document.getElementById(id);
const el = (tag, set = {}, ...kids) => { const e = Object.assign(document.createElement(tag), set); e.append(...kids.filter((k) => k != null)); return e };
const link = (at) => el("a", { href: seen(at), target: "_blank", rel: "noopener" }, at);

function step(s) {
  const d = el("dl"), row = (name, value) => { if (value) d.append(el("dt", {}, name), el("dd", {}, link(value))) };
  row("From", s.from); row("Token", s.mint); row(s.unknown ? "Program" : "To", s.to);
  for (const [name, value] of s.values ?? []) d.append(el("dt", {}, name.replaceAll("_", " ")), el("dd", {}, value));
  const li = el("li", { className: s.unknown ? "unknown" : s.care ? "care" : "" }, el("h3", {}, s.say), s.more && el("p", {}, s.more), d.childElementCount ? d : null);
  if (s.list?.length || s.raw) li.append(el("details", {}, el("summary", {}, "All of it"), el("pre", {}, [...(s.list ?? []), s.raw && `data ${s.raw}`].filter(Boolean).join("\n"))));
  return li;
}
/** `t` is the content, `p` the proposal and `m` the multisig, if we have them. */
async function show({ t, data, all, p, m }) {
  const lines = t.kind === "settings" ? t.lines : await withNames(explain(t, all), t.steps), unknown = lines.filter((s) => s.unknown).length, vault = t.kind === "transfers" ? await vaultAt(t.multisig, t.vaultNumber) : null;
  const sum = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  const votes = p && m ? `${p.yes.length} of ${m.need} votes` : p ? `${p.yes.length} ${p.yes.length === 1 ? "vote" : "votes"}` : "";
  $("out").replaceChildren(el("div", { className: "sheet" },
    el("div", { className: "top" }, el("b", {}, `Proposal ${t.number}`), el("span", {}, [p?.status ?? "No vote yet", votes].filter(Boolean).join(", "))),
    unknown ? el("p", { className: "warn" }, unknown === 1 ? "There is a step in here that we can’t check. Ask whoever made it, and don’t approve what you don’t understand." : `There are ${unknown} steps in here that we can’t check. Ask whoever made them, and don’t approve what you don’t understand.`) : null,
    m?.control ? el("p", { className: "warn" }, `One key can change this multisig without a vote: ${m.control}`) : null,
    lines.length ? el("ol", { className: "steps" }, ...lines.map(step)) : el("p", {}, "It does nothing at all."),
    vault && el("p", { style: "margin:0;padding-top:14px;border-top:1px solid var(--line);font-size:15px;overflow-wrap:anywhere" }, `Paid from vault ${t.vaultNumber}: `, link(vault)),
    el("div", { className: "print" }, el("b", {}, "Check it on a second device"), el("code", {}, sum.match(/.{4}/g).join(" ")), el("small", {}, "Open this page on your phone too, and read the same proposal there. All 64 characters have to match. If they don’t, one of the two is lying to you.")),
  ));
}
/** The names, if they come within five seconds. Nobody has to wait for them. */
const withNames = (lines, steps) => Promise.race([named(lines, steps, describe), new Promise((done) => setTimeout(done, 5000, lines))]);
/** The bytes of these accounts, each only if it belongs to its program. */
async function describe(at, programs) {
  const { value } = await rpc("getMultipleAccounts", at, { encoding: "base64", commitment: "confirmed" });
  return value.map((a, i) => a?.owner === programs[i] ? Uint8Array.from(atob(a.data[0]), (c) => c.charCodeAt(0)) : null);
}
/** The addresses that the steps point at. The ones from lookup tables come after the others: first those that can change, then the rest. */
async function addresses(t) {
  const own = t.keys.map((k) => k.at); if (!t.tables.length) return own;
  const { value } = await rpc("getMultipleAccounts", t.tables.map((x) => x.at), { encoding: "base64", commitment: "confirmed" });
  const tables = value.map((a) => a?.owner === "AddressLookupTab1e1111111111111111111111111" ? Uint8Array.from(atob(a.data[0]), (c) => c.charCodeAt(0)) : null);
  const pick = (i, n) => { const d = tables[i], at = 56 + 32 * n; return d && d.length >= at + 32 ? to58(d.subarray(at, at + 32)) : null };
  return [...own, ...t.tables.flatMap((x, i) => x.writes.map((n) => pick(i, n))), ...t.tables.flatMap((x, i) => x.reads.map((n) => pick(i, n)))];
}
async function owned(at) {
  const { value } = await rpc("getAccountInfo", at, { encoding: "base64", commitment: "confirmed" });
  return value && { owner: value.owner, data: Uint8Array.from(atob(value.data[0]), (c) => c.charCodeAt(0)) };
}
const squads = async (at) => { const a = await owned(at); return a?.owner === SQUADS ? a.data : null };
async function open(at) {
  if (from58(at)?.length !== 32) throw Error("That isn’t a Solana address.");
  const first = await owned(at); if (!first) throw Error("There is no account at this address on mainnet.");
  if (first.owner !== SQUADS) throw Error("This account isn’t from Squads. In Squads, open the transaction and copy its address.");
  let r; try { r = read(first.data) } catch (e) { throw Error(`We can’t read this one. ${e.message}`) }
  if (r?.kind === "multisig") throw Error("This is the multisig itself. Paste the address of one of its proposals.");
  if (r?.kind === "batch") throw Error("This is a batch. We can’t read those yet.");
  if (!r) throw Error("This account of Squads isn’t a proposal.");
  const content = await contentAt(r.multisig, r.number), other = r.kind === "proposal" ? content : await proposalAt(r.multisig, r.number);
  if (r.kind !== "proposal" && content !== at) throw Error("This account isn’t where Squads keeps it.");
  const [second, multi] = await Promise.all([squads(other), squads(r.multisig)]), safe = (d) => { try { return d && read(d) } catch { return null } };
  const data = r.kind === "proposal" ? second : first.data; if (!data) throw Error("What this proposal did isn’t on chain any more. Squads lets a team close old ones.");
  const t = r.kind === "proposal" ? read(data) : r; if (t?.kind === "batch") throw Error("This is a batch. We can’t read those yet.");
  if (!t?.multisig || t.multisig !== r.multisig || t.number !== r.number) throw Error("The proposal and its content don’t belong together.");
  await show({ t, data, all: t.kind === "transfers" ? await addresses(t) : null, p: r.kind === "proposal" ? r : safe(second), m: safe(multi) });
}
let turn = 0;
$("ask").onsubmit = async (e) => {
  e.preventDefault(); const at = $("at").value.trim().split(/[/?#]/).filter((x) => from58(x)?.length === 32).at(-1) ?? $("at").value.trim(), mine = ++turn;
  if (!at) return $("at").focus();
  $("go").disabled = true; $("go").textContent = "Reading…";
  try { await open(at); history.replaceState(null, "", `#${at}`) } catch (e) { console.warn(e); if (mine === turn) $("out").replaceChildren(el("div", { className: "sheet" }, el("p", { className: "warn", style: "margin:0" }, e.message))) }
  $("go").disabled = false; $("go").textContent = "Read it";
};
// Our own test on mainnet: a proposal to send 5 SOL out of an empty vault, and nobody has the keys for its second vote.
$("example").onclick = () => { $("at").value = "AUVhWEzsYBqYNSY6V6yNKTjstvbwNXw78RG5t5nTdpjC"; $("ask").requestSubmit() };
const say = (words, how) => { $("then").textContent = words; $("then").className = how };
$("plain").onclick = () => say("Squads counts your vote. The thief is one step closer to your money.", "bad");
$("checked").onclick = () => say("The transaction fails. There is no vote, and now you know.", "good");
const from = () => { const at = location.hash.slice(1); if (from58(at)?.length === 32 && at !== "") { $("at").value = at; $("ask").requestSubmit() } };
addEventListener("hashchange", from); from();
