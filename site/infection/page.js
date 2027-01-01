// The page shows data.json: who was picked, what was sent, and who bought after that. The candles come from GeckoTerminal.
import { candleChart } from "./candles.js";
const $ = id => document.getElementById(id), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e };
const brief = a => `${a.slice(0, 4)}…${a.slice(-4)}`, tx = id => `https://explorer.solana.com/tx/${id}`, n = v => Math.round(v).toLocaleString("en-US"), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const data = await (await fetch("data.json", { cache: "no-cache" })).json(), picks = data.picks, sent = picks.filter(p => p.tx);
$("s-picked").textContent = n(picks.length); $("s-sent").textContent = n(sent.length);

// The table
let filter = "all", words = "", most = 25; const hue = a => [...a].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const link = (href, text, cls = "") => el("a", { href, target: "_blank", rel: "noopener", className: cls }, text);
function row(p) {
  const dot = el("span", { className: "dot" }); dot.style.background = `linear-gradient(135deg, hsl(${hue(p.w)} 80% 72%), hsl(${(hue(p.w) + 50) % 360} 75% 58%))`;
  const r = el("tr", {}, el("td", {}, dot, link(`https://explorer.solana.com/address/${p.w}`, brief(p.w))), el("td", {}, p.why), el("td", {}, `${n(p.rat)} RAT`), el("td", {}, el("span", { className: p.tx ? "pill sick" : "pill" }, p.tx ? "Infected" : "Picked")),
    el("td", {}, p.tx ? link(tx(p.tx), brief(p.tx)) : "Not sent yet"), el("td", {}, p.bought ? link(tx(p.bought.tx), `Yes, ${n(p.bought.rat)} RAT`, "pill yes") : el("span", {}, "Not yet")));
  r.dataset.w = p.w; return r;
}
function table() {
  const list = picks.filter(p => (filter === "all" || (filter === "yes") === !!p.bought) && p.w.toLowerCase().includes(words));
  $("rows").replaceChildren(...(list.length ? list.slice(0, most).map(row) : [el("tr", {}, el("td", { colSpan: 6, className: "none" }, words ? "No wallet like that was picked." : filter === "yes" ? "Nobody yet." : "The first wallets will show up here."))])); $("more").hidden = list.length <= most;
}
$("show").onclick = e => { const b = e.target.closest("button"); if (!b) return; filter = b.dataset.f; for (const x of $("show").children) x.setAttribute("aria-pressed", x === b); table() };
$("find").oninput = e => { words = e.target.value.trim().toLowerCase(); table() }; $("more").onclick = () => { most += 50; table() }; table();

