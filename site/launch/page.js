import { from58, from64, own, same, to58 } from "../run/chain.js";
import { R, SYSTEM, W, account, brief, code, key, mainnet, mine, net, number, poor, rpc, see, seen, send, sol, text } from "../play/pocket.js";
import { need, purse, refill } from "../play/purse.js";
import { confetti } from "./confetti.js";
import { candleChart } from "./candles.js";
import { BRIEF, END, MINUTES, RAISE, START_SOL, START_TOKENS, board as boardOf, cap, cost, pays, place, read, sold, tokensFor } from "./curve.js";
import { hueOf, rat } from "./rat.js";
import * as picture from "./picture.js";
import { quote, ratsOf, swap } from "./rat-pay.js";
import { trades } from "./trades.js";

if (top !== self) { document.body.textContent = "Open this page by itself."; throw new Error("framed") }
const $ = id => document.getElementById(id), CONFIG = await (await fetch("config.json")).json(), MAIN = CONFIG.network === "mainnet", ID = MAIN ? CONFIG.mainnet : CONFIG.devnet, PROGRAM = from58(ID), hidden = new Set(CONFIG.hidden), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TOKEN = from58("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"), ASSOCIATED = from58("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"), RENT = 780_000, MAKING = 13_400_000, PLATFORM = from58(CONFIG.platform), BOARD = await boardOf(PROGRAM);
/** Gives the launchpad its fees. It goes along with each trade. */
const collect = at => ({ program: PROGRAM, accounts: [W(PLATFORM), W(from58(at))], data: [4] });
const el = (tag, more = {}, ...inside) => { const { style, ...rest } = more, e = Object.assign(document.createElement(tag), rest); if (style) e.style.cssText = style; e.append(...inside.filter(x => x != null)); return e }, html = t => { const d = document.createElement("template"); d.innerHTML = t; return d.content.firstElementChild };
const say = (e, words, bad, ...links) => { e.textContent = words; e.classList.toggle("bad", !!bad); for (const [label, href] of links) e.append(" ", el("a", { href, target: "_blank", rel: "noopener", textContent: label })) };
const MARK = `<svg viewBox="0 -30 398 372" aria-hidden="true"><defs><linearGradient id="solana" x1=".9" y1="0" x2=".2" y2="1"><stop stop-color="#00ffa3"/><stop offset="1" stop-color="#dc1fff"/></linearGradient></defs><g fill="url(#solana)"><path d="M64.6 237.900c2.400-2.400 5.700-3.800 9.200-3.800h317.400c5.800 0 8.700 7 4.600 11.100l-62.700 62.700c-2.400 2.400-5.700 3.800-9.200 3.800H6.500c-5.800 0-8.700-7-4.600-11.100z"/><path d="M64.600 3.800C67.100 1.400 70.400 0 73.800 0h317.400c5.800 0 8.700 7 4.600 11.100l-62.700 62.700c-2.400 2.400-5.700 3.800-9.200 3.800H6.500c-5.800 0-8.700-7-4.600-11.100z"/><path d="M333.100 120.100c-2.400-2.400-5.700-3.800-9.200-3.800H6.500c-5.800 0-8.700 7-4.600 11.100l62.700 62.700c2.400 2.400 5.700 3.800 9.200 3.800h317.400c5.800 0 8.700-7 4.600-11.100z"/></g></svg>`;
const plate = (bytes, more = "") => { const d = el("div", { className: `plate ${more}`.trim() }, html(rat(bytes, 100, true))); d.style.setProperty("--h", hueOf(bytes)); return MAIN ? picture.over(d, bytes) : d };
const small = (bytes, size) => { const s = el("span", { className: "small" }, html(rat(bytes, size))); s.style.cssText = `width:${size}px;height:${size}px`; return MAIN ? picture.over(s, bytes) : s };
const many = tokens => { const n = Number(tokens) / 1e6; return n >= 1e6 ? `${(n / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })}M` : n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 3 : 0 }) };
const words = (s, size) => [...text(s), ...new Array(size).fill(0)].slice(0, size), pad = n => number(n, 8), sign = n => `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(1)}%`;
const ago = t => { const s = Math.max(0, Date.now() / 1000 - t); return s < 60 ? `${Math.max(1, Math.round(s))}s` : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d` };
const copies = (b, what, done) => { const was = [...b.childNodes]; navigator.clipboard.writeText(what).then(() => { b.textContent = done; setTimeout(() => b.replaceChildren(...was), 1400) }, () => {}) };

// Names that hurt people don't belong on this page. Digits that stand for letters count as those letters.
const BAD = /nigg|nigr|fag|kike|spic(?!e|y)|chink|gook|tranny|retard|rape|hitler|nazi|holocaust|kkk|cunt|pedo|porn|isis/;
const decent = (...names) => !names.some(n => { const s = n.toLowerCase().replaceAll(" ", ""); return BAD.test(s) || BAD.test(s.replace(/[013457]/g, d => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t" })[d])) });
const WHY = { 13: "Type an amount first.", 14: "That’s more than there is.", 15: "The price just moved. Try again.", 16: "Use letters, digits and single spaces." };
const why = e => WHY[code(e)] ?? (poor(e) ? "Not enough SOL in your wallet for that." : e.message === "refused" ? "Solana refused that. Try again." : e.message);

// ---- the board ----
let coins = [], loaded = false, soon = false, by = "trades", open = null, bag = 0n;
const order = { trades: (a, b) => b.trades - a.trades || b.made - a.made, made: (a, b) => b.made - a.made, cap: (a, b) => cap(b) - cap(a), mine: (a, b) => b.made - a.made }, moves = c => (c.prices.at(-1) / c.prices[0] - 1) * 100, where = c => `#coin=${to58(c.mint)}`;
function meter(c) { const d = el("div", { className: `meter${c.pool ? " pool" : ""}` }), i = el("i"); i.style.width = `${sold(c) * 100}%`; d.append(i); return d }
const raised = c => c.pool ? "In its pool" : sold(c) < .0005 ? "Just started" : `${(sold(c) * 100).toFixed(sold(c) < .1 ? 1 : 0)}% sold`;
/** The latest minutes of a coin as small candles, with a dotted line at the price now. Empty until its candles are here. */
const shapes = new Map(), SHOWN = 32;
function spark(c) {
  const all = (shapes.get(c.at)?.candles ?? []).slice(-SHOWN), low = Math.min(...all.map(b => b.low)), high = Math.max(...all.map(b => b.high)), y = v => high === low ? 28 : 53 - (v - low) / (high - low) * 50, wide = 230 / Math.max(all.length, 20);
  const bars = all.map((b, i) => { const x = (i + .5) * wide, top = y(Math.max(b.open, b.close)), tall = Math.max(1.5, y(Math.min(b.open, b.close)) - top), hue = b.close < b.open ? "var(--down)" : "var(--up)"; return `<path d="M${x.toFixed(1)} ${y(b.high).toFixed(1)}V${y(b.low).toFixed(1)}" stroke="${hue}" vector-effect="non-scaling-stroke"/><rect x="${(x - wide * .34).toFixed(1)}" y="${top.toFixed(1)}" width="${(wide * .68).toFixed(1)}" height="${tall.toFixed(1)}" fill="${hue}"/>` }).join("");
  const now = all.at(-1), line = now ? `<path d="M0 ${y(now.close).toFixed(1)}H230" stroke="${now.close < now.open ? "var(--down)" : "var(--up)"}" stroke-dasharray="1.5 3" opacity=".6" vector-effect="non-scaling-stroke"/>` : "";
  const s = html(`<svg class="spark" viewBox="0 0 230 56" preserveAspectRatio="none" aria-hidden="true">${line}${bars}</svg>`); s.dataset.at = c.at; return s;
}
/** Gets the candles of the coins on show, and only of those that traded since the last time. */
async function shape(list) {
  const due = list.filter(c => { const s = shapes.get(c.at); return !s || s.trades < c.trades && !s.busy }); for (const c of due) shapes.set(c.at, { trades: -1, ...shapes.get(c.at), busy: true });
  for (let i = 0; i < due.length; i += 20) { const part = due.slice(i, i + 20);
    try { const { value } = await rpc("getMultipleAccounts", part.map(c => c.at), { encoding: "base64", commitment: "confirmed", dataSlice: { offset: 0, length: MINUTES } });
      for (const [j, a] of value.entries()) { const c = a && read({ at: part[j].at, data: from64(a.data[0]) }); if (!c) continue; shapes.set(c.at, { trades: c.trades, candles: c.candles }); document.querySelector(`.spark[data-at="${c.at}"]`)?.replaceWith(spark(c)) }
    } catch { /* The next look tries again. */ } finally { for (const c of part) { const s = shapes.get(c.at); if (s) s.busy = false } }
  }
}
function card(c) {
  const m = moves(c), p = plate(c.mint); p.append(el("span", { className: `tag l${c.pool ? " pool" : ""}`, textContent: c.pool ? "Pool" : ago(c.made) }), el("span", { className: "tag r", textContent: `${sol(cap(c), cap(c) < 1e11 ? 2 : 0)} SOL` }), el("span", { className: "quickbuy", textContent: `Buy ${c.ticker}` }));
  return el("a", { className: "coin", href: where(c) }, p, el("div", { className: "in" }, el("div", { className: "name" }, el("b", { textContent: c.name }), el("small", { textContent: c.ticker }), el("em", { className: m < 0 ? "down" : "up", textContent: Math.abs(m) >= .05 ? sign(m) : "" })), spark(c), meter(c), el("div", { className: "ends" }, el("span", { textContent: raised(c) }), el("span", { textContent: `${c.trades} trade${c.trades === 1 ? "" : "s"}` }))));
}
/** Until the program is on Solana nobody can make a coin. The page looks again every few seconds, and opens by itself. */
function opening(yes) {
  soon = yes; drawn = ""; for (const b of [$("new"), $("new2")]) { b.disabled = yes; b.textContent = yes ? "Opening soon" : "Make a coin" }
  $("where").textContent = yes ? "Opening on Solana mainnet soon" : "Play money on Solana’s test network"; $("where").parentElement.hidden = MAIN && !yes;
}
/** The coins are numbered, so the page works out where they live. It shows the latest `MOST`. */
const MOST = 300, homes = new Map();
async function gather() {
  const b = await account(BOARD), none = !b && !await account(ID); if (none !== soon) opening(none);
  const many = b ? new DataView(b.data.buffer, b.data.byteOffset).getUint32(1, true) : 0, ids = Array.from({ length: Math.min(MOST, many) }, (_, i) => many - 1 - i);
  const at = await Promise.all(ids.map(async n => { if (!homes.has(n)) homes.set(n, to58(await place(PROGRAM, n))); return homes.get(n) })), parts = []; for (let i = 0; i < at.length; i += 100) parts.push(at.slice(i, i + 100));
  return (await Promise.all(parts.map(async part => (await rpc("getMultipleAccounts", part, { encoding: "base64", commitment: "confirmed", dataSlice: { offset: 0, length: BRIEF } })).value.map((a, i) => a && { at: part[i], data: from64(a.data[0]) })))).flat().filter(Boolean);
}
let drawn = "";
function board() {
  if (!loaded) return; const me = mine(), want = $("find").value.trim().toLowerCase(), list = coins.filter(c => (by !== "mine" || to58(c.maker) === me) && (!want || c.name.toLowerCase().includes(want) || c.ticker.toLowerCase().includes(want) || to58(c.mint).toLowerCase() === want)).sort(order[by]).slice(0, 80);
  const now = by + want + list.map(c => `${c.at}${c.trades}`); shape(list); if (now === drawn) return; drawn = now;
  $("coins").replaceChildren(...list.length ? list.map(card) : [el("p", { className: "empty", textContent: want ? "No coin like that." : by === "mine" ? "You haven’t made one yet." : soon ? "The first coins show up here when it opens." : "No coins yet. Yours is the first." })]);
}
async function look() {
  const next = (await gather()).map(read).filter(c => c && !hidden.has(to58(c.mint)) && decent(c.name, c.ticker));
  if (loaded) for (const c of next) { const was = coins.find(o => o.at === c.at); if (!was) toast(c, `${c.name} just launched`); else if (c.trades > was.trades) { const up = c.sol - was.sol, n = up < 0n ? -up : up; if (c.pool === was.pool) toast(c, `Someone ${up > 0n ? "bought" : "sold"} ${sol(n)} SOL of ${c.ticker}`); else toast(c, `${c.name} sold out. It’s a pool now`) } }
  coins = next; loaded = true; board();
}
function toast(c, words) { if (open?.at === c.at) return; const t = el("div", { className: "toast" }, small(c.mint, 32), words); $("toasts").append(t); while ($("toasts").children.length > 3) $("toasts").firstChild.remove(); setTimeout(() => { t.classList.add("bye"); setTimeout(() => t.remove(), 450) }, 4500) }
const picks = (box, then) => { for (const b of box.children) b.onclick = () => { for (const o of box.children) o.setAttribute("aria-pressed", o === b); then(b) } };
picks($("order"), b => { by = b.dataset.by; board() }); $("find").oninput = board;

// ---- one coin ----
const wallet = (me, mint) => own(ASSOCIATED, me, TOKEN, mint);
async function has(c) { const at = mine(); if (!at) return 0n; const a = await account(to58(await wallet(from58(at), c.mint))); return a ? new DataView(a.data.buffer).getBigUint64(64, true) : 0n }
let side = "buy", view = null, step = +(localStorage.getItem("launch-step") ?? 60), coinPay = "SOL";
const bars = c => (step < 900 ? c.candles : c.long) ?? [];
const price = (n, unit) => { const digits = Math.max(n < 1e12 ? 2 : 0, Math.min(5, Math.ceil(1 - Math.log10(unit / 1e9) - 1e-9))); return (n / 1e9).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) };
/** Builds the page of one coin once. `paint` then only changes what moved. */
function build(c) {
  const mint = to58(c.mint), maker = to58(c.maker), me = mine(), chip = (label, more) => el(more.href ? "a" : "button", { className: "b", textContent: label, ...more.href ? { target: "_blank", rel: "noopener" } : { type: "button" }, ...more });
  const post = `https://x.com/intent/post?text=${encodeURIComponent(`${c.name}, ${MAIN ? "a coin" : "a play coin"} on solana${MAIN ? "" : " devnet"} with its own rat`)}&url=${encodeURIComponent(`https://launch.ratsdk.fun/${where(c)}`)}`;
  const v = { at: c.at, value: el("strong"), kv: el("div", { className: "kv" }), pct: el("div", { className: "pct" }), then: el("p", { style: "margin:2px 0 14px;font-size:14px" }), bar: el("div"), rows: el("tbody"), last: "", form: trader(), fees: el("div", { className: "panel", hidden: true }) };
  const range = el("div", { className: "seg", id: "steps" }, ...[["1m", 60], ["5m", 300], ["15m", 900], ["1h", 3600]].map(([t, n]) => { const b = el("button", { type: "button", textContent: t }); b.dataset.n = n; b.setAttribute("aria-pressed", n === step); return b })); picks(range, b => { step = +b.dataset.n; localStorage.setItem("launch-step", step); view.chart.every(step); view.chart.set(bars(open)) });
  const plot = el("div", { id: "plot" }); v.chart = candleChart(plot, { format: price, volume: n => `${(n / 1e9).toFixed(n < 1e8 ? 4 : 2)} SOL` }); v.chart.every(step);
  const list = el("table", { className: "trades" }, el("thead", {}, el("tr", {}, ...["When", "Who", "", "SOL", c.ticker].map(t => el("th", { textContent: t })))), v.rows);
  $("one").replaceChildren(el("button", { type: "button", className: "crumb", textContent: "← All coins", onclick: () => { location.hash = "" } }),
    el("div", { className: "top" }, plate(c.mint), el("div", { style: "min-width:0" }, el("p", { className: "tick" }, c.ticker, el("i", { className: "dot" })), el("h1", { textContent: c.name }), el("div", { className: "chips" }, chip(brief(mint), { onclick: e => copies(e.currentTarget, mint, "Copied"), title: "Copy the coin’s address" }), chip(maker === me ? "Made by you" : `Made by ${brief(maker)}`, { href: seen(maker) }), chip("Explorer", { href: seen(mint) }), chip("Share on X", { href: post }), MAIN ? chip("Report", { href: `https://github.com/fwmu/rat-sdk/issues/new?title=${encodeURIComponent(`Report a coin: ${mint}`)}&body=${encodeURIComponent("What is wrong with this coin or its picture?")}` }) : null))),
    el("div", { className: "sheet" }, el("div", { className: "col" }, el("div", { className: "panel" }, el("div", { className: "price" }, el("div", {}, el("small", { textContent: "Market cap" }), v.value), range), plot), el("div", { className: "panel last" }, el("h3", { textContent: "Trades" }), list)),
      el("div", { className: "col side" }, v.form, v.fees, el("div", { className: "panel curve" }, v.pct, v.then, v.bar, v.kv))));
  v.rows.append(el("tr", {}, el("td", { colSpan: 5, textContent: c.trades ? "Reading them from Solana…" : "No trades yet. Be the first.", style: "text-align:left" })));
  return v;
}
const kv = (label, value) => el("div", {}, el("small", { textContent: label }), el("b", { textContent: value }));
function paint() {
  const c = open, v = view, m = moves(c); v.value.replaceChildren(`${sol(cap(c), 2)} `, el("span", { textContent: "SOL " }), el("span", { className: m < 0 ? "down" : "up", textContent: Math.abs(m) >= .05 ? sign(m) : "" }));
  const stamp = `${c.trades}`; if (v.last !== stamp) { v.last = stamp; if (c.candles) v.chart.set(bars(c)); else v.last = "" }
  v.pct.textContent = c.pool ? "Sold out" : `${(sold(c) * 100).toFixed(1)}%`; v.then.textContent = c.pool ? "It trades in its own pool now" : `sold. At 100% it moves into its own pool`; v.bar.replaceChildren(meter(c));
  v.kv.replaceChildren(kv("In it", `${sol(c.pool ? c.sol : c.sol - START_SOL, 3)} SOL`), kv(c.pool ? "Trades" : "Still to go", c.pool ? String(c.trades) : `${sol(RAISE - (c.sol - START_SOL), 2)} SOL`), kv("You have", bag ? many(bag) : "none"));
  const earns = to58(c.maker) === mine(); v.fees.hidden = !earns;
  if (earns) {
    if (!v.take) {
      v.take = el("button", { type: "button", className: "b go", textContent: "Claim" }); v.earned = el("strong"); v.earnSay = el("p", { className: "say", role: "status" });
      v.take.onclick = () => act(v.take, v.earnSay, async k => { const got = sol(open.fees, 6); await send(k, [{ program: PROGRAM, accounts: [W(k.me), W(from58(c.at))], data: [3] }]); return [`${got} SOL is in your wallet.`] }).then(() => { v.take.disabled = !open?.fees });
      v.fees.append(el("div", { className: "earn" }, el("div", {}, el("small", { textContent: "Your earnings" }), v.earned), v.take), el("p", { className: "hint", textContent: "You made this coin, so you get 1% of every trade." }), v.earnSay);
    }
    v.earned.replaceChildren(sol(c.fees, c.fees && c.fees < 1e7 ? 5 : 3), el("span", { textContent: " SOL" })); if (!v.take.classList.contains("work")) v.take.disabled = !c.fees;
  }
  v.form.tell();
}
let listing = false, listed = -1;
async function list(c) {
  if (listing || listed === c.trades) return; listing = true; const v = view, before = new Set([...v.rows.children].map(r => r.dataset.id)), first = !before.size || before.has(undefined);
  try {
    await trades(c.at, ID, CONFIG.platform, (l, whole) => {
      if (view !== v) return; if (!l.length) { if (whole) v.rows.replaceChildren(el("tr", {}, el("td", { colSpan: 5, textContent: "No trades yet. Be the first.", style: "text-align:left" }))); return }
      const me = mine(); v.rows.replaceChildren(...l.map(t => { const r = el("tr", { className: !first && !before.has(t.id) ? "fresh" : "" }, el("td", { textContent: ago(t.time) }), el("td", {}, el("a", { href: see(t.id), target: "_blank", rel: "noopener", title: "See it on Solana", textContent: t.who === me ? "you" : brief(t.who) })), el("td", { className: t.buy ? "up" : "down", textContent: t.buy ? "Buy" : "Sell", style: "font-weight:700" }), el("td", { textContent: sol(t.sol, 5) }), el("td", { textContent: many(t.tokens) })); r.dataset.id = t.id; return r }));
    }, () => view === v); listed = c.trades;
  } catch (e) { console.warn(e) } finally { listing = false }
}
/** Runs something that Solana has to do, and then shows the coin as it is now. */
async function act(button, out, work) {
  button.disabled = true; button.classList.add("work"); say(out, "");
  try { const k = await key(), done = await work(k, w => say(out, w)); button.classList.remove("work"); button.classList.add("done"); confetti(button); setTimeout(() => button.classList.remove("done"), 1500); await fresh().catch(() => {}); say(out, done[0], false, ...done.slice(1)); return true }
  catch (e) { say(out, why(e), true); console.warn(e) } finally { button.disabled = false; button.classList.remove("work"); refill() }
}
const RAT_MARK = `<img src="../logo.svg" alt="" width="22" height="22">`;
let rats = 0n; const countRats = async () => { const at = mine(); if (MAIN && at) rats = await ratsOf(at).catch(() => rats); if (view) view.form.tell() };
function trader() {
  const input = el("input", { id: "amount", inputMode: "decimal", autocomplete: "off", placeholder: "0", ariaLabel: "Amount" }), got = el("output"), go = el("button", { type: "submit", className: "b go wide2" }), out = el("p", { className: "say", role: "status" }), quick = el("div", { className: "quick" }), have = el("span"), effect = el("span"), pay = el("div", { className: "unit" }), get = el("div", { className: "unit" }), fine = el("p", { className: "fine" });
  const seg = el("div", { className: "seg two-up" }, ...["buy", "sell"].map(s => el("button", { type: "button", textContent: s === "buy" ? "Buy" : "Sell", onclick: () => { side = s; say(out, ""); turn() } })));
  // On mainnet you can also pay with RAT.
  const pays2 = el("div", { className: "seg pays" }, ...["SOL", "RAT"].map(name => el("button", { type: "button", onclick: () => { coinPay = name; say(out, ""); turn() } }, html(name === "SOL" ? MARK : RAT_MARK), name)));
  let whole = null, q = null, asking = 0, trouble = ""; const withRat = () => MAIN && side === "buy" && coinPay === "RAT", typed = () => { const t = input.value.trim().replace(",", "."); return /^\d*\.?\d*$/.test(t) && +t > 0 && +t <= 1e13 ? +t : 0 };
  /** What the form asks for: the tokens, and the SOL that goes in or out. */
  const wants = () => {
    const c = open, t = typed(); if (!t) return null;
    if (withRat()) { const amount = BigInt(Math.round(t * 1e6)); if (amount > rats && mine()) return { more: "RAT" }; if (!q || q.amount !== amount) return null; const tokens = tokensFor(c, q.least * 98n / 100n); return tokens ? { tokens, lamports: cost(c, tokens), rat: q } : null }
    if (side === "buy") { const tokens = tokensFor(c, BigInt(Math.round(t * 1e9))); return tokens ? { tokens, lamports: cost(c, tokens), full: !c.pool && tokens === c.tokens - END } : null }
    const tokens = whole !== null && input.value === whole ? bag : BigInt(Math.round(t * 1e6)); return tokens ? { tokens, lamports: tokens > bag ? 0n : pays(c, tokens), more: tokens > bag && c.ticker } : null;
  };
  /** Asks what the RAT are worth, a moment after the typing stops. */
  const ask = () => {
    const turnNow = ++asking, t = typed(); trouble = ""; if (!withRat() || !t) { q = null; return } const amount = BigInt(Math.round(t * 1e6)); if (q?.amount !== amount) q = null;
    setTimeout(async () => { if (turnNow !== asking) return; try { const a = await quote(amount); if (turnNow === asking) q = { ...a, amount, at: Date.now() } } catch (e) { if (turnNow === asking) { q = null; trouble = e.message } } if (turnNow === asking) tell() }, 350);
  };
  const tell = () => {
    const w = wants(), c = open, waits = withRat() && typed() && !w; have.textContent = withRat() ? `Balance ${many(rats)}` : side === "buy" ? `Balance ${sol(purse.has)}` : `Balance ${bag ? many(bag) : 0}`; got.textContent = waits && !trouble ? "…" : !w || w.more ? "0" : side === "buy" ? many(w.tokens) : sol(w.lamports, 6); effect.textContent = "";
    if (w && !w.more) { const n = side === "buy" ? { sol: c.sol + w.lamports * 100n / 102n, tokens: c.tokens - w.tokens } : { sol: c.sol - w.lamports * 100n / 98n, tokens: c.tokens + w.tokens }; effect.textContent = `Price ${sign((cap(n) / cap(c) - 1) * 100)}` }
    go.textContent = w?.more ? `You have ${many(w.more === "RAT" ? rats : bag)} ${w.more}` : w?.full ? "Buy the rest" : `${side === "buy" ? "Buy" : "Sell"} ${c.ticker}`; for (const b of quick.children) b.disabled = (side === "sell" && !bag) || (withRat() && !rats);
    fine.textContent = trouble || (withRat() ? `Jupiter swaps your RAT for SOL${w?.rat ? `, at least ${sol(w.rat.least, 4)},` : ""} and the same transaction buys the coin. What’s left over stays in your wallet as SOL. RAT is optional, and rat-sdk’s maker earns fees when it trades.` : "1% goes to the coin’s maker and 1% to the launchpad. Both are in the price you see.");
  };
  function turn() {
    const c = open, s = [html(MARK), "SOL"], r = [html(RAT_MARK), "RAT"], t = [small(c.mint, 22), c.ticker], ratty = withRat(); [...seg.children].forEach((b, i) => b.setAttribute("aria-pressed", (i ? "sell" : "buy") === side)); [...pays2.children].forEach(b => b.setAttribute("aria-pressed", b.textContent === coinPay)); pays2.hidden = !MAIN || side !== "buy";
    input.value = ""; whole = null; q = null; asking++; trouble = ""; pay.replaceChildren(...ratty ? r : side === "buy" ? s : t); get.replaceChildren(...side === "buy" ? t : s); const parts = [["25%", 4n], ["50%", 2n], ["All", 1n]];
    quick.replaceChildren(...(ratty ? parts : side === "buy" ? (MAIN ? [["0.1"], ["0.5"], ["1"], ["5"]] : [["0.001"], ["0.005"], ["0.01"]]) : parts).map(([label, part]) => el("button", { type: "button", textContent: label, onclick: () => { if (part) { const of = ratty ? rats : bag; input.value = (Number(of / part) / 1e6).toFixed(6).replace(/\.?0+$/, ""); whole = part === 1n && !ratty ? input.value : null } else input.value = label; ask(); tell() } }))); tell();
  }
  input.oninput = () => { ask(); tell() }; const f = el("form", { className: "panel" }, seg, pays2, el("div", { className: "pay" }, el("div", { className: "r1" }, el("span", { textContent: "You pay" }), have), el("div", { className: "r2" }, input, pay), quick), el("div", { className: "pay" }, el("div", { className: "r1" }, el("span", { textContent: "You get" }), effect), el("div", { className: "r2" }, got, get)), go, out, fine);
  f.onsubmit = async e => {
    e.preventDefault(); const c = open, what = side, paysRat = withRat(); let w = wants(); if (!w) return input.focus(); if (w.more) return;
    const done = await act(go, out, async (k, tell) => {
      const at = await wallet(k.me, c.mint), pair = [W(k.me), W(from58(c.at)), R(c.mint), W(c.vault), W(at), R(TOKEN)]; let id;
      if (what === "buy") {
        const join = !(await account(to58(at))), joins = join ? [{ program: ASSOCIATED, accounts: [W(k.me), W(at), R(k.me), R(c.mint), R(SYSTEM), R(TOKEN)], data: [1] }] : [], takes = most => [...joins, { program: PROGRAM, accounts: [...pair, R(SYSTEM)], data: [1, ...pad(w.tokens), ...pad(most)] }, collect(c.at)];
        if (paysRat) {
          if (await ratsOf(k.at) < w.rat.amount) throw Error("You don’t have that many RAT.");
          // A fresh price. What the swap gives at the very least is the most that the coin may cost.
          const now = { ...await quote(w.rat.amount), amount: w.rat.amount }, tokens = tokensFor(open, now.least * 98n / 100n); if (tokens < w.tokens * 97n / 100n) throw Error("The price just moved. Look at it and try again."); w = { ...w, tokens };
          await need(k, (join ? RENT : 0) + 2_100_000, tell); say(out, ""); const s = await swap(k, now); id = await send(k, [...s.list, ...takes(now.least)], 500_000, s.tables);
        } else {
          // The price may go up by 3 percent before this gets in, and no more.
          const most = w.lamports + w.lamports * 3n / 100n; await need(k, Number(most) + (join ? RENT : 0) + 335_000, tell); say(out, ""); id = await send(k, takes(most));
        }
      } else { await need(k, 10_000, tell); say(out, ""); id = await send(k, [{ program: PROGRAM, accounts: pair, data: [2, ...pad(w.tokens), ...pad(w.lamports * 97n / 100n)] }, collect(c.at)]) }
      return [what === "buy" ? `You bought ${many(w.tokens)} ${c.ticker}.` : `You sold ${many(w.tokens)} ${c.ticker}.`, ["See it", see(id)]];
    });
    if (done) { input.value = ""; tell(); countRats() }
  };
  f.turn = turn; f.tell = tell; return f;
}
function show() {
  $("one").hidden = !open; $("home").hidden = !!open; if (!open) { view = null; document.title = "Launch a coin with your own rat on it"; return board() }
  document.title = `${open.name} (${open.ticker})`; if (view?.at !== open.at) { listed = -1; view = build(open); view.form.turn() } paint(); list(open);
}
async function fresh() {
  if (!open) return; const was = open.at, [a, b] = await Promise.all([account(was), has(open)]); if (open?.at !== was || !a) return;
  const c = read(a); if (!c || c.trades < open.trades) return; open = c; bag = b; const i = coins.findIndex(c => c.at === was); if (i >= 0) coins[i] = open; else coins.push(open); show();
}
async function route() {
  const m = location.hash.match(/^#coin=([1-9A-HJ-NP-Za-km-z]{32,44})$/), mint = m && from58(m[1]);
  if (!mint) { open = null; return show() }
  let c = coins.find(c => same(c.mint, mint));
  // The coin owns the account that holds its tokens, and that one's address comes from the mint.
  if (!c) { const v = await account(to58(await own(PROGRAM, text("vault"), mint))), a = v && await account(to58(v.data.slice(32, 64))); c = a && read(a) }
  if (!c || hidden.has(m[1]) || !decent(c.name, c.ticker)) { open = null; return show() }
  open = c; bag = 0n; side = "buy"; show(); scrollTo(0, 0); await fresh();
}
addEventListener("hashchange", () => route().catch(console.warn)); 

// ---- the wallet ----
const pill = $("pill"), menu = $("menu"), shut = () => { menu.hidden = true; pill.setAttribute("aria-expanded", false) };
/** The wallet that's connected, and what to do with it. */
function purseMenu() {
  const at = mine(); if (!MAIN || !at) return;
  const copy = el("button", { type: "button", textContent: "Copy address", onclick: () => copies(copy, at, "Copied") }), row = el("div", { className: "mine" }, el("small", { textContent: brief(at) }), el("strong", { textContent: `${sol(purse.has, 4)} SOL` }));
  $("mine").replaceChildren(row, copy, el("a", { href: seen(at), target: "_blank", rel: "noopener", textContent: "See it on Explorer" }), el("button", { type: "button", textContent: "Use another wallet", onclick: () => { shut(); net.connect(true).catch(() => {}) } }), el("button", { type: "button", textContent: "Disconnect", onclick: () => { shut(); leave() } }));
}
let leave = () => {};
pill.onclick = () => { if (MAIN && !mine()) return key().catch(() => {}); menu.hidden = !menu.hidden; pill.setAttribute("aria-expanded", !menu.hidden) }; addEventListener("pointerdown", e => { if (!$("wallet").contains(e.target)) shut() }); addEventListener("keydown", e => { if (e.key === "Escape") shut() });
const pillSays = () => { const none = MAIN && !mine(); $("pill-sol").textContent = none ? "Connect" : sol(purse.has, purse.has < 1e10 ? 3 : purse.has < 1e12 ? 1 : 0); $("pill").lastChild.textContent = none ? "" : " SOL" };
addEventListener("purse", () => { pillSays(); purseMenu(); if (view) view.form.tell() });

// ---- a new coin ----
let id = 0, mineOwn = null, given = false;
/** Shows the visitor's own picture in the form, or the rat again. */
async function wear(file) {
  const out = $("make-say"); say(out, ""); let got = null;
  if (file) try { got = await picture.open(file) } catch (e) { return say(out, e.message, true) }
  // A picture stays with its coin for good, so another picture needs another coin.
  if (given) { given = false; await shuffle() }
  if (mineOwn) URL.revokeObjectURL(mineOwn.url); mineOwn = got; $("worn")?.remove(); $("face").classList.toggle("own", !!got);
  if (got) $("face").firstElementChild.after(el("img", { id: "worn", src: got.url, alt: "Your picture" }));
  $("upload").lastChild.textContent = got ? "Change picture" : "Use my own picture"; $("shuffle").lastChild.textContent = got ? "Use a rat" : "Another rat"; $("file").value = "";
}
$("upload").onclick = () => $("file").click(); $("file").onchange = () => $("file").files[0] && wear($("file").files[0]);
for (const t of ["dragover", "drop"]) $("make").addEventListener(t, e => { e.preventDefault(); if (t === "drop" && MAIN && e.dataTransfer.files[0]) wear(e.dataTransfer.files[0]) });
$("make").addEventListener("paste", e => { const f = [...e.clipboardData.files].find(f => f.type.startsWith("image/")); if (f && MAIN) { e.preventDefault(); wear(f) } }); $("upload").hidden = !MAIN;
async function shuffle() { id = crypto.getRandomValues(new Uint32Array(1))[0]; const k = await key(), mint = await own(PROGRAM, text("mint"), k.me, number(id, 4)), f = $("face"); f.style.setProperty("--h", hueOf(mint)); f.firstElementChild.replaceWith(html(rat(mint, 100, true))); f.classList.remove("new"); void f.offsetWidth; f.classList.add("new") }
const start = async () => { if (MAIN && !mine()) try { await key() } catch { return } $("make").showModal(); firstSays(); $("cost").textContent = `Making it takes about ${sol(MAKING, 3)} ${MAIN ? "" : "test "}SOL, which Solana keeps for storing the coin.`; say($("make-say"), ""); shuffle(); $("name").focus() }; $("new").onclick = $("new2").onclick = start; $("shut").onclick = () => $("make").close(); $("shuffle").onclick = () => mineOwn ? wear(null) : shuffle(); $("make").onclick = e => { if (e.target === $("make")) $("make").close() };
/** What the maker buys along with the coin: { lamports, tokens }. Nothing if the box is empty or 0, and null if it isn't an amount. */
function firstBuy() {
  const t = $("first").value.trim().replace(",", "."); if (!/^\d*\.?\d*$/.test(t) || t === "." || +t > 1e6) return null;
  const all = START_TOKENS - END, fresh = { sol: START_SOL, tokens: START_TOKENS, pool: false }, most = cost(fresh, all), lamports = BigInt(Math.round(+t * 1e9)); if (!lamports) return { lamports: 0, tokens: 0n };
  if (lamports >= most) return { lamports: Number(most), tokens: all, full: true };
  const tokens = tokensFor(fresh, lamports); return tokens > 0n ? { lamports: Number(lamports), tokens } : { lamports: 0, tokens: 0n };
}
function firstSays() {
  const f = firstBuy(), t = $("first-say"); t.textContent = !f ? "Type an amount, like 0.25" : !f.tokens ? "Leave it empty to buy none" : `${f.full ? `That’s all of them, for ${sol(f.lamports, 2)} SOL. ` : ""}You get ${many(f.tokens)}, ${(Number(f.tokens * 1_000_000n / 10n ** 15n) / 1e4).toLocaleString("en-US", { maximumFractionDigits: 2 })}% of the coin`;
  $("first").setAttribute("aria-invalid", !f);
}
$("first").oninput = firstSays; $("ticker").oninput = () => { $("ticker").value = $("ticker").value.toUpperCase().replace(/[^A-Z0-9]/g, "") };
$("form").onsubmit = async e => {
  e.preventDefault(); const name = $("name").value.trim().replace(/\s+/g, " "), ticker = $("ticker").value, out = $("make-say"), go = $("form").querySelector(".go");
  if (!name) return $("name").focus(); if (!ticker) return $("ticker").focus(); if (!/^[A-Za-z0-9][A-Za-z0-9 ]{0,23}$/.test(name)) return say(out, WHY[16], true); if (!decent(name, ticker)) return say(out, "Pick another name. That one hurts people.", true);
  const buy = firstBuy(); if (!buy) return $("first").focus(); const first = buy.lamports, tokens = buy.tokens;
  go.disabled = $("shuffle").disabled = $("upload").disabled = true; go.classList.add("work"); say(out, "");
  try {
    const k = await key(), n = number(id, 4), m = await own(PROGRAM, text("mint"), k.me, n), b = await account(BOARD), many = b ? new DataView(b.data.buffer, b.data.byteOffset).getUint32(1, true) : 0, [c, v, at] = await Promise.all([place(PROGRAM, many), own(PROGRAM, text("vault"), m), wallet(k.me, m)]);
    await need(k, MAKING + (first ? first + RENT : 0) + 400_000, w => say(out, w)); say(out, "");
    const list = [{ program: PROGRAM, accounts: [W(k.me), W(m), W(c), W(v), W(from58(BOARD)), R(TOKEN), R(SYSTEM)], data: [0, ...n, ...words(name, 24), ...words(ticker, 8)] }];
    if (first) list.push({ program: ASSOCIATED, accounts: [W(k.me), W(at), R(k.me), R(m), R(SYSTEM), R(TOKEN)], data: [1] }, { program: PROGRAM, accounts: [W(k.me), W(c), R(m), W(v), W(at), R(TOKEN), R(SYSTEM)], data: [1, ...pad(tokens), ...pad(first)] }, collect(to58(c)));
    const own1 = mineOwn; if (own1) list.push({ program: from58(picture.MEMO), accounts: [], data: [...text(`picture ${own1.sha}`)] });
    await send(k, list, 260_000, [], own1 && (async signed => { given = true; await picture.give(m, signed, own1) })); given = false; confetti(go); $("form").reset(); if (own1) wear(null); $("make").close(); location.hash = `coin=${to58(m)}`; look().catch(() => {});
  } catch (e) { say(out, why(e), true); console.warn(e) } finally { go.disabled = $("shuffle").disabled = $("upload").disabled = false; go.classList.remove("work"); refill() }
};

// ---- on mainnet, with the visitor's own wallet ----
if (MAIN) {
  const w = await import("./wallet.js"), box = $("pick"), list = $("wallets"); let wait = null;
  const take = got => { if (!got) { purse.has = 0; $("mine").replaceChildren() } net.wallet = got && { me: Uint8Array.from(got.account.publicKey), at: got.account.address, sign: tx => w.sign(got, tx) }; refill(); countRats(); if (open) { bag = 0n; fresh().catch(() => {}) } board() };
  leave = () => { localStorage.removeItem("launch-wallet"); take(null) };
  const use = async (one, quiet) => { const got = await w.connect(one, quiet, take); localStorage.setItem("launch-wallet", one.name); take(got); return net.wallet };
  mainnet(CONFIG.ways, () => new Promise((yes, no) => {
    wait?.(Error("No wallet picked.")); wait = no; const found = w.wallets(); say($("pick-say"), found.length ? "" : "I can’t find a wallet in this browser. Install one and reload.");
    list.replaceChildren(...found.map(one => el("button", { type: "button", className: "b", onclick: () => use(one).then(k => { wait = null; box.close(); yes(k) }, e => { console.warn(e); say($("pick-say"), "It didn’t connect. Try again.", true) }) }, /^data:image\//.test(one.icon) ? el("img", { src: one.icon, alt: "", width: 24, height: 24 }) : null, one.app ? "Use my wallet app" : one.name)));
    box.showModal(); box.onclose = () => { wait?.(Error("No wallet picked.")); wait = null };
  }));
  const name = localStorage.getItem("launch-wallet"); if (name) (async () => { for (let i = 0; i < 10; i++) { const one = w.wallets().find(x => x.name === name); if (one) return use(one, true).catch(() => {}); await new Promise(r => setTimeout(r, 100)) } })();
}

if (!MAIN) $("where").parentElement.hidden = false;
refill();
await Promise.allSettled([look().catch(e => { $("coins").replaceChildren(el("p", { className: "empty", textContent: e.message })) }), location.hash && route()]);
let beat = 0; setInterval(() => { if (document.hidden) return; if (open) fresh().catch(() => {}); if (++beat % 2 === 0) look().catch(() => {}) }, 8000);
