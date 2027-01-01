import { stage, levelOf, LANE } from "./draw.js";
import { Track, Run, seedOf, replay, tapeOf, movesOf, robot, CHEESE, CRATE, LEVEL, MOST } from "./model.js";
import { wallets, connect, sign } from "./wallet.js";
import { to58, from58, to64, from64, same, own, games, only, lists, record } from "./chain.js";

if (top !== self) { document.body.textContent = "Open this page by itself."; throw new Error("framed") }

const $ = id => document.getElementById(id), CONFIG = await (await fetch("config.json")).json();
// The keys are the Pocket Signer's, so what's left in one can be sent on from the other.
const NETS = {
  mainnet: { url: "https://solana-rpc.publicnode.com", store: "pocket-signer-mainnet", link: "" },
  devnet: { url: "https://api.devnet.solana.com", store: "pocket-signer-key", link: "?cluster=devnet" },
};
for (const n in NETS) NETS[n].program = CONFIG[n] ? from58(CONFIG[n]) : null;
// How they play: with a "wallet" they have, a "browser" wallet made here, or for "free" on test SOL. Null until they pick.
const WAYS = { wallet: "mainnet", browser: "mainnet", free: "devnet" };
let way = localStorage.getItem("run-way"), theirs = null;
if (!WAYS[way]) way = localStorage.getItem("run-net") === "devnet" ? "free" : localStorage.getItem(NETS.mainnet.store + "-saved") ? "browser" : null;
let net = WAYS[way] ?? "mainnet";
const FEE = 5000, CLOCK = "SysvarC1ock11111111111111111111111111111111", BUDGET = from58("ComputeBudget111111111111111111111111111111");
const text = s => new TextEncoder().encode(s), many = n => n.toLocaleString("en-US"), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
const brief = address => `${address.slice(0, 4)}…${address.slice(-4)}`;
function write(where, words, bad, ...links) {
  where.textContent = words; where.classList.toggle("bad", !!bad);
  for (const [label, href] of links) { const a = document.createElement("a"); a.href = href; a.target = "_blank"; a.rel = "noopener"; a.textContent = label; where.append(" ", a) }
}
const say = (...a) => write($("say"), ...a), tell = (...a) => write($("tell"), ...a), remark = (...a) => write($("note"), ...a), picked = (...a) => write($("picked"), ...a);

// ---- the key: made in this browser and kept in it ----
let seed, me = null, mine = null, table = null, day = Math.floor(Date.now() / 864e5), skew = 0;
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
}

