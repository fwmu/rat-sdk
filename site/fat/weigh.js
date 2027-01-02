// Reads how big a Solana program is, straight from the chain. It sends the address to a public
// server (an RPC) and nothing else, and it can't change anything.
(() => {
  "use strict";
  const LOADERS = {
    BPFLoaderUpgradeab1e11111111111111111111111: "upgradeable",
    BPFLoader2111111111111111111111111111111111: "fixed",
    BPFLoader1111111111111111111111111111111111: "fixed",
    LoaderV411111111111111111111111111111111111: "v4",
    NativeLoader1111111111111111111111111111111: "native",
  };
  // What comes before the program itself in the account that holds it.
  const HEAD = { upgradeable: 45, fixed: 0, v4: 48 };
  const ABC = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  function base58(bytes) {
    let n = 0n, text = "";
    for (const b of bytes) n = n * 256n + BigInt(b);
    for (; n; n /= 58n) text = ABC[Number(n % 58n)] + text;
    for (const b of bytes) { if (b) break; text = "1" + text; }
    return text;
  }
  /** The address in a text or a link, or null. */
  function address(text) {
    for (const word of text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) || []) {
      let n = 0n, ones = 0;
      for (const c of word) n = n * 58n + BigInt(ABC.indexOf(c));
      while (word[ones] === "1") ones++;
      if (ones + Math.ceil(n.toString(2).length / 8) * (n ? 1 : 0) === 32) return word;
    }
    return null;
  }
  const P = 2n ** 255n - 19n, mod = (x) => ((x % P) + P) % P;
  function pow(b, e) { let r = 1n; for (b = mod(b); e; e >>= 1n) { if (e & 1n) r = r * b % P; b = b * b % P; } return r; }
  const D = mod(-121665n * pow(121666n, P - 2n));
  /** Whether an address is a point on ed25519, so that a private key can sign for it. Solana makes sure that a program's own addresses aren't. */
  function onCurve(bytes) {
    let y = 0n;
    for (let i = 31; i >= 0; i--) y = y * 256n + BigInt(i === 31 ? bytes[i] & 127 : bytes[i]);
    y = mod(y);
    const x2 = mod((y * y - 1n) * pow(D * y * y + 1n, P - 2n));
    return x2 === 0n || pow(x2, (P - 1n) / 2n) === 1n;
  }
  /** How long the ELF file is that starts here. The account that holds it is often longer. */
  function elfLength(b) {
    if (b.length < 64 || b[0] !== 0x7f || b[1] !== 0x45 || b[2] !== 0x4c || b[3] !== 0x46 || b[4] !== 2) return null;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u64 = (at) => Number(v.getBigUint64(at, true)), u16 = (at) => v.getUint16(at, true);
    const heads = u64(32), sections = u64(40);
    let end = Math.max(64, sections ? sections + u16(58) * u16(60) : 0);
    for (let i = 0; i < u16(56); i++) {
      const at = heads + i * u16(54);
      if (at + 56 > b.length) return null;
      end = Math.max(end, at + 56, u64(at + 8) + u64(at + 32));
    }
    return end;
  }

  class Oops extends Error {}
  async function rpc(url, method, params, most = 12000) {
    for (let i = 0; ; i++) {
      let wait = "The network didn’t answer. Try again in a moment.";
      try {
        const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(most) });
        if (r.ok) { const j = await r.json(); if (j.result) return j.result.value; }
        if (r.status === 429) wait = "Too many weigh-ins at once. Try again in a minute.";
      } catch {}
      if (i === 2) throw new Oops(wait);
      await new Promise((go) => setTimeout(go, 500 * 2 ** i));
    }
  }
  const bytes = (a) => Uint8Array.from(atob(a.data[0]), (c) => c.charCodeAt(0));
  // The free server takes ten addresses at a time.
  async function read(url, keys) {
    const parts = [];
    for (let i = 0; i < keys.length; i += 10) parts.push(rpc(url, "getMultipleAccounts", [keys.slice(i, i + 10), { encoding: "base64", commitment: "confirmed", dataSlice: { offset: 0, length: 1024 } }]));
    return (await Promise.all(parts)).flat();
  }
  const holder = (d) => base58(d.subarray(4, 36));

  function measure(kind, a) {
    const d = bytes(a), size = elfLength(d.subarray(HEAD[kind])), room = a.space - HEAD[kind];
    if (size === null || size > room) throw new Oops("This account holds something, but not a program that I can read.");
    let fixed = kind === "fixed";
    if (kind === "upgradeable") fixed = d[12] === 0;
    if (kind === "v4") fixed = new DataView(d.buffer).getBigUint64(40, true) === 2n;
    // Who can put other code there: an ordinary key, or an address that only a program can sign for.
    const boss = kind === "upgradeable" && !fixed ? d.subarray(13, 45) : null;
    return { size, room, lamports: a.lamports, fixed, boss: boss && { key: base58(boss), signs: onCurve(boss) } };
  }
  /** What each address holds: `{size, room, lamports, fixed, boss}` or an `Oops` that says why not. */
  async function weigh(url, keys) {
    const first = await read(url, keys), out = keys.map(() => null), later = [];
    first.forEach((a, i) => {
      if (!a) return;
      const kind = LOADERS[a.owner];
      try {
        if (kind === "native") throw new Oops("This one is built into Solana itself, so it has no weight.");
        if (!kind) throw new Oops(a.owner === "11111111111111111111111111111111" ? "That’s a wallet, not a program." : "That’s an account that a program owns, not a program. Paste the program’s address.");
        if (kind !== "upgradeable") { out[i] = measure(kind, a); return; }
        const d = bytes(a), tag = d[0];
        if (tag === 3) out[i] = measure(kind, a);
        else if (tag === 2) later.push([i, holder(d)]);
        else throw new Oops("That’s a program that was never finished being uploaded.");
      } catch (e) { if (!(e instanceof Oops)) throw e; out[i] = e; }
    });
    if (later.length) {
      const found = await read(url, later.map((l) => l[1]));
      later.forEach(([i], n) => {
        try { if (!found[n]) throw new Oops("This program was closed. Nothing is left to weigh."); out[i] = measure("upgradeable", found[n]); } catch (e) { if (!(e instanceof Oops)) throw e; out[i] = e; }
      });
    }
    return out;
  }
  /** The whole program: the ELF file, without the room after it. */
  async function file(url, key) {
    const get = async (k) => rpc(url, "getAccountInfo", [k, { encoding: "base64", commitment: "confirmed" }], 60000);
    let a = await get(key), kind = a && LOADERS[a.owner];
    if (kind === "upgradeable" && bytes(a)[0] === 2) a = await get(holder(bytes(a)));
    if (!a || !(kind in HEAD)) throw new Oops("I can’t read this program’s code.");
    const d = bytes(a).subarray(HEAD[kind]), size = elfLength(d);
    if (size === null || size > d.length) throw new Oops("I can’t read this program’s code.");
    return d.slice(0, size);
  }
  const api = { address, base58, onCurve, elfLength, weigh, file, Oops, MAINNET: "https://solana-rpc.publicnode.com", DEVNET: "https://api.devnet.solana.com" };
  globalThis.Weigh = api;
})();
