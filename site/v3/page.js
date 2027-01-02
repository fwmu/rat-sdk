"use strict";
(async () => {
  const $ = (id) => document.getElementById(id), n = (x) => x.toLocaleString("en-US"), pct = (a, b) => Math.round(a / b * 100) + "%";
  const NAMES = {
    DcPSicnVHinGjScWvT3dARJcnw5q1pyUtdMSnf2hTGK8: "hopSOL", MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr: "Memo", TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: "Token",
    ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: "Associated Token", TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: "Token-2022", metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s: "Metaplex",
    SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf: "Squads", MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD: "Marinade", PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY: "Phoenix",
    whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca", CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: "Raydium", LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: "Meteora",
    KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD: "Kamino", JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: "Jupiter",
  };
  const stage = $("dots"), tip = $("tip");
  let d;
  try { const r = await fetch(stage.dataset.from); if (!r.ok) throw 0; d = await r.json(); } catch { $("sum").textContent = "The list didn’t load. Reload the page to try again."; return; }
  const all = d.list.map(([key, v, calls]) => ({ key, v, calls, name: NAMES[key] ?? key.slice(0, 4) + "…" + key.slice(-4) }));
  const now = all.filter((p) => p.v === 3), calls = all.reduce((s, p) => s + p.calls, 0), ours = now.reduce((s, p) => s + p.calls, 0);
  $("big").textContent = pct(now.length, all.length);
  $("sum").textContent = `${n(now.length)} of the ${n(all.length)} programs in ${d.blocks} recent blocks are on v3. They get ${pct(ours, calls)} of the calls.`;
  $("n3").textContent = n(now.length); $("n0").textContent = n(all.length - now.length);
  const day = new Date(d.read + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  $("when").textContent = `Read on ${day}, from slot ${n(d.first)} to ${n(d.last)}: ${n(d.transactions)} successful transactions, without votes. We left out ${d.skipped} programs that we couldn’t read.`;

  for (const p of all) {
    const a = p.el = document.createElement("a");
    a.href = `../fat/#${p.key}/inside`; if (p.v === 3) a.className = "now";
    a.setAttribute("aria-label", `${p.name}, v${p.v}, ${n(p.calls)} calls`);
    const show = () => {
      tip.replaceChildren(Object.assign(document.createElement("b"), { textContent: p.name }), `v${p.v} · ${n(p.calls)} call${p.calls === 1 ? "" : "s"}`); tip.hidden = false;
      const b = a.getBoundingClientRect(), s = stage.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      const top = b.top - s.top - h - 8;
      tip.style.left = Math.min(Math.max(0, b.left - s.left + b.width / 2 - w / 2), s.width - w) + "px"; tip.style.top = (b.top - h - 8 < 0 ? b.bottom - s.top + 8 : top) + "px";
    };
    a.addEventListener("pointerenter", show); a.addEventListener("focus", show);
    for (const e of ["pointerleave", "blur"]) a.addEventListener(e, () => { tip.hidden = true; });
    stage.append(a);
  }

  /** One dot for each program, the v3 ones first. */
  function rows(w) {
    const gap = w < 600 ? 15 : 24, r = gap * .36, cols = Math.floor(w / gap), left = (w - cols * gap) / 2;
    all.forEach((p, i) => Object.assign(p, { x: left + (i % cols + .5) * gap, y: (Math.floor(i / cols) + .5) * gap, r }));
    return Math.ceil(all.length / cols) * gap;
  }
  /** The area of a dot is the number of calls. bench/versions.mjs already worked out where each one goes. */
  function packed(w) {
    const { size: [wide, high], at } = d.packed, fit = Math.min(1, w / wide), left = (w - wide * fit) / 2;
    all.forEach((p, i) => Object.assign(p, { x: left + at[i][0] * fit, y: at[i][1] * fit, r: at[i][2] * fit }));
    return high * fit;
  }
  let sized = false, last = 0;
  function draw() {
    last = stage.clientWidth; tip.hidden = true;
    const h = (sized ? packed : rows)(last); stage.style.height = h + "px";
    for (const p of all) { p.el.style.width = p.el.style.height = p.r * 2 + "px"; p.el.textContent = sized && p.key in NAMES && p.r * 2 > p.name.length * 7.5 + 8 ? p.name : ""; p.el.style.transform = `translate(${p.x - p.r}px, ${p.y - p.r}px)`; }
    for (const [id, on] of [["one", !sized], ["size", sized]]) $(id).setAttribute("aria-pressed", on);
    $("how").textContent = sized ? "The bigger the dot, the more often it was called." : "Each dot is one program. Click it to look inside.";
  }
  $("one").onclick = () => { sized = false; draw(); }; $("size").onclick = () => { sized = true; draw(); };
  if (location.hash === "#calls") sized = true;
  draw(); requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.add("moves")));
  addEventListener("resize", () => { if (stage.clientWidth !== last) draw(); });
  $("all").hidden = false;
})();