// ---- Solana ----
async function rpc(on, method, ...params) {
  let answer;
  try { answer = await (await fetch(NETS[on].url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json() }
  catch { throw "I can’t reach Solana. Try again in a moment." }
  if (answer.error) { const e = new Error(answer.error.message); e.code = answer.error.code; e.data = answer.error.data; throw e }
  return answer.result;
}
const quietly = f => f().catch(() => {}), pause = ms => new Promise(r => setTimeout(r, ms));
const inSol = n => (n / 1e9).toFixed(9).replace(/\.?0+$/, "");
const program = on => NETS[on].program, today = () => Math.floor((Date.now() / 1000 + skew) / 86400);
let lamports = null, board = null, list = "today", busy = false;
/** Everything the page shows, in one question: the balance, this player's record, the board and Solana's clock. */
async function look() {
  const on = net, who = me;
  const { value } = await rpc(on, "getMultipleAccounts", [to58(table), CLOCK, ...me ? [to58(me), to58(mine)] : []], { encoding: "base64", commitment: "confirmed" });
  if (on !== net || who !== me) return;
  const [b, clock, wallet, rec] = value, bytes = a => from64(a.data[0]), ours = a => a && a.owner === to58(program(on));
  if (clock) skew = Number(new DataView(bytes(clock).buffer).getBigInt64(32, true)) - Date.now() / 1000;
  board = ours(b) ? lists(bytes(b)) : { day: 0, today: [], ever: [] }; board.there = !!ours(b); board.mine = ours(rec) ? record(bytes(rec)) : null;
  if (me) { lamports = wallet?.lamports ?? 0; $("balance").textContent = `${inSol(lamports)} SOL`; named() }
  crowd[on] = on === "mainnet" ? fromBoard(board, on) : crowd[on] ?? fromBoard(board, on);
  showlist(); marks(); quietly(everyone);
}
const MOST_SHOWN = 20, crowd = {};
/** Our own wallet, which tries new versions of the program on devnet with a robot. */
const TESTER = "5fE3kynUH3xSyAivBZeXbhkyKN2WJnYZtVzX8tiQKpT3";
const fromBoard = (b, on) => ({ today: b.day === today() ? b.today.map(p => ({ ...p, on })) : [], ever: b.ever.map(p => ({ ...p, on })) });
/** Mainnet's list has its ten best. Of the free players it takes all, from their own records. */
async function everyone() {
  await Promise.all([
    net === "mainnet" || quietly(async () => {
      const { value } = await rpc("mainnet", "getAccountInfo", to58(await own(program("mainnet"), text("board"))), { encoding: "base64", commitment: "confirmed" });
      if (value?.owner === to58(program("mainnet"))) crowd.mainnet = fromBoard(lists(from64(value.data[0])), "mainnet"), showlist();
    }),
    quietly(async () => {
      let all;
      for (let i = 0; i < 3 && !all; i++) { if (i) await pause(2500 * i); try { all = await rpc("devnet", "getProgramAccounts", to58(program("devnet")), { encoding: "base64", commitment: "confirmed", filters: [{ dataSize: 73 }] }) } catch {} }
      if (!all) {   // too many questions for one server: the ten best are in one account
        const { value } = await rpc("devnet", "getAccountInfo", to58(await own(program("devnet"), text("board"))), { encoding: "base64", commitment: "confirmed" });
        crowd.devnet ??= fromBoard(lists(from64(value.data[0])), "devnet"); for (const l of Object.values(crowd.devnet)) { const i = l.findIndex(p => to58(p.who) === TESTER); if (i >= 0) l.splice(i, 1) } return;
      }
      all = all.map(({ account }) => from64(account.data[0])).filter(d => d[0] === 1).map(d => ({ who: d.slice(1, 33), ...record(d) })).filter(p => to58(p.who) !== TESTER);
      crowd.devnet = { today: all.filter(p => p.day === today() && p.today).map(p => ({ who: p.who, score: p.today, on: "devnet" })), ever: all.filter(p => p.best).map(p => ({ who: p.who, score: p.best, on: "devnet" })) };
    }),
  ]);
  showlist();
}
const ranked = which => [...crowd.mainnet?.[which] ?? [], ...crowd.devnet?.[which] ?? []].sort((a, b) => b.score - a.score);
function showlist() {
  if (!board) return;
  const rows = ranked(list).slice(0, MOST_SHOWN);
  $("about").textContent = "Runs on Solana mainnet and free runs, together. A new day starts at 00:00 UTC.";
  $("none").hidden = !!rows.length; $("none").textContent = list === "today" ? "Nobody has run today. Be the first." : "No scores yet. Be the first.";
  $("list").replaceChildren(...rows.map((p, i) => {
    const li = document.createElement("li"), n = document.createElement("i"), who = document.createElement("span"), score = document.createElement("b"), go = document.createElement("button"), address = to58(p.who);
    n.textContent = i + 1; n.className = `at${i + 1}`; score.textContent = many(p.score); go.type = "button"; go.textContent = "Watch";
    if (me && same(p.who, me)) { li.className = "you"; who.textContent = "You" } else { const c = document.createElement("code"); c.textContent = brief(address); c.title = address; who.append(c) }
    go.setAttribute("aria-label", `Watch the run in place ${i + 1}`); go.onclick = () => watch(p.who, p.score, list === "today" ? today() : null, p.on);
    li.append(n, who, score, go); return li;
  }));
}

// ---- a run ----
const draw = stage($("stage")), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (!draw) $("how").textContent = "This browser can’t draw it. The game needs WebGL 2.", $("play").disabled = $("way-free").disabled = true;
/** How many rows go by in a second. */
const pace = at => 7.5 + 8.5 * (1 - Math.exp(-at / 750));
let lift = 1, g = null, mode = "menu", queue = [], best = 0;
const lookahead = .4;   // a row counts this much before the rat gets there, so a late turn still looks like a turn
/** `moves` makes it a film: the rat does those, and nothing else. */
function fresh(player, on, moves) {
  g = { player, day: on, run: new Run(seedOf(player, on)), p: -3, x: 0, lane: 1, jump: null, moves, eaten: new Set(), crumbs: [], shake: 0, dead: 0, combo: 0, last: -9, slow: 1, lean: 0, squash: 0 };
  queue = []; $("banner").classList.remove("go");
}
const nobody = new Uint8Array(32);
function menu() { mode = "menu"; const s = me ?? nobody, on = today(); fresh(s, on, [...movesOf(robot(seedOf(s, on), 500).tape)]); g.p = 0; panes(way ? "ready" : "pick") }
let under = null, above = null;   // the pane that belongs to the game now, and the sheet on top of it
function panes(show = null) { under = show; above = null; arrange() }
function sheet(id) { if (mode === "run" || busy) return; above = id; arrange(); $("shut").textContent = under === "ready" ? "Play" : "Back"; ($(id).querySelector("[data-shut]") ?? $(id).querySelector("[data-close]")).focus({ preventScroll: true }) }
function arrange() { for (const id of ["pick", "ready", "over", "paused", "film", "best", "purse"]) $(id).hidden = id !== (above ?? under); $("game").classList.toggle("on", mode === "run"); $("pocket").hidden = !way; $("game").classList.toggle("up", !!above) }
function shut() { if (above === "purse" && under === "ready") return play(); above = null; arrange() }
function play() {
  if (!draw || busy || !way) return;
  if (moved) { moved = false; return theirs ? open() : leave() }
  search++; day = today(); fresh(me ?? nobody, day); mode = "run"; panes(); marks(); sound(); music(true); banner(levelOf(0).name); document.activeElement?.blur();
}
function banner(words, hit) { if (mode === "menu") return; const b = $("banner"); b.textContent = words; b.classList.toggle("hit", !!hit); b.classList.remove("go"); void b.offsetWidth; b.classList.add("go") }
const marks = () => { best = Math.max(best, board?.mine?.best ?? 0); $("mark").textContent = best ? `Best ${many(best)}` : "" };
/** What a button does. A move waits for the next row, and one more can wait behind it. */
function act(move) {
  if (mode !== "run" || g.dead) return;
  if (move < 3) { const lane = queue.reduce((l, m) => l + [0, -1, 1, 0][m], g.run.lane) + (move === 1 ? -1 : 1); if (lane < 0 || lane > 2) return }
  if (queue.length < 2) queue.push(move); else queue[1] = move;
  aim();
}
function aim() { const m = g.moves ? g.moves[g.run.at] : queue[0]; g.lane = g.run.lane + (m === 1 && g.run.lane > 0 ? -1 : m === 2 && g.run.lane < 2 ? 1 : 0) }
function row() {
  const r = g.run, i = r.at;
  let move = 0;
  if (g.moves) { if (i >= g.moves.length) return finish(); move = g.moves[i] }
  else if (queue.length && r.can(queue[0])) move = queue.shift();
  else if (queue.length && queue[0] < 3) queue.shift();
  if (i >= MOST) return finish();
  const why = r.step(move);
  if (move === 3) { g.jump = Math.min(g.p, i - lookahead); if (mode !== "menu") note([[300, 0], [620, .06]], "triangle", .12, .16) }
  g.lane = r.lane;
  if (why) return crash(why, i);
  if (r.ate) {
    g.eaten.add(i * 3 + r.lane); g.combo = i - g.last < 3 ? Math.min(g.combo + 1, 14) : 0; g.last = i;
    if (mode !== "menu") { const hz = 660 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33][g.combo] / 12); note([[hz, 0], [hz * 1.335, .045]], "sine", .1, .13) }
    for (let n = 0; n < 7; n++) g.crumbs.push({ row: i, x: (r.lane - 1) * LANE, y: .8, z: 0, vx: (Math.random() - .5) * 6, vy: 2 + Math.random() * 4, vz: -Math.random() * 6, age: 0, size: .06 + Math.random() * .07 });
  }
  if (r.at % LEVEL === 0 && mode === "run") { banner(levelOf(r.at).name); note([[523, 0], [659, .08], [784, .16], [1046, .24]], "square", .05, .3) }
}
function crash(why, i) {
  g.dead = 1e-6; g.why = why; g.at = i; g.shake = still ? 0 : .75; banner(why === "trap" ? "Snap!" : "Bonk!", true); if (!still && mode !== "menu") { $("flash").classList.remove("go"); void $("flash").offsetWidth; $("flash").classList.add("go") } g.slow = .0; g.combo = 0; if (why === "trap") g.snapped = i;
  for (let n = 0; n < 30; n++) g.crumbs.push({ x: g.x, y: .9, z: -.5, vx: (Math.random() - .5) * 13, vy: 2 + Math.random() * 8, vz: Math.random() * 6 - 1, age: 0, size: .07 + Math.random() * .12, star: n % 3 === 0, colour: n % 3 === 1 ? why === "crate" ? [.5, .24, .07] : [.6, .64, .7] : n % 2 ? undefined : [1, 1, 1] });
  if (mode !== "menu") { music(false); note([[210, 0], [105, .05], [52, .1]], "sawtooth", .17, .3); note([[1250, 0]], "square", .05, .07); hiss(.4, .22); note([[420, .1], [560, .18], [740, .26], [900, .34]], "sine", .08, .12); navigator.vibrate?.([50, 480, 30]) }
}
/** A crash, in seconds: a stop for the hit, a somersault, and at DOWN the rat sits there and sees stars. */
const HIT = still ? 0 : .07, DOWN = still ? .1 : .72;
function thud() {
  g.shake = still ? 0 : .22; for (let n = 0; n < 34; n++) { const a = n / 34 * 2 * Math.PI + Math.random() * .2, far = 2.2 + Math.random() * 2.6; g.crumbs.push({ x: g.x + Math.cos(a) * .4, y: .1, z: Math.sin(a) * .4, vx: Math.cos(a) * far, vy: .8 + Math.random() * 1.6, vz: Math.sin(a) * far, age: .5 + Math.random() * .25, size: .03 + Math.random() * .06, colour: [.95, .78, .5] }) }
  if (mode !== "menu") { note([[92, 0], [58, .04]], "triangle", .3, .2); hiss(.18, .14); for (let k = 0; k < 3; k++) note([[1900 + k * 140, .3 + k * .34], [2350 + k * 140, .38 + k * .34]], "sine", .022, .08) }
}
/** The end of a run: a crash, or the end of the road. */
function finish() {
  if (mode === "menu") return menu();
  if (mode === "film") { if (!g.over) { g.over = true; g.slow = 0; $("whose").textContent += " That was the whole run." } return }
  if (g.over) return; g.over = true; g.slow = 0; music(false);
  const score = g.run.score, was = best; mode = "over"; best = Math.max(best, score); marks();
  ready = null; if (score > 0) keep({ player: to58(g.player), day: g.day, tape: to64(tapeOf(g.run.moves)), score });
  count(score); $("gap").classList.toggle("new", score > was);
  $("gap").textContent = g.run.at >= MOST ? "You got to the end of the road!" : score > was ? was ? `New best! ${many(score - was)} more than before.` : "Your first run." : `${many(was - score + 1)} more to beat your best.`;
  offer(score); panes("over"); $("again").focus({ preventScroll: true });
}

