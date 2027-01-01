// A candle chart that you can zoom, drag and point at. It knows nothing about coins: it gets candles and draws them.
const STEPS = [60, 300, 900, 3600], css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** Puts candles of one minute together into longer ones. */
export function group(list, seconds) {
  const out = [];
  for (const c of list) { const time = Math.floor(c.time / seconds) * seconds, last = out.at(-1); if (last?.time === time) { last.high = Math.max(last.high, c.high); last.low = Math.min(last.low, c.low); last.close = c.close; last.volume += c.volume } else out.push({ ...c, time }) }
  return out;
}
const nice = span => { const p = 10 ** (Math.floor(Math.log10(span)) - 1); return [1, 2, 2.5, 5, 10, 20, 25, 50, 100].map(n => n * p).find(n => span / n <= 6) };
const clock = t => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }), day = t => new Date(t * 1000).toLocaleDateString([], { day: "numeric", month: "short" });
/** `format(n, step)` writes a price. `set` takes new candles and keeps the view. */
export function candleChart(box, { format, volume }) {
  const canvas = box.appendChild(document.createElement("canvas")), g = canvas.getContext("2d"), legend = box.appendChild(document.createElement("div")); legend.className = "ohlc"; canvas.tabIndex = 0; canvas.setAttribute("role", "img");
  let all = [], step = STEPS[0], bars = [], wide = 11, back = 0, over = null, w = 0, h = 0, asked = 0; const fingers = new Map();
  const draw = () => { if (!asked) asked = requestAnimationFrame(() => { asked = 0; paint() }) };
  const AXIS = 66, FOOT = 26, TOP = 34, keep = () => { const most = Math.max(0, bars.length - 3); back = Math.max(-Math.max(4, (w - AXIS) / wide * .4), Math.min(most, back)) };
  function paint() {
    const r = Math.min(3, devicePixelRatio || 1); w = box.clientWidth; h = box.clientHeight; if (!w || !h) return;
    if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r) }
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); if (!bars.length) return; keep();
    const UP = css("--up"), DOWN = css("--down"), SOFT = css("--soft"), GRID = css("--grid"), INK = css("--ink"), CARD = css("--card"), right = w - AXIS, foot = h - FOOT, deep = Math.round((foot - TOP) * .2), floor = foot - deep - 8;
    g.font = `12px ${getComputedStyle(box).fontFamily}`; g.textBaseline = "middle";
    // The newest candle sits a little left of the prices. With only a few, they start at the left.
    const room = right / wide, few = bars.length < room - 4 && back === 0, x = i => few ? (i + 1.5) * wide : right - (bars.length - 1 - i - back + 2.5) * wide, from = Math.max(0, few ? 0 : Math.floor(bars.length - 1 - back - room)), to = Math.min(bars.length - 1, few ? bars.length - 1 : Math.ceil(bars.length + 2 - back)), seen = bars.slice(from, to + 1); if (!seen.length) return;
    let low = Math.min(...seen.map(c => c.low)), high = Math.max(...seen.map(c => c.high)); const air = Math.max((high - low) * .1, high * .004); low -= air; high += air;
    const y = v => TOP + (high - v) / (high - low) * (floor - TOP), line = (x1, y1, x2, y2, color, dash = []) => { g.strokeStyle = color; g.setLineDash(dash); g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(x1) + .5, Math.round(y1) + .5); g.lineTo(Math.round(x2) + .5, Math.round(y2) + .5); g.stroke(); g.setLineDash([]) };
    const unit = nice(high - low), last = bars.at(-1), at = y(last.close), shown = at > TOP - 12 && at < floor + 12; g.textAlign = "left";
    for (let v = Math.ceil(low / unit) * unit; v < high; v += unit) { const t = y(v); line(0, t, right, t, GRID); if (!(shown && Math.abs(t - at) < 17)) { g.fillStyle = SOFT; g.fillText(format(v, unit), right + 9, t) } }
    g.textAlign = "center"; let free = 0, was = null;
    for (let i = from; i <= to; i++) { const p = x(i), d = day(bars[i].time), fresh = d !== was, label = fresh ? d : clock(bars[i].time); if (p > free && p > 18 && p < right - 18) { line(p, TOP, p, foot, GRID); g.fillStyle = fresh ? INK : SOFT; g.fillText(label, p, foot + FOOT / 2 + 1); free = p + 84; was = d } }
    const most = Math.max(...seen.map(c => c.volume), 1), thick = Math.max(1, Math.min(wide - 1, Math.round(wide * .7)) | 1);
    g.save(); g.beginPath(); g.rect(0, 0, right, foot); g.clip();
    for (let i = from; i <= to; i++) {
      const c = bars[i], color = c.close >= c.open ? UP : DOWN, p = Math.round(x(i)), a = y(Math.max(c.open, c.close)), tall = Math.max(1.5, Math.abs(y(c.open) - y(c.close))), v = Math.max(c.volume ? 1 : 0, c.volume / most * deep);
      g.fillStyle = color; g.globalAlpha = .3; g.fillRect(p - (thick >> 1), foot - v, thick, v); g.globalAlpha = 1; g.fillRect(p, y(c.high), 1, Math.max(1, y(c.low) - y(c.high))); g.fillRect(p - (thick >> 1), a, thick, tall);
    }
    const tag = (words, t, back, ink) => { g.fillStyle = back; g.beginPath(); g.roundRect(right + 2, t - 11, AXIS - 3, 22, 5); g.fill(); g.fillStyle = ink; g.textAlign = "left"; g.fillText(words, right + 9, t + .5) }, hue = last.close >= last.open ? UP : DOWN;
    if (shown) line(0, at, right, at, hue, [2, 3]); g.restore(); line(right, TOP - 6, right, foot, GRID); line(0, foot, w, foot, GRID); if (shown) tag(format(last.close, unit), at, hue, "#fff");
    let c = last;
    if (over) {
      let i = from; for (let k = from; k <= to; k++) if (Math.abs(x(k) - over[0]) < Math.abs(x(i) - over[0])) i = k; c = bars[i]; const p = x(i);
      line(p, TOP - 6, p, foot, SOFT, [4, 4]); const words = `${day(c.time)} ${clock(c.time)}`, half = g.measureText(words).width / 2 + 9, mid = Math.max(half, Math.min(right - half, p)); g.fillStyle = INK; g.beginPath(); g.roundRect(mid - half, foot + 3, half * 2, 21, 5); g.fill(); g.fillStyle = CARD; g.textAlign = "center"; g.fillText(words, mid, foot + 14);
      if (over[1] > TOP - 6 && over[1] < floor) { line(0, over[1], right, over[1], SOFT, [4, 4]); tag(format(high - (over[1] - TOP) / (floor - TOP) * (high - low), unit), over[1], INK, CARD) }
    }
    const tone = c.close >= c.open ? "up" : "down", part = (name, v) => { const e = document.createElement("span"), b = document.createElement("b"); b.className = tone; b.textContent = v; e.append(name, " ", b); return e }, move = (c.close / c.open - 1) * 100;
    legend.replaceChildren(part("O", format(c.open, unit)), part("H", format(c.high, unit)), part("L", format(c.low, unit)), part("C", format(c.close, unit)), part("", `${move < 0 ? "−" : "+"}${Math.abs(move).toFixed(2)}%`), part("Vol", volume(c.volume)));
    canvas.setAttribute("aria-label", `Candles of the market cap. The last one closed at ${format(last.close, unit)}`);
  }
  const zoom = (by, at) => { const right = w - AXIS, before = (right - at) / wide; wide = Math.max(2.5, Math.min(44, wide * by)); if (bars.length > right / wide - 4) back += before - (right - at) / wide; else back = 0; draw() }, point = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] };
  canvas.addEventListener("wheel", e => { e.preventDefault(); const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY); if (sideways) { back -= e.deltaX / wide; draw() } else zoom(Math.exp(-e.deltaY * .0022), point(e)[0]) }, { passive: false });
  canvas.onpointerdown = e => { fingers.set(e.pointerId, point(e)); if (e.pointerType === "mouse") canvas.setPointerCapture(e.pointerId); over = point(e); draw() };
  canvas.onpointermove = e => {
    const now = point(e), was = fingers.get(e.pointerId); over = now;
    if (was) { if (fingers.size === 2) { const other = [...fingers].find(([id]) => id !== e.pointerId)[1], a = Math.abs(was[0] - other[0]), b = Math.abs(now[0] - other[0]); if (a > 12 && b > 12) zoom(b / a, (now[0] + other[0]) / 2); over = null } else if (bars.length > (w - AXIS) / wide - 4 || back !== 0) back += (now[0] - was[0]) / wide; fingers.set(e.pointerId, now) }
    draw();
  };
  const up = e => { fingers.delete(e.pointerId); if (e.pointerType !== "mouse") over = null; draw() }; canvas.onpointerup = canvas.onpointercancel = up; canvas.onpointerleave = e => { if (!fingers.has(e.pointerId)) { over = null; draw() } };
  canvas.onkeydown = e => { const k = { ArrowLeft: () => { back += 3 }, ArrowRight: () => { back -= 3 }, "+": () => { wide = Math.min(44, wide * 1.2) }, "=": () => { wide = Math.min(44, wide * 1.2) }, "-": () => { wide = Math.max(2.5, wide / 1.2) } }[e.key]; if (k) { e.preventDefault(); k(); draw() } }; canvas.ondblclick = () => { wide = 11; back = 0; draw() };
  new ResizeObserver(draw).observe(box); new MutationObserver(draw).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  const fit = () => { bars = group(all, step) };
  return { set(list) { const held = back > 0 ? bars.length : 0; all = list; fit(); if (held) back += bars.length - held; draw() }, every(seconds) { step = seconds; fit(); back = 0; draw() }, view: () => ({ bars: bars.length, wide, back }) };
}