// The candles. One question gets ten days of quarters of an hour, and the chart makes the longer ones from it.
const POOL = "4djZKv3F7VKvMV6zuv82s3oaK8FXC86Wan1MZPJFYu95", SUPPLY = 963_789_647, KEPT = "rat-candles";
const short = (v, step = v / 100) => { const [d, u] = v >= 999_500 ? [1e6, "M"] : v >= 1000 ? [1e3, "K"] : [1, ""]; return `$${(v / d).toFixed(Math.min(2, Math.max(0, Math.ceil(-Math.log10(Math.abs(step / d) || 1)))))}${u}` }, chart = candleChart($("plot"), { format: short, volume: v => `$${n(v)}` }); let again = 0, drawn = false; chart.every(900);
const show = list => { chart.set(list); drawn = true; $("wait").hidden = true; if (!market) $("now").textContent = `${short(list.at(-1).close)} market cap` };
async function candles() {
  clearTimeout(again); try {
    const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${POOL}/ohlcv/minute?aggregate=15&limit=1000`); if (!r.ok) throw Error(r.status); const list = (await r.json()).data.attributes.ohlcv_list.map(([time, ...v]) => { const [open, high, low, close] = v.map(x => x * SUPPLY); return { time, open, high, low, close, volume: v[4] } }).sort((a, b) => a.time - b.time); if (!list.length) throw Error("empty");
    show(list); try { localStorage.setItem(KEPT, JSON.stringify(list)) } catch { /* private mode */ }
  } catch {
    // The service allows few questions a minute. The candles from the last visit, or from when this page was published, fill in until it answers.
    again = setTimeout(candles, 12000); if (drawn) return; let old = null; try { old = JSON.parse(localStorage.getItem(KEPT)) } catch { /* private mode */ } if (!old) try { old = await (await fetch("candles.json")).json() } catch { /* none */ }
    if (drawn) return; if (old?.length) show(old); else $("wait").textContent = "The chart is busy. It will try again in a moment.";
  }
}
$("steps").onclick = e => { const b = e.target.closest("button"); if (!b) return; for (const x of $("steps").children) x.setAttribute("aria-pressed", x === b); chart.every(Number(b.dataset.s)) };
let market = false;
async function day() { try { const { pairs } = await (await fetch("https://api.dexscreener.com/latest/dex/tokens/3dCmpCZN7SZPenzih9JaR7x5kHJ8Qkmhndrm6zxYpump")).json(), sum = f => pairs.reduce((t, p) => t + (f(p) || 0), 0), main = pairs.find(p => p.pairAddress === POOL); $("s-volume").textContent = short(sum(p => p.volume?.h24)); $("s-trades").textContent = n(sum(p => (p.txns?.h24?.buys ?? 0) + (p.txns?.h24?.sells ?? 0))); if (main?.marketCap) { market = true; $("now").textContent = `${short(main.marketCap)} market cap` } } catch { /* the last numbers stay */ } }
candles(); day(); setInterval(() => { if (!document.hidden) { candles(); day() } }, 60000);

// The field: one dot for each holder that was read. A beam goes over it, the picked ones light up, and RAT flies to them.
const canvas = $("stage").querySelector("canvas"), g = canvas.getContext("2d"), logo = new Image(); logo.src = "../logo.svg"; logo.onload = () => play(from);
const total = Math.max(data.pool, picks.length, 1), chosen = new Map(); { let at = 11; for (const p of picks) { while (chosen.has(at)) at = (at + 1) % total; chosen.set(at, p); at = (at + 197) % total } }
let W = 0, H = 0, dots = [], from = 0, frame = 0, pointer = null; const END = 8.6, ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, clip = t => Math.max(0, Math.min(1, t));
function lay() {
  const r = Math.min(2, devicePixelRatio || 1); W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = W * r; canvas.height = H * r; g.setTransform(r, 0, 0, r, 0, 0);
  const small = W < 700, cx = W / 2, cy = small ? H * .37 : H * .48, rx = W * .47, ry = small ? H * .33 : H * .43, hole = small ? 46 : 74; dots = [];
  for (let i = 0; i < total; i++) { const q = Math.sqrt((i + .5) / total), a = i * 2.399963, x = Math.cos(a), y = Math.sin(a), h = hole / Math.hypot(x * rx, y * ry); dots.push({ x: cx + x * rx * (h + (1 - h) * q), y: cy + y * ry * (h + (1 - h) * q), p: chosen.get(i), q }) }
  dots.cx = cx; dots.cy = cy; dots.size = small ? 2.6 : 4.2;
}
function paint(t) {
  g.clearRect(0, 0, W, H); const beam = -60 + ease(clip(t / 3.4)) * (W + 120), { cx, cy, size } = dots;
  if (t > 0 && t < 3.4) { const s = g.createLinearGradient(beam - 120, 0, beam, 0); s.addColorStop(0, "#e8553a00"); s.addColorStop(1, "#e8553a26"); g.fillStyle = s; g.fillRect(beam - 120, 0, 120, H); g.fillStyle = "#e8553a"; g.fillRect(beam, 0, 2, H) }
  for (const d of dots) {
    const near = t < 3.4 ? Math.max(0, 1 - Math.abs(d.x - beam) / 50) : 0; if (!d.p) { g.fillStyle = near ? "#8d8682" : t > 3.4 ? "#dedbd8" : "#cfcbc8"; g.beginPath(); g.arc(d.x, d.y, size * (1 + near * .5), 0, 7); g.fill(); continue }
    const lit = clip((beam - d.x) / 30), start = 3.7 + d.q * 2.9, go = clip((t - start) / 1.1), hit = clip((t - start - 1.1) / .5), pop = lit < 1 ? 1 + lit * .6 : 1.25 + Math.sin(hit * Math.PI) * .9;
    if (lit && hit < 1) { g.strokeStyle = "#e8553a"; g.lineWidth = 1.5; g.beginPath(); g.arc(d.x, d.y, size * 1.35, 0, 7); g.stroke(); g.fillStyle = "#fff"; g.fill() }
    if (!lit || hit) { g.fillStyle = hit ? "#e8553a" : "#cfcbc8"; g.beginPath(); g.arc(d.x, d.y, size * pop, 0, 7); g.fill() } if (hit > 0 && hit < 1) { g.globalAlpha = 1 - hit; g.strokeStyle = "#e8553a"; g.beginPath(); g.arc(d.x, d.y, size * (1 + hit * 4), 0, 7); g.stroke(); g.globalAlpha = 1 }
    if (go > 0 && go < 1) { const e = ease(go), bend = (d.x > cx ? -1 : 1) * 40, px = k => cx + (d.x - cx) * k, py = k => cy + (d.y - cy) * k - Math.sin(k * Math.PI) * Math.abs(bend); g.strokeStyle = "#e8553a55"; g.lineWidth = 2; g.beginPath(); for (let k = Math.max(0, e - .22), i = 0; i <= 8; i++) { const v = k + (e - k) * i / 8; g.lineTo(px(v), py(v)) } g.stroke(); g.fillStyle = "#0c0a09"; g.beginPath(); g.arc(px(e), py(e), size * .95, 0, 7); g.fill() }
  }
  const beat = t > 3.6 && t < 7.8 ? 1 + Math.sin(t * 16) * .025 : 1, s = (W < 700 ? 62 : 104) * beat; g.save(); g.shadowColor = "#0000002b"; g.shadowBlur = 26; g.shadowOffsetY = 10; g.fillStyle = "#fff"; g.beginPath(); g.roundRect(cx - s / 2, cy - s / 2, s, s, s * .27); g.fill(); g.restore(); g.save(); g.beginPath(); g.roundRect(cx - s / 2, cy - s / 2, s, s, s * .27); g.clip(); if (logo.naturalWidth || logo.complete) try { g.drawImage(logo, cx - s / 2, cy - s / 2, s, s) } catch {} g.restore();
  if (pointer?.p) { g.strokeStyle = "#000"; g.lineWidth = 2; g.beginPath(); g.arc(pointer.x, pointer.y, size * 2.3, 0, 7); g.stroke() }
  const line = t < 3.4 ? "Picking wallets" : t < 3.9 ? picks.length ? `${n(picks.length)} picked` : "Picking wallets" : t < END - .6 && sent.length ? "Sending RAT" : sent.length ? `${n(sent.length)} infected` : t < END - .6 ? picks.length ? "How sending will look" : "Picking wallets" : picks.length ? `${n(picks.length)} picked. Nothing sent yet` : "The first wallets are being picked"; if ($("say").textContent !== line) $("say").textContent = line;
}
function play(at = 0) { from = at; cancelAnimationFrame(frame); const began = performance.now() - at * 1000; const next = () => { from = (performance.now() - began) / 1000; paint(Math.min(from, END)); if (from < END) frame = requestAnimationFrame(next) }; next() }
const point = e => { const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, far = 16; for (const d of dots) if (d.p) { const k = Math.hypot(d.x - x, d.y - y); if (k < far) { far = k; best = d } } if (best !== pointer) { pointer = best; $("tip").hidden = !best; canvas.style.cursor = best ? "pointer" : ""; if (best) { $("tip").textContent = `${brief(best.p.w)}  ${best.p.rat} RAT`; $("tip").style.left = `${Math.max(80, Math.min(W - 80, best.x))}px`; $("tip").style.top = `${Math.max(50, best.y)}px` } if (from >= END) paint(END) } };
canvas.onpointermove = point; canvas.onpointerleave = () => { pointer = null; $("tip").hidden = true; if (from >= END) paint(END) };
canvas.onclick = e => { point(e); if (!pointer) return; const w = pointer.p.w; filter = "all"; words = ""; $("find").value = ""; for (const x of $("show").children) x.setAttribute("aria-pressed", x.dataset.f === "all"); most = Math.max(most, picks.findIndex(p => p.w === w) + 5); table(); const r = document.querySelector(`tr[data-w="${w}"]`); r.classList.add("lit"); r.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" }) };
$("again").onclick = () => play(0); new ResizeObserver(() => { lay(); if (from >= END) paint(END) }).observe(canvas); lay(); play(calm ? END : 0);