// ---- putting a score on Solana ----
/** The score runs up to what it is. */
function count(score) { const from = performance.now(), up = now => { if (mode !== "over") return; const t = still ? 1 : clamp((now - from) / 700); $("got").textContent = many(Math.round(score * (1 - (1 - t) ** 3))); if (t < 1) requestAnimationFrame(up) }; up(from) }
let ready = null;
/** Runs that aren't on Solana yet: the best of each player and day. They stay here until they're sent or too old, whoever plays in between. */
const KEPT = "run-unsent";
function unsent() {
  let all = []; try { all = JSON.parse(localStorage.getItem(KEPT)) ?? [] } catch {}
  try { const old = JSON.parse(localStorage.getItem("run-kept")); if (old) { all.push(old); localStorage.setItem(KEPT, JSON.stringify(all)); localStorage.removeItem("run-kept") } } catch {}   // there used to be room for one
  return (Array.isArray(all) ? all : []).filter(r => r && typeof r.tape === "string" && r.score > 0 && r.day >= today() - 1);
}
const store = all => { try { localStorage.setItem(KEPT, JSON.stringify(all.slice(-20))) } catch {} };   // no room or not allowed: it can still be sent now
/** Keeps a run, and gets the one to send: this one, or a better one from the same day that's still waiting. */
function keep(r) {
  const all = unsent(), old = all.find(k => k.player === r.player && k.day === r.day);
  if (old && old.score >= r.score) return ready = old;
  store([...all.filter(k => k !== old), r]); return ready = r;
}
/** It's on Solana, and so nothing lower from that day is needed any more. */
const sent = r => store(unsent().filter(k => !(k.player === r.player && k.day === r.day && k.score <= r.score)));
function offer(score) { tell(""); $("fill").hidden = true; $("put").hidden = !me || !score; $("put").disabled = false; $("put").textContent = ready && ready.score > score ? `Put your ${many(ready.score)} on Solana` : "Put it on Solana" }
const OUR = { 12: "That run is too old. Solana takes today’s and yesterday’s.", 13: "Run a bit first.", 20: "Solana couldn’t read that run.", 21: "Solana says that you hit a crate.", 22: "Solana says that you hit a trap." };
function wrong(e, to = say) {
  if (typeof e === "string") return to(e, true);
  const code = e.data?.err?.InstructionError?.[1]?.Custom;
  if (OUR[code]) return to(OUR[code], true);
  if (/blockhash not found/i.test(e.message)) return to("That took too long. Try again.", true);
  if (/rent|debit|insufficient/i.test(e.message)) return to("There isn’t enough SOL in it.", true);
  console.error(e); to(`It didn’t work: ${e.message}`, true);
}
/** What this score will cost, and what has to stay behind: Solana wants an address to be empty or to hold a little. */
async function price(on) {
  const need = size => rpc(on, "getMinimumBalanceForRentExemption", size), [least, rec, all] = await Promise.all([need(0), board.mine ? 0 : need(73), board.there ? 0 : need(809)]);
  return { cost: FEE + rec + all, least };
}
function message(hash, run) {
  const tape = from64(run.tape), data = [0, run.day & 255, run.day >> 8, ...tape], size = data.length < 128 ? [data.length] : [data.length & 127 | 128, data.length >> 7];
  return Uint8Array.from([1, 0, 3, 6, ...me, ...mine, ...table, ...new Uint8Array(32), ...BUDGET, ...program(net), ...hash, 2, 4, 0, 5, 2, 0xc0, 0x5c, 0x15, 0, 5, 4, 0, 1, 2, 3, ...size, ...data]);
}
$("put").onclick = async () => {
  if (busy || !ready || !me) return;
  if (moved || ready.player !== to58(me)) return tell("Your wallet changed, and that run was for the other one. Switch back to send it.", true);
  const on = net, run = ready; busy = true; $("put").disabled = $("again").disabled = true; tell("Asking Solana…"); $("fill").hidden = true;
  try {
    if (replay(seedOf(me, run.day), from64(run.tape)) !== run.score) throw "That run doesn’t add up, so I didn’t send it.";
    await look();
    const { cost, least } = await price(on), short = () => lamports < cost || (lamports > cost && lamports - cost < least), need = inSol(Math.ceil((cost + least) / 1e5) * 1e5);
    if (on === "devnet" && short()) { tell("Getting you free test SOL…"); if (gift) await gift; if (short()) await (gift = drip()); await look() }
    if (short()) {
      $("fill").hidden = on === "devnet" ? false : way !== "browser";
      throw on === "devnet" ? "The faucet has no test SOL for you right now. Your run is kept, so try again later." : way === "wallet" ? `Your wallet needs ${need} SOL to send this one. Your run is kept.` : `This one costs ${inSol(cost)} SOL. Add ${need} SOL to your browser wallet. Your run is kept.`;
    }
    let { value } = await rpc(on, "getLatestBlockhash", { commitment: "confirmed" }); const m = message(from58(value.blockhash), run);
    let bytes, name = null;
    if (way === "wallet") {
      tell("Say yes in your wallet…");
      ({ bytes, signature: name } = await sign(theirs, Uint8Array.from([1, ...new Uint8Array(64), ...m])));
      // A wallet may set a fee or add its own check, and nothing else.
      if (bytes && !only(bytes, program(on), me, Uint8Array.from([0, run.day & 255, run.day >> 8, ...from64(run.tape)]))) throw "Your wallet gave back something else, so I didn’t send it.";
      ({ value } = await rpc(on, "getLatestBlockhash", { commitment: "confirmed" }));   // so that it waits long enough, whichever blockhash is in there
    } else {
      const secret = await crypto.subtle.importKey("pkcs8", Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32, ...seed]), "Ed25519", false, ["sign"]);
      bytes = Uint8Array.from([1, ...new Uint8Array(await crypto.subtle.sign("Ed25519", secret, m)), ...m]);
    }
    const whole = bytes && to64(bytes), id = to58(name ?? bytes.slice(1, 65)), see = ["See it on chain", `https://explorer.solana.com/tx/${id}${NETS[on].link}`], was = board.mine?.best ?? 0;
    tell("Solana is replaying your run…");
    // Only -32002 says for sure that it went nowhere. After anything else, like a lost connection, it may be on its way.
    if (whole) try { await rpc(on, "sendTransaction", whole, { encoding: "base64", preflightCommitment: "confirmed" }) } catch (e) { if (e.code === -32002) throw e }
    const end = await landed(on, id, whole, value.lastValidBlockHeight);
    if (end === "refused") tell("Solana refused it.", true, see);
    else if (end === "late") tell("It didn’t get in on time. Try again.", true);
    else if (end === "unknown") tell("I lost the connection. It may still have counted:", true, see);
    else {
      sent(run); ready = null; quietly(() => archive(on, whole, id)); await pause(400); await quietly(look);
      await quietly(everyone);
      const place = run.day === today() ? ranked("today").findIndex(p => p.on === on && same(p.who, me)) : -1;
      tell(`Solana counted ${many(run.score)}${run.score > was ? ", your best yet!" : "."}${place >= 0 ? ` You’re number ${place + 1} today.` : ""}`, false, see, ["Post it", `https://x.com/intent/post?${new URLSearchParams({ text: `${many(run.score)} on rat run. solana replayed every move, so it’s real`, url: "https://ratsdk.fun/run/" + (on === "mainnet" ? "#" + to58(me) : "") })}`]);
      note([[523, 0], [659, .09], [784, .18], [1046, .27], [1318, .36]], "square", .05, .35); $("put").hidden = true;
    }
  } catch (e) { wrong(e, tell) } finally { busy = false; $("put").disabled = $("again").disabled = false }
};
/** Waits until it is in, or can never be, and sends the same bytes again meanwhile. */
async function landed(on, id, whole, last) {
  for (const from = Date.now(); Date.now() < from + 180000; await pause(1500)) {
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

// ---- watching a run from the chain ----
const found = new Map(); let search = 0;
/** The tape of a run with this score. It looks through the player's transactions, since the board only has the score. */
async function past(on, address) {
  const all = [];
  for (let page = 0, before; page < 10; page++) {
    const some = await stubborn(() => rpc(on, "getSignaturesForAddress", address, { limit: 1000, commitment: "confirmed", ...before && { before } }));
    all.push(...some); if (some.length < 1000) break; before = some.at(-1).signature;
  }
  return all;
}
/** Our own store of runs that were sent. Public servers forget old transactions, and it doesn't. */
const ARCHIVE = "/run/tapes", stubborn = async (f, tries = 4) => { for (let i = 0; ; i++) try { return await f() } catch (e) { if (i + 1 >= tries) throw e; await pause(700 * 2 ** i) } };
async function archive(on, whole, signature) {
  whole ??= (await stubborn(async () => await rpc(on, "getTransaction", signature, { encoding: "base64", maxSupportedTransactionVersion: 1, commitment: "confirmed" }) ?? Promise.reject())).transaction[0];
  await stubborn(async () => { const r = await fetch(ARCHIVE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ on, transaction: whole }) }); if (r.status >= 500) throw 0 });
}
async function find(on, player, score, when) {
  const name = [on, to58(player), score, when].join(), fits = g => (when === null || g.day === when) && replay(seedOf(player, g.day), g.tape) === score;
  if (found.has(name)) return found.get(name);
  try {
    const r = await fetch(`${ARCHIVE}?${new URLSearchParams({ on, player: to58(player), score, ...when !== null && { day: when } })}`);
    if (r.ok) { const { day, tape } = await r.json(), g = { player, day, tape: from64(tape) }; if (fits(g)) { found.set(name, g); return g } }
  } catch {}
  // Anyone can send SOL to a player's record, but only a run is in the program's own history too.
  const [theirs, all] = await Promise.all([past(on, to58(await own(program(on), text("run"), player))), past(on, to58(program(on)))]), runs = new Set(all.map(s => s.signature));
  let missed = false;
  for (const { signature } of theirs.filter(s => !s.err && runs.has(s.signature))) {
    let t; try { t = await stubborn(() => rpc(on, "getTransaction", signature, { encoding: "base64", maxSupportedTransactionVersion: 1, commitment: "confirmed" })) } catch { missed = true; continue }
    if (!t || t.meta?.err) continue;
    for (const g of games(from64(t.transaction[0]), program(on))) if (same(g.player, player) && fits(g)) { found.set(name, g); quietly(() => archive(on, t.transaction[0])); return g }
  }
  throw missed ? "Solana is busy. Try again in a moment." : "The score is on Solana, but this server doesn’t have the run any more.";
}
async function watch(player, score, when, on = net) {
  if (busy) return;
  const mine = ++search; for (const b of $("list").querySelectorAll("button")) b.disabled = true;
  try {
    remark("Getting the run…");
    const t = await find(on, player, score, when);
    if (mine !== search) return;
    remark(""); mode = "film"; fresh(player, t.day, movesOf(t.tape)); $("whose").textContent = `${me && same(player, me) ? "Your" : brief(to58(player))} run for ${many(score)}. Solana counted every move.`; panes("film"); music(true); $("mark").textContent = "";
  } catch (e) { if (mine === search) { sheet("best"); wrong(e, remark) } } finally { for (const b of $("list").querySelectorAll("button")) b.disabled = false }
}
$("stop").onclick = () => { search++; music(false); menu(); marks() };

