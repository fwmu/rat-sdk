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

// The field: one dot for each holder. Small rats run over it and eat every dot. A dot that stands for a picked wallet turns orange when a rat gets to it. Then the field grows back.
const canvas = $("stage").querySelector("canvas"), g = canvas.getContext("2d"), logo = new Image(); logo.src = "../logo.svg";
const total = Math.max(data.pool, picks.length, 1), chosen = new Map(); { let at = 11; for (const p of picks) { while (chosen.has(at)) at = (at + 1) % total; chosen.set(at, p); at = (at + 197) % total } }
$("say").textContent = sent.length ? `${n(sent.length)} infected` : picks.length ? `${n(picks.length)} picked. Nothing sent yet` : "The first wallets are being picked";
const EAT = 8.2, GROW = 1.3, LOOP = EAT + GROW + .3, FRAMES = 10, clip = t => Math.max(0, Math.min(1, t)); let W = 0, H = 0, size = 4, dots = [], rats = [], sprites = [], tall = 40, cx = 0, cy = 0, frame = 0, began = 0, pointer = null, near = true;
// The rat of our logo, in pieces, so that its legs and tail can move.
const BODY = new Path2D("M492 236 C470 212 442 202 412 203 C376 204 346 194 312 182 C260 164 204 176 178 220 C152 226 128 222 104 206 L92 224 C116 242 144 251 172 248 C172 266 164 280 190 292 C205 290 222 290 240 278 C274 288 312 288 344 274 L372 274 L382 264 C396 260 408 256 418 250 C446 257 474 253 492 236Z"), TAIL = new Path2D("M95 199 C89 194 83 189 77 184 L62 199 C69 206 76 212 83 217Z M69 178 C62 173 55 169 47 167 L38 179 C44 183 50 188 55 193Z M39 164 C32 162 25 162 17 164 C23 167 27 170 31 174Z"), EAR = new Path2D("M360 198 C330 188 314 154 330 124 C368 124 400 156 400 196 C390 212 372 210 360 198Z");
const LEGS = [[new Path2D("M172 248 C172 266 164 280 146 292 L104 316 L118 334 L172 316 C200 306 222 296 240 278Z"), 205, 268, 0], [new Path2D("M216 308 L188 330 L176 362 L198 366 L212 340 L250 308 L244 280Z"), 232, 290, .9], [new Path2D("M344 268 L352 302 L394 330 L410 314 L384 290 L382 260Z"), 364, 272, 3.4], [new Path2D("M334 276 L318 318 L346 350 L366 338 L346 314 L356 276Z"), 344, 284, 4.3]];
function sprite(k, r) {
  const c = document.createElement("canvas"), s = tall / 250, a = k / FRAMES * 2 * Math.PI; c.width = Math.ceil(520 * s * r); c.height = Math.ceil(340 * s * r); const q = c.getContext("2d"); q.scale(s * r, s * r); q.translate(5, -70); q.fillStyle = "#e8553a";
  for (const [path, x, y, off] of LEGS) { q.save(); q.translate(x, y); q.rotate(Math.sin(a + off) * .55); q.translate(-x, -y); q.fill(path); q.restore() } q.save(); q.translate(100, 214); q.rotate(Math.sin(a) * .16); q.translate(-100, -214); q.fill(TAIL); q.restore(); q.fill(BODY); q.fill(EAR); q.strokeStyle = "#f5f4f3"; q.lineWidth = 11; q.lineJoin = "round"; q.stroke(EAR); q.fillStyle = "#f5f4f3"; q.beginPath(); q.arc(441, 228, 7, 0, 7); q.fill(); return c;
}
function lay() {
  const r = Math.min(2, devicePixelRatio || 1); W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = W * r; canvas.height = H * r; g.setTransform(r, 0, 0, r, 0, 0);
  const small = W < 700, rx = W * .465, ry = small ? H * .38 : H * .42, hole = small ? 46 : 74; cx = W / 2; cy = small ? H * .43 : H * .47; size = small ? 2.6 : 4.2; tall = small ? 24 : 38; sprites = Array.from({ length: FRAMES }, (_, k) => sprite(k, r)); dots = [];
  for (let i = 0; i < total; i++) { const q = Math.sqrt((i + .5) / total), a = i * 2.399963, x = Math.cos(a), y = Math.sin(a), h = hole / Math.hypot(x * rx, y * ry); dots.push({ x: cx + x * rx * (h + (1 - h) * q), y: cy + y * ry * (h + (1 - h) * q), p: chosen.get(i), q, at: 0 }) }
  // Each rat starts outside and goes for a dot that is close and ahead of it. The rat that has run least goes next, so they all finish together.
  const many = Math.max(1, Math.min(small ? 7 : 11, Math.ceil(total / 12))), left = new Set(dots); rats = Array.from({ length: many }, (_, i) => { const a = (i + .5) / many * 2 * Math.PI; return { path: [{ x: cx + Math.cos(a) * W * .62, y: cy + Math.sin(a) * H * .62, run: 0 }], run: 0, dx: -Math.cos(a), dy: -Math.sin(a) } });
  while (left.size) { const t = rats.reduce((a, b) => b.run < a.run ? b : a), o = t.path.at(-1); let best = null, low = Infinity; for (const d of left) { const x = d.x - o.x, y = d.y - o.y, far = Math.hypot(x, y), cost = far * (1.55 - .55 * (x * t.dx + y * t.dy) / (far || 1)); if (cost < low) { low = cost; best = d } } left.delete(best); const x = best.x - o.x, y = best.y - o.y, far = Math.hypot(x, y) || 1; t.run += far; t.dx = x / far; t.dy = y / far; best.at = t.run; t.path.push({ x: best.x, y: best.y, run: t.run }) }
  for (const t of rats) { const o = t.path.at(-1), side = o.x < cx ? -1 : 1, x = side < 0 ? -90 : W + 90; t.last = t.run; t.run += Math.abs(x - o.x); t.path.push({ x, y: o.y, run: t.run }) } const most = Math.max(...rats.map(t => t.last)); dots.pace = most / (EAT - .5); for (const d of dots) d.at /= dots.pace;
}
/** Where a rat is after it ran this far, on a smooth line through its dots. */
function place(t, run) { const p = t.path; let a = 0, b = p.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (p[m].run <= run) a = m; else b = m } const k = clip((run - p[a].run) / (p[b].run - p[a].run || 1)), o = p[Math.max(0, a - 1)], z = p[Math.min(p.length - 1, b + 1)], mix = f => .5 * (2 * p[a][f] + (p[b][f] - o[f]) * k + (2 * o[f] - 5 * p[a][f] + 4 * p[b][f] - z[f]) * k * k + (3 * p[a][f] - o[f] - 3 * p[b][f] + z[f]) * k ** 3); return [mix("x"), mix("y")] }
function paint(t) {
  g.clearRect(0, 0, W, H); const grow = t - EAT;
  for (const d of dots) {
    const ate = t - d.at, back = grow > 0 ? clip((grow - d.q * (GROW - .35)) / .35) : 0;
    if (ate < 0 || back || d.p) { const pop = ate >= 0 && d.p && !back ? 1.3 + Math.sin(clip(ate / .35) * Math.PI) * .9 : ate < 0 ? 1 : d.p ? 1.3 : back; g.fillStyle = d.p && ate >= 0 ? "#e8553a" : "#cfcbc8"; g.beginPath(); g.arc(d.x, d.y, size * pop, 0, 7); g.fill() }
    if (ate >= 0 && ate < .28 && !back) { const k = ate / .28; g.globalAlpha = 1 - k; g.fillStyle = "#aaa49f"; for (let i = 0; i < 4; i++) { const a = i * 1.7 + d.q * 40; g.beginPath(); g.arc(d.x + Math.cos(a) * k * size * 4, d.y + Math.sin(a) * k * size * 3 + k * k * 6, size * .32, 0, 7); g.fill() } g.globalAlpha = 1 }
  }
  for (const [i, r] of rats.entries()) {
    const run = Math.max(0, t) * dots.pace; if (run > r.run || calm) continue; const [x, y] = place(r, run), [u, v] = place(r, Math.min(r.run, run + tall * .9)), [l, m] = place(r, Math.max(0, run - tall * .9)), dx = u - l, dy = v - m; if (Math.abs(dx) > tall * .25 || r.face === undefined) r.face = dx < 0 ? -1 : 1; const lean = Math.max(-.6, Math.min(.6, Math.atan2(dy, Math.abs(dx) + tall * .5))), wide = 520 * tall / 250, high = 340 * tall / 250; r.turn = (r.turn ?? r.face) + (r.face - (r.turn ?? r.face)) * .3; r.lean = (r.lean ?? lean) + (lean - (r.lean ?? lean)) * .25;
    g.save(); g.translate(x, y); g.scale(r.face * Math.max(.6, Math.abs(r.turn)), 1); g.rotate(r.lean); g.drawImage(sprites[(Math.floor(t * 26) + i * 3) % FRAMES], -wide * .86, -high * .5, wide, high); g.restore();
  }
  const s = W < 700 ? 62 : 104; g.save(); g.shadowColor = "#0000002b"; g.shadowBlur = 26; g.shadowOffsetY = 10; g.fillStyle = "#e8553a"; g.beginPath(); g.roundRect(cx - s / 2, cy - s / 2, s, s, s * .22); g.fill(); g.restore(); if (logo.complete && logo.naturalWidth) g.drawImage(logo, cx - s / 2, cy - s / 2, s, s);
  if (pointer) { g.strokeStyle = "#000"; g.lineWidth = 2; g.beginPath(); g.arc(pointer.x, pointer.y, size * 2.3, 0, 7); g.stroke() }
}
function run(now) { frame = 0; if (!near || document.hidden) { began = 0; return } began ||= now; const t = (now - began) / 1000; if (t >= LOOP) { began = now; for (const r of rats) r.face = r.turn = r.lean = undefined } paint(Math.min(t, LOOP)); frame = requestAnimationFrame(run) }
const start = () => { if (calm) paint(-1); else if (!frame) frame = requestAnimationFrame(run) };
const point = e => { const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, far = 16; for (const d of dots) if (d.p) { const k = Math.hypot(d.x - x, d.y - y); if (k < far) { far = k; best = d } } if (best === pointer) return; pointer = best; $("tip").hidden = !best; canvas.style.cursor = best ? "pointer" : ""; if (best) { $("tip").textContent = `${brief(best.p.w)}  ${best.p.rat} RAT`; $("tip").style.left = `${Math.max(80, Math.min(W - 80, best.x))}px`; $("tip").style.top = `${Math.max(50, best.y)}px` } if (calm) paint(-1) };
canvas.onpointermove = point; canvas.onpointerleave = () => { pointer = null; $("tip").hidden = true; if (calm) paint(-1) };
canvas.onclick = e => { point(e); if (!pointer) return; const w = pointer.p.w; filter = "all"; words = ""; $("find").value = ""; for (const x of $("show").children) x.setAttribute("aria-pressed", x.dataset.f === "all"); most = Math.max(most, picks.findIndex(p => p.w === w) + 5); table(); const r = document.querySelector(`tr[data-w="${w}"]`); r.classList.add("lit"); r.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" }) };
new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near) start() }).observe(canvas); document.addEventListener("visibilitychange", start); new ResizeObserver(() => { if (canvas.clientWidth !== W || canvas.clientHeight !== H) { lay(); start() } }).observe(canvas); logo.onload = () => { if (calm) paint(-1) }; lay(); start();
