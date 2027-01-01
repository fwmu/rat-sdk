import { gameboy } from "./gb.js";
import { Cable } from "./cable.js";

if (top !== self) { document.body.textContent = "Open this page by itself."; throw new Error("framed") }

const $ = id => document.getElementById(id);
const NETS = {
  mainnet: { url: "https://solana-rpc.publicnode.com", store: "pocket-signer-mainnet", link: "" },
  devnet: { url: "https://api.devnet.solana.com", store: "pocket-signer-key", link: "?cluster=devnet" },
};
let net = localStorage.getItem("pocket-signer-net") === "devnet" ? "devnet" : "mainnet";
const FEE = 5000, ROOM = 1167, SYSTEM = new Uint8Array(32);
const at = await (await fetch("signer.json")).json(), plain = new Uint8Array(await (await fetch("signer.gb")).arrayBuffer());
const context = $("screen").getContext("2d"), image = context.createImageData(160, 144);
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
function say(text, bad, link) {
  $("say").textContent = text; $("say").classList.toggle("bad", !!bad);
  if (link) { const a = document.createElement("a"); a.href = link; a.target = "_blank"; a.rel = "noopener"; a.textContent = "See it on chain"; $("say").append(" ", a) }
}

const LETTERS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function change(digits, from, to) {
  const out = [];
  for (let n of digits) { for (let i = 0; i < out.length; i++) { n += out[i] * from; out[i] = n % to; n = Math.floor(n / to) } while (n) { out.push(n % to); n = Math.floor(n / to) } }
  for (const n of digits) { if (n) break; out.push(0) }
  return out.reverse();
}
const to58 = bytes => change(bytes, 256, 58).map(i => LETTERS[i]).join("");
const from58 = text => [...text].every(c => LETTERS.includes(c)) ? Uint8Array.from(change([...text].map(c => LETTERS.indexOf(c)), 58, 256)) : null;
const to64 = bytes => btoa(String.fromCharCode(...bytes)), from64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

// ---- the key: made in this browser and kept in it ----
let seed, me, checker;
/** The key of this network. Two tabs that open at once must not make two, or one of them shows an address that nobody has the key to. */
async function key() {
  const { store } = NETS[net];
  const stored = await navigator.locks.request(store, async () => {
    if (!localStorage.getItem(store)) {
      const pair = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
      localStorage.setItem(store, to64(new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).slice(-32)) + " " + to64(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))));
    }
    return localStorage.getItem(store);
  });
  [seed, me] = stored.split(" ").map(from64);
  checker = await crypto.subtle.importKey("raw", me, "Ed25519", false, ["verify"]);
}