// ---- the panel ----
$("save").onclick = () => {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify([...seed, ...me])], { type: "application/json" }));
  a.download = `pocket-signer-${to58(me).slice(0, 6)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  localStorage.setItem(NETS[net].store + "-saved", to58(me)); navigator.storage?.persist?.(); wallet();
  say("Saved. Whoever has that file has the SOL, so keep it to yourself.");
};
/** On mainnet a browser wallet's address only shows once the key is saved: what comes in must be able to go out. */
function wallet() {
  const own = way !== "wallet", test = way === "free", ok = !own || test || localStorage.getItem(NETS[net].store + "-saved") === to58(me);
  $("kind").textContent = test ? "Free play" : own ? "Browser wallet" : theirs.wallet.name;
  $("mine").textContent = ok ? to58(me) : ""; $("mine").hidden = !ok; $("copy").hidden = !ok || !own; $("drop").hidden = !test; $("save").hidden = test || !own; $("out").hidden = !own;
  $("why").textContent = test ? "This is test SOL. It’s free and worth nothing." : !own ? "The first score costs about 0.0005 SOL. After that you only pay the network fee." : ok ? "Send a little SOL here to put your scores on Solana. 0.004 is plenty to start." : "First save your key. If this browser forgets it, that file is the only way to your SOL.";
  $("save").classList.toggle("red", !ok); $("copy").classList.toggle("red", ok && !test); $("save").textContent = ok ? "Save key again" : "Save my key"; named();
}
/** Who is playing, under the Play button. */
function named() { $("as").textContent = me ? `${way === "free" ? "Free play" : brief(to58(me))} · ${lamports === null ? "…" : inSol(lamports) + (way === "free" ? " test" : "")} SOL` : "Play another way" }
$("as").onclick = $("fill").onclick = $("pocket").onclick = () => me ? sheet("purse") : leave();
$("cup").onclick = () => sheet("best"); for (const b of document.querySelectorAll("[data-shut]")) b.onclick = shut;
$("switch").onclick = () => leave();
function leave() { if (busy || mode === "run") return; way = null; theirs = null; localStorage.removeItem("run-way"); net = "mainnet"; $("found").hidden = true; picked(""); open() }

for (const b of document.querySelectorAll("[data-close]")) b.onclick = () => { above = null; arrange() };

// ---- how they want to play ----
let gift = null, moved = false, picking = false;
async function pick(which, go) {
  if (busy) return;
  way = which; net = WAYS[way]; localStorage.setItem("run-way", way); moved = false; await open(go);
}
$("way-free").onclick = () => { sound(); pick("free", () => { play(); gift = look().then(() => lamports < 1e6 ? drip() : null).catch(() => {}) }) };
$("way-browser").onclick = () => pick("browser", () => sheet("purse"));
$("way-wallet").onclick = () => {
  picked(""); const all = wallets();
  if (all.length === 1 && !all[0].app) return use(all[0]);
  const here = encodeURIComponent("https://ratsdk.fun/run/"), site = encodeURIComponent("https://ratsdk.fun"), get = all.some(w => !w.app) ? [] : touch ? [["Open in Phantom", `https://phantom.app/ul/browse/${here}?ref=${site}`], ["Open in Solflare", `https://solflare.com/ul/v1/browse/${here}?ref=${site}`]] : [["Get Phantom", "https://phantom.com/download"], ["Get Solflare", "https://solflare.com/download"]];
  $("found").hidden = false; $("found").replaceChildren(...all.map(w => {
    const b = document.createElement("button"); b.type = "button";
    if (/^data:image\//.test(w.icon)) { const i = document.createElement("img"); i.src = w.icon; i.alt = ""; b.append(i) }
    b.append(w.app ? "Use my wallet app" : w.name); b.onclick = () => use(w); return b;
  }), ...get.map(([label, href]) => { const a = document.createElement("a"); a.href = href; a.textContent = label; if (!touch) { a.target = "_blank"; a.rel = "noopener" } return a }));
  if (get.length && !all.length) picked(touch ? "Open the game inside your wallet’s app." : "I can’t find a wallet in this browser. Install one and reload, or play another way.");
};
async function use(w) {
  if (picking) return; picking = true; picked(`Say yes in ${w.name}…`);
  try { theirs = await connect(w, false, change); localStorage.setItem("run-wallet", w.name); picked(""); await pick("wallet") }
  catch (e) { console.error(e); theirs = null; picked("It didn’t connect. Try again, or play another way.", true) } finally { picking = false }
}
/** They picked another account in their wallet, or left. A run that's going on stays with the account it started with. */
function change(now) { if (way !== "wallet") return; theirs = now; if (mode === "run" || mode === "paused" || busy) moved = true; else if (now) open(); else leave() }
$("copy").onclick = async () => { try { await navigator.clipboard.writeText(to58(me)); say("Copied.") } catch { getSelection().selectAllChildren($("mine")); say("Press Ctrl+C or Command+C to copy it.") } };
async function drip() {
  const who = me; $("drop").disabled = true; say("Getting you free test SOL…");
  try {
    const { value } = await rpc("devnet", "getLatestBlockhash", { commitment: "confirmed" });
    const r = await fetch("/gameboy/drip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: to58(who), blockhash: value.blockhash }) });
    const id = r.ok ? await rpc("devnet", "sendTransaction", (await r.json()).transaction, { encoding: "base64", preflightCommitment: "confirmed" }) : await rpc("devnet", "requestAirdrop", to58(who), 1e9);
    const end = await landed("devnet", id);
    if (who === me) { await quietly(look); say(end === "in" ? "You have free test SOL." : "The faucet is slow. It may still come.") }
  } catch { if (who === me) say("No free test SOL right now. Copy your address, and ask at", true, ["faucet.solana.com", "https://faucet.solana.com"]) }
  finally { $("drop").disabled = false }
}
$("drop").onclick = () => { gift = drip() };
const tabs = [$("tab-today"), $("tab-ever")];
function choose(tab) { list = tab.id.slice(4); for (const t of tabs) { t.setAttribute("aria-selected", t === tab); t.tabIndex = t === tab ? 0 : -1 } $("scores").setAttribute("aria-labelledby", tab.id); showlist() }
for (const t of tabs) { t.onclick = () => choose(t); t.onkeydown = e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); const o = tabs[1 - tabs.indexOf(t)]; choose(o); o.focus() } } }


