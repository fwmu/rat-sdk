"use strict";
(() => {
  const $ = (id) => document.getElementById(id), n = (x) => x.toLocaleString("en-US");
  const KNOWN = {
    hopSOL: "DcPSicnVHinGjScWvT3dARJcnw5q1pyUtdMSnf2hTGK8", Memo: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
    Token: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "Associated Token": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
    "Token-2022": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", Metaplex: "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s",
    Squads: "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf", Marinade: "MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD",
    Phoenix: "PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY", Orca: "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
    Raydium: "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK", Meteora: "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
    Kamino: "KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD", Jupiter: "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
  };
  const NAMES = [[5e3, "Whisker"], [25e3, "Skinny"], [8e4, "Fit"], [3e5, "Chunky"], [1e6, "Fat"], [18e5, "Very fat"], [Infinity, "Absolute unit"]];
  const call = (size) => NAMES.find(([most]) => size < most)[1];
  const fat = (size) => Math.min(1, Math.max(0, Math.log(size / 2000) / Math.log(1100))) ** 1.7;
  const short = (a) => a.slice(0, 4) + "…" + a.slice(-4);
  const nameOf = (a) => Object.keys(KNOWN).find((k) => KNOWN[k] === a);
  const sol = (l) => (l / 1e9).toLocaleString("en-US", { maximumFractionDigits: l < 1e8 ? 4 : 2 });
  let now = null, turn = 0;

  function facts(w) {
    const li = (...parts) => { const e = document.createElement("li"); e.append(...parts); return e; }, b = (t) => { const e = document.createElement("b"); e.textContent = t; return e; };
    const list = [li("It keeps ", b(sol(w.lamports) + " SOL"), w.devnet ? " locked up, in devnet SOL." : " locked up.")];
    const spare = w.room - w.size, times = w.size / 39360;
    if (spare > w.room * .02) list.push(li(b(Math.round(spare / w.room * 100) + "%"), " of its account is empty room to grow."));
    if (w.address !== KNOWN.hopSOL && times >= 1.5) list.push(li("That’s as heavy as ", b(n(times < 10 ? Math.round(times * 10) / 10 : Math.round(times))), " hopSOLs, which is written with rat-sdk."));
    if (w.fixed) list.push(li("Nobody can change it any more."));
    if (w.boss) {
      const key = document.createElement("a");
      key.href = `https://explorer.solana.com/address/${w.boss.key}${w.devnet ? "?cluster=devnet" : ""}`; key.textContent = short(w.boss.key);
      list.push(w.boss.signs ? li(b("One signature"), " from ", key, " can change it.") : li(b("Only a program"), " can sign to change it, like a multisig: ", key, "."));
    }
    return list;
  }
  function show(w) {
    now = w;
    $("oops").hidden = true; $("weight").hidden = false;
    $("who").textContent = (w.name ? w.name + ", " : "") + short(w.address) + (w.devnet ? ", on devnet" : "");
    $("size").replaceChildren(n(w.size), Object.assign(document.createElement("small"), { textContent: "bytes" }));
    $("name").textContent = call(w.size) + ".";
    $("facts").replaceChildren(...facts(w));
    $("inside").hidden = true; $("open").hidden = false;
    Scene.set(fat(w.size));
  }
  function fail(text) { now = null; $("inside").hidden = true; $("weight").hidden = true; $("oops").hidden = false; $("oops").textContent = text; Scene.set(.12); }

  async function weigh(text, quiet) {
    const mine = ++turn, address = Weigh.address(text);
    if (!address) { fail(text.trim() ? "That doesn’t look like a Solana address. It has 32 to 44 letters and numbers." : "Paste a program’s address first."); done(); return; }
    $("go").disabled = true; $("go").textContent = "Weighing";
    try {
      let devnet = false, [w] = await Weigh.weigh(Weigh.MAINNET, [address]);
      if (!w && mine === turn) { devnet = true; [w] = await Weigh.weigh(Weigh.DEVNET, [address]); }
      if (mine !== turn) return;
      if (!w) throw new Weigh.Oops("There’s nothing at that address, on mainnet or devnet.");
      if (w instanceof Error) throw w;
      show({ ...w, address, devnet, name: devnet ? undefined : nameOf(address) });
      if (!quiet) history.replaceState(null, "", "#" + address);
    } catch (e) {
      if (mine !== turn) return;
      fail(e instanceof Weigh.Oops ? e.message : "Something went wrong. Try again.");
    }
    done();
  }
  function done() { $("go").disabled = false; $("go").textContent = "Weigh it"; }

  $("form").onsubmit = (e) => { e.preventDefault(); $("where").blur(); weigh($("where").value); };
  const put = (address) => { $("where").value = address; weigh(address); };
  for (const b of document.querySelectorAll("[data-try]")) b.onclick = () => put(KNOWN[b.dataset.try]);

  const page = (w) => "https://ratsdk.fun/fat/#" + w.address;
  $("post").onclick = () => {
    if (!now) return;
    const text = `${now.name || "this solana program"} weighs ${n(now.size)} bytes. the rat says: ${call(now.size).toLowerCase()}`;
    open("https://x.com/intent/post?" + new URLSearchParams({ text, url: page(now) }), "_blank", "noopener");
  };
  const flash = (b, text) => { const was = b.dataset.text ||= b.textContent; b.textContent = text; clearTimeout(b.timer); b.timer = setTimeout(() => (b.textContent = was), 1500); };
  $("link").onclick = async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(page(now)); flash(b, "Copied"); } catch { flash(b, "Couldn’t copy"); } };

  // Downloads the whole program, so it waits for a click.
  const near = (x) => { const k = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1); return n(Math.round(x / k) * k); };
  async function open_() {
    const b = $("open"), w = now;
    if (!w || b.disabled) return;
    b.disabled = true; b.textContent = "Reading";
    try {
      const i = Inside.look(await Weigh.file(w.devnet ? Weigh.DEVNET : Weigh.MAINNET, w.address));
      if (w !== now) return;
      if (!i) throw new Weigh.Oops("This program uses a format that I can’t read yet.");
      $("sum").textContent = `${n(i.count)} instructions in ${n(i.bytes)} bytes. Before an Agave validator runs them, it translates them to about ${near(i.x86)} bytes of x86.`;
      const most = Math.max(...i.kinds.map((k) => k.x86)), t = (x) => Object.assign(document.createElement("span"), { textContent: x });
      $("made").replaceChildren(...i.kinds.filter((k) => k.count).sort((x, y) => y.x86 - x.x86).map((k) => {
        const li = document.createElement("li"), bar = document.createElement("span"), fill = document.createElement("i");
        fill.style.width = k.x86 / most * 100 + "%"; bar.append(fill); li.append(t(k.name), bar, t(n(k.count)), t(near(k.x86))); return li;
      }));
      $("inside").hidden = false; b.hidden = true;
      $("inside").scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } catch (e) { if (w === now) flash(b, e instanceof Weigh.Oops ? e.message : "Couldn’t read it"); if (!(e instanceof Weigh.Oops)) console.error(e); }
    finally { b.disabled = false; if (b.textContent === "Reading") b.textContent = "Look inside"; }
  }
  $("open").dataset.text = "Look inside";
  $("open").onclick = open_;

  // The picture is what the scale shows now, with the numbers next to it.
  function picture(w) {
    const c = document.createElement("canvas"), g = c.getContext("2d"), css = getComputedStyle(document.documentElement), color = (k) => css.getPropertyValue(k).trim();
    c.width = 1600; c.height = 900;
    g.fillStyle = color("--back"); g.fillRect(0, 0, 1600, 900);
    if (Scene.on) {
      Scene.draw(); const s = $("stage"), k = Math.min(860 / s.width, 800 / s.height);
      const t = document.createElement("canvas"), f = t.getContext("2d"); t.width = Math.round(s.width * k); t.height = Math.round(s.height * k);
      f.drawImage(s, 0, 0, t.width, t.height);
      const fade = f.createLinearGradient(0, t.height * .82, 0, t.height); fade.addColorStop(0, "#000"); fade.addColorStop(1, "transparent");
      f.globalCompositeOperation = "destination-in"; f.fillStyle = fade; f.fillRect(0, 0, t.width, t.height);
      g.drawImage(t, 1590 - t.width, 450 - t.height / 2); }
    const write = (text, y, size, ink, weight = 400) => { let px = size; do { g.font = `${weight} ${px}px system-ui, -apple-system, sans-serif`; px -= 2; } while (g.measureText(text).width > 700); g.fillStyle = ink; g.fillText(text, 90, y); };
    write(w.name || short(w.address), 290, 44, color("--soft"));
    write(n(w.size), 430, 138, color("--strong"), 600);
    write("bytes, " + sol(w.lamports) + (w.devnet ? " devnet SOL" : " SOL") + " locked up", 496, 38, color("--soft"));
    write(call(w.size) + ".", 600, 72, color("--red"), 600);
    write("ratsdk.fun/fat", 800, 36, color("--strong"), 600);
    return c;
  }
  $("save").onclick = (e) => {
    const b = e.currentTarget, w = now;
    if (!w) return;
    picture(w).toBlob((blob) => {
      if (!blob) { flash(b, "Couldn’t save"); return; }
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${w.name || short(w.address).replace("…", "-")}-weight.png` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); flash(b, "Saved");
    });
  };

  async function weighIn() {
    const names = Object.keys(KNOWN);
    const all = (await Weigh.weigh(Weigh.MAINNET, names.map((k) => KNOWN[k]))).map((w, i) => ({ name: names[i], w })).filter((r) => r.w && !(r.w instanceof Error)).sort((a, b) => a.w.size - b.w.size);
    if (all.length < 3) return;
    const most = all.at(-1).w.size;
    $("list").replaceChildren(...all.map(({ name, w }) => {
      const li = document.createElement("li"), b = document.createElement("button"), bar = document.createElement("span"), i = document.createElement("i"), t = (x) => Object.assign(document.createElement("span"), { textContent: x });
      if (name === "hopSOL") li.className = "ours";
      b.type = "button"; i.style.width = w.size / most * 100 + "%"; bar.append(i); b.append(t(name), bar, t(n(w.size)));
      b.onclick = () => { put(KNOWN[name]); scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
      li.append(b); return li;
    }));
    $("known").hidden = false;
  }
  window.Fat = { picture, facts, call, fat, get now() { return now; } };
  // The address is after a #, so it isn't sent to our server.
  function linked() { const asked = location.hash.slice(1, 200); if (asked) { $("where").value = asked; const inside = asked.endsWith("/inside"); weigh(asked, true).then(() => { if (inside) open_(); }); } }
  addEventListener("hashchange", linked);
  linked();
  weighIn().catch(() => {});
})();