// ---- the ROM, with this key and maybe a transaction in it ----
let machine, url, waiting = null;
function rom(message, first = 0) {
  const r = plain.slice();
  if (me) {
    const old = plain.slice(at.pubkey, at.pubkey + 32);
    for (let i = 0; i + 32 <= r.length; i++) if (r[i] === old[0] && same(r.subarray(i, i + 32), old)) r.set(me, i);   // the examples are from this key too
    r.set(seed, at.seed);
  }
  if (message) {
    r.fill(0, at.own, at.own + 20 + ROOM);
    r.set(new TextEncoder().encode("Your own"), at.own);
    r[at.own + 18] = message.length & 255; r[at.own + 19] = message.length >> 8;
    r.set(message, at.own + 20);
  }
  r[at.first] = first;
  r[0x14e] = r[0x14f] = 0;
  const sum = r.reduce((a, b) => a + b, 0) & 0xffff;
  r[0x14e] = sum >> 8; r[0x14f] = sum & 255;
  return r;
}
let opening = false, beat = 0, taps = []; const held = new Set();
/** Starts the Game Boy again. With `entry`, it opens that line of its menu: it presses A once the menu is there. */
function start(message, entry) {
  const r = rom(message, entry);
  machine = gameboy(r); held.clear(); taps = []; opening = entry !== undefined; beat = 0; show();
  URL.revokeObjectURL(url); url = URL.createObjectURL(new Blob([r])); $("get").href = url;
  if (!opening) return;
  document.activeElement?.blur();   // so that Enter is Start
  $("unit").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// ---- Solana ----
async function rpc(on, method, ...params) {
  let answer;
  try { answer = await (await fetch(NETS[on].url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json() }
  catch { throw "I can’t reach Solana. Try again in a moment." }
  if (answer.error) { const e = new Error(answer.error.message); e.code = answer.error.code; throw e }
  return answer.result;
}
let lamports = null;
const inSol = n => `${n / 1000000000n}.${String(n % 1000000000n).padStart(9, "0")}`.replace(/\.?0+$/, "");
async function balance() {
  if (!me) return;
  const on = net, { value } = await rpc(on, "getBalance", to58(me), { commitment: "confirmed" });
  if (on !== net) return;
  lamports = value; $("balance").textContent = `${inSol(BigInt(value))} SOL`;
}
const quietly = f => f().catch(() => {});
/** "0.1" in lamports, without going through a float. */
function amountOf(text) {
  const m = /^(\d{0,9})(?:[.,](\d{0,9}))?$/.exec(text.trim());
  if (!m || !(m[1] || m[2])) return null;
  return BigInt(m[1] || 0) * 1000000000n + BigInt((m[2] || "").padEnd(9, "0"));
}
$("send").onsubmit = async e => {
  e.preventDefault();
  const to = from58($("to").value.trim()), n = amountOf($("amount").value);
  if (!to || to.length !== 32) return say("That isn’t a Solana address.", true), $("to").focus();
  if (same(to, me) || same(to, SYSTEM)) return say(same(to, me) ? "That’s this Game Boy’s own address." : "Nobody owns that address.", true), $("to").focus();
  if (!n) return say("How much SOL?", true), $("amount").focus();
  $("go").disabled = true;
  try {
    const on = net;
    await balance();
    if (n + BigInt(FEE) > BigInt(lamports)) throw lamports ? "You don’t have that much. Sending also costs 0.000005 SOL." : "There’s no SOL in it yet. Look under Receive.";
    const { value } = await rpc(on, "getLatestBlockhash", { commitment: "confirmed" });
    if (on !== net) return;
    const data = new Uint8Array(12); data[0] = 2; new DataView(data.buffer).setBigUint64(4, n, true);
    const message = Uint8Array.from([1, 0, 1, 3, ...me, ...to, ...SYSTEM, ...from58(value.blockhash), 1, 2, 2, 0, 1, 12, ...data]);
    waiting = { on, message, checker, last: value.lastValidBlockHeight };
    start(message, at.line);
    say("Check it on the Game Boy, then press Start.");
    if (cable) { const w = waiting; wire = wire.then(() => overCable(w)) }
  } catch (e) { wrong(e) } finally { $("go").disabled = false }
};
$("max").onclick = async () => {
  try { await balance(); $("amount").value = lamports > FEE ? inSol(BigInt(lamports - FEE)) : "0" } catch (e) { wrong(e) }
};
function wrong(e) {
  if (typeof e === "string") return say(e, true);
  if (/blockhash not found/i.test(e.message)) return say("That took more than a minute, so it ran out and nothing was sent. Put it on the Game Boy again.", true);
  if (/rent/i.test(e.message)) return say("Solana wants at least 0.00089 SOL in every address that has any. Send more to a new address, or use Max to empty yours.", true);
  console.error(e); say(`It didn’t work: ${e.message}`, true);
}
/** The Game Boy on this page has signed. */
function signed() {
  const [low, high] = machine.read(at.mlen, 2);
  if (!same(machine.read(at.msg, low + high * 256), waiting.message)) { waiting = null; return }
  deliver(machine.read(at.sig, 64));
}
/** Sends what we asked for, if the signature is right. */
async function deliver(sig) {
  const { on, message, checker, last } = waiting; waiting = null;
  const id = to58(sig), link = `https://explorer.solana.com/tx/${id}${NETS[on].link}`;
  $("go").disabled = $("max").disabled = true;
  try {
    if (!await crypto.subtle.verify("Ed25519", checker, sig, message)) throw "The signature is wrong, so I didn’t send it.";
    say("Signed. Sending it…"); $("say").scrollIntoView({ block: "nearest", behavior: "smooth" });
    const whole = to64([1, ...sig, ...message]);
    // Only -32002 says for sure that it went nowhere. After anything else, like a lost connection, it may be on its way.
    try { await rpc(on, "sendTransaction", whole, { encoding: "base64", preflightCommitment: "confirmed" }) } catch (e) { if (e.code === -32002) throw e }
    const end = await landed(on, id, whole, last);
    if (end === "refused") say("Solana refused it. Nothing arrived.", true, link);
    else if (end === "late") say("It didn’t get in on time, so nothing was sent. You can try again.", true);
    else if (end === "unknown") say("I lost the connection. Look at this before you send it again:", true, link);
    else { say("Sent!", false, link); $("amount").value = "" }
    quietly(balance);
  } catch (e) { wrong(e) } finally { $("go").disabled = $("max").disabled = false }
}
/** Waits until it is in, or can never be, and sends the same bytes again meanwhile. Twice the same is still one payment. */
async function landed(on, id, whole, last) {
  const from = Date.now();
  for (; Date.now() < from + 180000; await new Promise(r => setTimeout(r, 1500))) {
    if (whole && Date.now() > from + 8000) say("Still on its way. Don’t send it again.");
    try {
      const height = last && await rpc(on, "getBlockHeight", { commitment: "confirmed" });   // asked first, so that a status after it is newer
      const { value: [s] } = await rpc(on, "getSignatureStatuses", [id], { searchTransactionHistory: true });
      if (s?.err) return "refused";
      if (s && s.confirmationStatus !== "processed") return "in";
      if (!s && last && height > last + 5) return "late";
      if (whole) rpc(on, "sendTransaction", whole, { encoding: "base64", skipPreflight: true, maxRetries: 0 }).catch(() => {});
    } catch {}
  }
  return "unknown";
}
// The file is the one that `solana` uses: the 32 secret bytes, then the 32 public ones.
$("save").onclick = () => {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify([...seed, ...me])], { type: "application/json" }));
  a.download = `pocket-signer-${to58(me).slice(0, 6)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  localStorage.setItem(NETS[net].store + "-saved", to58(me)); navigator.storage?.persist?.(); mine();
  say("Saved. Whoever has that file has the SOL, so keep it to yourself.");
};
/** On mainnet the address only shows once the key is saved: what comes in must be able to go out. */
function mine() {
  const ok = net === "devnet" || localStorage.getItem(NETS[net].store + "-saved") === to58(me);
  $("mine").textContent = ok ? to58(me) : ""; $("mine").hidden = $("copy").hidden = !ok; $("drop").hidden = net !== "devnet";
  $("why").textContent = ok ? "This is your Game Boy’s address." : "First save your key. If this browser forgets it, that file is the only way to your SOL.";
  $("save").classList.toggle("main", !ok); $("save").textContent = ok ? "Save key again" : "Save my key";
}
for (const b of document.querySelectorAll("[data-net]")) b.onclick = async () => {
  if (b.dataset.net === net || $("go").disabled) return;
  net = b.dataset.net; localStorage.setItem("pocket-signer-net", net); await open();
  // A new test Game Boy gets its first SOL by itself.
  if (net === "devnet" && me) { await balance().catch(() => {}); if (lamports === 0 && !localStorage.getItem("pocket-signer-gift")) { localStorage.setItem("pocket-signer-gift", "1"); drip() } }
};
$("copy").onclick = async () => { try { await navigator.clipboard.writeText(to58(me)); say("Copied.") } catch { getSelection().selectAllChildren($("mine")); say("Press Ctrl+C or Command+C to copy it.") } };
/** Free test SOL: from our own faucet, or else from Solana's. */
async function drip() {
  const mine = me; $("drop").disabled = true; say("Getting you some free test SOL…");
  try {
    const { value } = await rpc("devnet", "getLatestBlockhash", { commitment: "confirmed" });
    const r = await fetch("drip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: to58(mine), blockhash: value.blockhash }) });
    const id = r.ok ? await rpc("devnet", "sendTransaction", (await r.json()).transaction, { encoding: "base64", preflightCommitment: "confirmed" })
      : await rpc("devnet", "requestAirdrop", to58(mine), 1e9);
    const end = await landed("devnet", id);
    if (mine !== me) return;
    if (end === "in") { await balance(); say("You have free test SOL. Try sending some.") } else say("The faucet is slow. It may still come.");
  } catch {
    if (mine !== me) return;
    say("No free test SOL right now. Copy your address, and ask at ", true);
    const a = document.createElement("a"); a.href = "https://faucet.solana.com"; a.target = "_blank"; a.rel = "noopener"; a.textContent = "faucet.solana.com"; $("say").append(a);
  } finally { $("drop").disabled = false }
}
$("drop").onclick = drip;

// ---- reading any transaction ----
function bytesOf(text) {
  text = text.replace(/\s+/g, "");
  if (!text) throw "Paste a transaction first.";
  const ways = [];
  if (/^[A-Za-z0-9+/_-]+=*$/.test(text)) try { ways.push(from64(text.replace(/-/g, "+").replace(/_/g, "/"))) } catch {}
  if (text.length < 1800) { const b = from58(text); if (b) ways.push(b) }
  return ways;
}
/** Whether the bytes could be a message: the header fits the accounts, and the accounts fit the bytes. */
function isMessage(m) {
  const i = m[0] & 128 ? 1 : 0, [signers, ro, rest, keys] = m.subarray(i, i + 4);
  return (m[0] < 128 || m[0] === 128) && signers > 0 && signers < 20 && ro < signers && keys < 128 && signers + rest <= keys && i + 4 + keys * 32 + 33 <= m.length;
}
/** A transaction has its signatures in front. The Game Boy reads the message behind them. */
function messageOf(text) {
  for (const b of bytesOf(text)) {
    const after = b.subarray(1 + b[0] * 64);
    if (b[0] && b[0] < 20 && isMessage(after) && after[after[0] & 128 ? 1 : 0] === b[0]) return after;
    if (isMessage(b)) return b;
  }
  throw "That isn’t a Solana transaction that I can read.";
}
$("load").onclick = () => {
  try {
    const m = messageOf($("tx").value);
    if (m.length > ROOM) throw "It’s too big.";
    waiting = null; start(m, at.line); say("Press A to read on.");
  } catch (e) { wrong(e) }
};
$("vote").onclick = () => { waiting = null; start(null, 4); say("You’re voting in a Squads multisig. Press A to see what the proposal does.") };
$("scam").onclick = () => { waiting = null; start(null, 2); say("“Claim FREE airdrop!” Press A to see what it really does.") };

// ---- a real Game Boy, over its link cable ----
let cable = null, wire = Promise.resolve();
const pause = ms => new Promise(r => setTimeout(r, ms));
$("wire").hidden = !navigator.serial;
$("plug").onclick = async () => {
  let port;
  try { port = await navigator.serial.requestPort() } catch { return }   // closed without a choice
  try {
    await port.open({ baudRate: 115200 });
    const c = new Cable(port); await c.hello(); cable = c;
    port.addEventListener("disconnect", () => { cable = null; $("plug").textContent = "Connect"; $("plug").disabled = false; say("The cable is gone.", true) });
    $("plug").textContent = "Connected"; $("plug").disabled = true;
    say("Connected. Now choose what to send. Your Game Boy needs the ROM from this page.");
  } catch (e) { port.close().catch(() => {}); wrong(e) }
};
/** Gives `w` to the real Game Boy, and sends it once that has signed. Stops when something else is waiting. */
async function overCable(w) {
  const mine = () => cable && waiting === w;
  try {
    for (let first = true; mine(); first = false) {
      try { await cable.send(w.message); break } catch (e) {
        if (!/didn’t get it/.test(e.message)) throw e;
        if (first && mine()) say("On your Game Boy, pick “From the link cable”.");
        await pause(1000);
      }
    }
    if (mine()) say("Check it on your Game Boy, then press Start there.");
    const until = Date.now() + 180000, sig = mine() && await cable.signature(() => mine() && Date.now() < until);
    if (sig && mine()) await deliver(sig);
  } catch (e) { cable = null; $("plug").textContent = "Connect"; $("plug").disabled = false; wrong(e) }
}

// ---- the tabs ----
const tabs = [...document.querySelectorAll("[role=tab]")];
function choose(tab, focus) {
  for (const t of tabs) { const on = t === tab; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; $(t.getAttribute("aria-controls")).hidden = !on }
  say(""); if (focus) tab.focus();
}
for (const [i, t] of tabs.entries()) {
  t.onclick = () => choose(t);
  t.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); choose(tabs[(i + d + tabs.length) % tabs.length], true) } };
}

// ---- the buttons ----
const KEYS = { ArrowRight: 1, ArrowLeft: 2, ArrowUp: 4, ArrowDown: 8, x: 16, a: 16, z: 32, b: 32, Shift: 64, Enter: 128 };
const keyOf = e => KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
function show() { for (const b of document.querySelectorAll("[data-key]")) b.classList.toggle("down", held.has(+b.dataset.key)) }
// A tap can be shorter than a frame, so each press lasts for at least three.
const press = k => { if (!held.has(k)) { held.add(k); taps.push([3, k]); opening = false; navigator.vibrate?.(8) } show() }, release = k => { held.delete(k); show() };
addEventListener("keydown", e => {
  const k = keyOf(e);
  if (!k || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea") || (e.key === "Enter" && e.target.closest?.("a, button"))) return;
  if (k !== 64) e.preventDefault();
  if (!e.repeat) press(k);
});
addEventListener("keyup", e => { const k = keyOf(e); if (k) release(k) });
addEventListener("blur", () => { held.clear(); show() });
for (const b of document.querySelectorAll("[data-key]")) {
  const k = +b.dataset.key;
  b.onpointerdown = e => { e.preventDefault(); document.activeElement?.blur(); b.setPointerCapture(e.pointerId); press(k) };
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => release(k);
  b.onkeydown = e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (!e.repeat) press(k) } };
  b.onkeyup = e => { if (e.key === " " || e.key === "Enter") release(k) };
  b.oncontextmenu = e => e.preventDefault();
}
function buttons() {
  if (opening) {
    // The menu may not be listening yet, so it presses until the screen changes.
    if (text().includes("Pick a transaction")) return beat++ % 16 < 6 ? 16 : 0;
    if (beat) opening = false;
    return 0;
  }
  let down = 0;
  for (const k of held) down |= k;
  for (const t of taps) { down |= t[1]; t[0]-- }
  taps = taps.filter(t => t[0] > 0);
  return down;
}

// ---- it runs ----
const text = () => String.fromCharCode(...machine.read(at.shadow, 360).map(c => c + 32));
let last = performance.now(), owed = 0;
function draw(now) {
  owed = Math.min(owed + (now - last) * .0597, 4); last = now;
  let words = text();
  // Signing is 25 seconds of arithmetic on the real thing. Here it runs as fast as your computer can.
  if (words.includes("Signing")) { const end = performance.now() + 12; do machine.frame(0); while (performance.now() < end); owed = 0 }
  else for (; owed >= 1; owed--) machine.frame(buttons());
  words = text();
  $("start").classList.toggle("now", words.includes("Press START"));
  if (waiting && words.includes("SIGNED") && same(machine.read(at.msg, waiting.message.length), waiting.message)) signed();
  image.data.set(machine.picture); context.putImageData(image, 0, 0);
  requestAnimationFrame(draw);
}
async function open() {
  waiting = null; lamports = null; me = null; $("balance").textContent = "…"; say("");
  for (const b of document.querySelectorAll("[data-net]")) b.setAttribute("aria-pressed", b.dataset.net === net);
  try { await key(); mine() } catch {
    say("This browser can’t make a Solana key. You can still read transactions.", true); $("balance").textContent = "No key";
    for (const id of ["go", "max", "copy", "drop", "save"]) $(id).disabled = true;
  }
  start(); quietly(balance);
}
await open(); requestAnimationFrame(draw);
setInterval(() => { if (!document.hidden) quietly(balance) }, 20000);