// ---- sound ----
let loud = localStorage.getItem("run-sound") !== "off", audio = null, out = null, beat = null;
$("mute").setAttribute("aria-pressed", loud);
$("mute").onclick = () => { loud = !loud; localStorage.setItem("run-sound", loud ? "on" : "off"); $("mute").setAttribute("aria-pressed", loud); if (loud) sound(); if (out) out.gain.value = loud ? .8 : 0; $("mute").blur() };
function sound() { if (!loud && !audio) return; if (!audio) { audio = new AudioContext(); out = audio.createGain(); out.gain.value = .8; const c = audio.createDynamicsCompressor(); out.connect(c).connect(audio.destination) } if (audio.state === "suspended") audio.resume(); out.gain.value = loud ? .8 : 0 }
function note(notes, type, volume, long, when = 0) { if (!audio || !loud) return; for (const [hz, after] of notes) { const o = audio.createOscillator(), v = audio.createGain(), t = (when || audio.currentTime) + after; o.type = type; o.frequency.value = hz; v.gain.setValueAtTime(volume, t); v.gain.exponentialRampToValueAtTime(.0004, t + long); o.connect(v).connect(out); o.start(t); o.stop(t + long + .02) } }
let white = null;
function hiss(volume, long, when = 0) { if (!audio || !loud) return; if (!white) { white = audio.createBuffer(1, 24000, 48000); const d = white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 } const s = audio.createBufferSource(), v = audio.createGain(), t = when || audio.currentTime; s.buffer = white; v.gain.setValueAtTime(volume, t); v.gain.exponentialRampToValueAtTime(.0004, t + long); s.connect(v).connect(out); s.start(t); s.stop(t + long) }
const music = on => { beat = on && audio ? { next: audio.currentTime + .05, i: 0 } : null };
/** A bass, a drum and a hat, which get faster with the rat. */
function tune() {
  if (!beat || !audio) return;
  if (beat.next < audio.currentTime - .5) beat.next = audio.currentTime + .03;
  while (beat.next < audio.currentTime + .12) {
    const i = beat.i++, t = beat.next, hz = n => 440 * 2 ** ((n - 69) / 12), root = [45, 41, 43, 40][Math.floor(i / 16) % 4], n = root + [0, 0, 12, 0, 3, 0, 12, 7][i % 8];
    note([[hz(n), 0]], "square", .055, .13, t); if (i % 2) note([[hz(n + 24), 0]], "sine", .035, .12, t);
    if (i % 4 === 0) { const o = audio.createOscillator(), v = audio.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + .1); v.gain.setValueAtTime(loud ? .3 : 0, t); v.gain.exponentialRampToValueAtTime(.0005, t + .2); o.connect(v).connect(out); o.start(t); o.stop(t + .22) }
    if (i % 4 === 2) hiss(.09, .09, t); hiss(.028, .03, t);
    beat.next += 60 / (138 + 5 * (pace(g.p) - 7.5)) / 2;
  }
}

// ---- the buttons ----
const KEYS = { ArrowLeft: 1, a: 1, ArrowRight: 2, d: 2, ArrowUp: 3, w: 3, " ": 3 };
addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea")) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (mode === "run") { if (k === "Escape" || k === "p") { e.preventDefault(); return hold() } if (KEYS[k]) { e.preventDefault(); if (!e.repeat) act(KEYS[k]) } else if (k === "ArrowDown") e.preventDefault(); return }
  if (above) { if (k === "Escape") { above = null; arrange() } return }
  if (e.repeat || e.target.closest?.("a, button") && e.target.id !== "again" && e.target.id !== "play") return;
  if (k === " " || k === "Enter") { e.preventDefault(); if (mode === "paused") resume(); else if ((mode === "menu" || mode === "over") && under !== "pick") play() }
});
let finger = null;
$("game").addEventListener("pointerdown", e => { if (e.target.closest("button, a")) return; finger = { id: e.pointerId, x: e.clientX, y: e.clientY, done: false }; if (mode === "run") e.preventDefault() });
addEventListener("pointermove", e => {
  if (!finger || e.pointerId !== finger.id || mode !== "run") return;
  const x = e.clientX - finger.x, y = e.clientY - finger.y;
  if (Math.max(Math.abs(x), Math.abs(y)) < 24) return;
  const m = Math.abs(x) > Math.abs(y) ? x > 0 ? 2 : 1 : y < 0 ? 3 : 0;
  if (m && m !== finger.last) act(m);
  finger = { id: finger.id, x: e.clientX, y: e.clientY, done: true, last: m };
});
addEventListener("pointerup", e => { if (finger && e.pointerId === finger.id) { if (!finger.done && mode === "run") act(3); finger = null } }); addEventListener("pointercancel", () => { finger = null });
$("game").oncontextmenu = e => e.preventDefault();
const touch = matchMedia("(pointer: coarse)").matches;
if (draw) $("how").textContent = touch ? "Swipe to change lanes. Tap to jump." : "";
if (draw && !touch) $("how").innerHTML = "<kbd>←</kbd> <kbd>→</kbd> change lanes, <kbd>space</kbd> jumps";
$("play").onclick = $("again").onclick = play; $("resume").onclick = () => resume();
function hold() { if (mode !== "run" || g.dead) return; mode = "paused"; music(false); panes("paused"); $("resume").focus({ preventScroll: true }) }
function resume() { mode = "run"; panes(); music(true); document.activeElement?.blur() }
addEventListener("blur", hold); document.addEventListener("visibilitychange", () => { if (document.hidden) { hold(); if (mode === "film") music(false) } });

// ---- it runs ----
let before = performance.now(), time = 0;
function tick(now) {
  const d = Math.min((now - before) / 1000, .05); before = now;
  if (mode !== "paused") move(d);
  tune(); requestAnimationFrame(tick);
}
function move(d) {
  time += d;
  const v = pace(Math.max(0, g.p)), was = g.dead;
  if (!g.dead) { if (!g.over) g.p += v * d; aim(); while (!g.dead && !g.over && g.run.at <= g.p + lookahead) row() }
  else { g.dead += d; if (was < DOWN && g.dead >= DOWN) thud(); if (g.dead > DOWN + .55) finish() }
  const want = (g.lane - 1) * LANE, x = g.x; g.x += (want - g.x) * (1 - Math.exp(-d * 19)); const dx = d ? (g.x - x) / d / 60 : 0;
  g.lean += (clamp(dx * 2.5, -1, 1) - g.lean) * (1 - Math.exp(-d * 12)); g.shake *= Math.exp(-d * 6);
  let y = 0, q = 0; if (g.jump !== null) { q = (g.p - g.jump) / 2.2; if (q >= 1) { g.jump = null; g.squash = 1; q = 0 } else y = 1.75 * 4 * q * (1 - q) } g.squash *= Math.exp(-d * 11);
  for (const c of g.crumbs) { c.age += d; c.vy -= 17 * d; c.x += c.vx * d; c.y = Math.max(.05, c.y + c.vy * d); c.z += (c.vz + (g.dead || g.over ? 0 : v * .9)) * d } g.crumbs = g.crumbs.filter(c => c.age < .6 + (g.dead ? .6 : 0));
  const rat = { x: g.x, y, air: y, pace: g.over ? 0 : v * 1.55, roll: -clamp(dx * .9, -.3, .3), turn: -clamp(dx * 1.3, -.42, .42), pitch: q ? (.5 - q) * .5 : 0, wide: 1 + g.squash * .14, tall: 1 - g.squash * .2 };
  const fall = g.dead ? clamp((g.dead - HIT) / (DOWN - HIT)) : 0, sat = g.dead - DOWN;
  if (g.dead) {
    rat.pace = 0; rat.roll = rat.turn = rat.pitch = 0; rat.wide = rat.tall = 1;
    if (g.dead < HIT) { rat.hurt = true; rat.air = 0; rat.y = y; rat.tall = 1.12; rat.wide = .9; g.from = y }
    else if (sat < 0) { rat.hurt = g.dead < HIT + .06; rat.air = 1; rat.y = mix((g.from ?? 0), 0, fall) + 4 * 1.55 * fall * (1 - fall); rat.flip = fall * 2 * Math.PI; rat.turn = Math.PI * fall * fall }
    else { const q = Math.min(sat / .22, 1), dent = Math.exp(-sat * 9) * Math.cos(sat * 26); rat.dizzy = sat; rat.y = sat < .22 ? 4 * .16 * q * (1 - q) : 0; rat.wide = 1 + dent * .22; rat.tall = 1 - dent * .3 }
  }
  $("score").textContent = mode === "menu" || mode === "over" || g.dead ? "" : many(g.run.score);
  // The world moves on instead of the rat, so the crash happens where the camera is.
  lift += ((mode === "menu" ? 1 : 0) - lift) * (1 - Math.exp(-d * 7));
  const back = 1.45 * fall * (2 - fall), knock = g.dead && g.why === "crate" ? [g.at, g.run.lane, Math.exp(-g.dead * 7) * Math.sin(g.dead * 24)] : undefined;
  draw?.({ high: lift, clear: g.dead ? g.at : undefined, fell: g.dead, down: g.dead ? clamp(fall) ** 2 * (3 - 2 * fall) : 0, knock,  at: g.p - back, track: g.run.track, time, rat, crumbs: g.crumbs.map(c => ({ at: [c.x, c.y, c.z], size: c.size * clamp((.6 - c.age) * 4 + (g.dead ? 2 : 0)), colour: c.colour, star: c.star })), eaten: (i, lane) => g.eaten.has(i * 3 + lane), snapped: g.snapped, shake: g.shake, speed: clamp((v - 7.5) / 8), lean: still ? 0 : g.lean });
}
async function open(go) {
  const at = ++search; lamports = null; board = null; me = null; best = 0; gift = null; $("balance").textContent = "…"; $("list").replaceChildren(); $("none").hidden = false; $("none").textContent = "Loading…"; say("");
  table = await own(program(net), text("board"));
  if (way) try { if (way === "wallet") { me = Uint8Array.from(theirs.account.publicKey); seed = null } else await key(); mine = await own(program(net), text("run"), me); wallet() } catch {
    me = null; say("This browser can’t make a Solana key. You can still play and watch.", true); $("balance").textContent = "No key";
  }
  if (at !== search) return;
  music(false); menu(); ready = null; named(); if (go) go();
  try { await look() } catch { if (at === search || !board) $("none").textContent = "I can’t reach Solana right now." }
  // A run from before that never got sent
  if (at !== search || mode !== "menu" || !me) return;
  const who = to58(me), had = board?.mine, worth = k => k.score > (had?.best ?? 0) || k.day === today() && k.score > (had?.day === k.day ? had.today : 0);
  const k = unsent().filter(k => k.player === who && worth(k) && replay(seedOf(me, k.day), from64(k.tape)) === k.score).sort((a, b) => b.score - a.score)[0];
  if (k) { ready = k; mode = "over"; best = Math.max(best, k.score); $("got").textContent = many(k.score); $("gap").textContent = "Your last run isn’t on Solana yet."; $("gap").classList.remove("new"); offer(k.score); panes("over") }
}
/** ratsdk.fun/run/#ADDRESS plays that player's best run. */
async function shared() {
  const who = from58(location.hash.slice(1));
  if (!who || who.length !== 32) return;
  try {
    const { value } = await rpc(net, "getAccountInfo", to58(await own(program(net), text("run"), who)), { encoding: "base64", commitment: "confirmed" });
    if (!value) { sheet("best"); return remark("That player has no scores yet.") }
    const r = record(from64(value.data[0])); await watch(who, r.best, r.bestDay);
  } catch (e) { sheet("best"); wrong(e, remark) }
}
/** The wallet from last time, if it still says yes without asking. It may take a moment to show up. */
async function again() {
  const name = localStorage.getItem("run-wallet");
  for (let i = 0; i < 10; i++) { const w = wallets().find(w => w.name === name); if (w) return connect(w, true, change).catch(() => null); await pause(100) }
  return null;
}
window.Game = { get g() { return g }, get mode() { return mode }, get busy() { return busy }, get me() { return me && to58(me) }, get board() { return board }, act, robot, move, draw };
fresh(nobody, today(), []); mode = "menu"; $("score").textContent = "";
if (way === "wallet") { theirs = await again(); if (!theirs) { way = null; localStorage.removeItem("run-way") } }
menu(); requestAnimationFrame(tick); await open(); shared(); addEventListener("hashchange", shared);
setInterval(() => { if (!document.hidden && !busy && mode !== "run") quietly(look) }, 20000);
setInterval(() => { if (!document.hidden && !busy && above === "purse") quietly(look) }, 4000);   // while they wait for SOL to come in
