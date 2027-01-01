// What a wallet asks launch.ratsdk.fun about a coin: /c/<mint in hex> for its name, and /r/<mint in hex>.svg for its rat. build.py puts rat.js in front of this.
const HEX = /^\/(c|r)\/([0-9a-f]{64})(\.svg)?$/, SITE = "https://launch.ratsdk.fun", LETTERS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const to58 = bytes => { let n = 0n, s = ""; for (const b of bytes) n = n * 256n + BigInt(b); while (n) { s = LETTERS[Number(n % 58n)] + s; n /= 58n } for (const b of bytes) { if (b) break; s = "1" + s } return s };
/** The name and ticker inside a Token-2022 mint. */
export function nameIn(data) {
  const v = new DataView(data.buffer, data.byteOffset, data.length); let at = 166;
  while (at + 4 <= data.length) {
    const kind = v.getUint16(at, true), size = v.getUint16(at + 2, true); if (!kind) return null;
    if (kind === 19) { let p = at + 68; const next = () => { const n = v.getUint32(p, true), s = new TextDecoder().decode(data.slice(p + 4, p + 4 + n)); p += 4 + n; return s }; return { name: next(), symbol: next() } }
    at += 4 + size;
  }
  return null;
}
/** The name of a coin, null if there's no such coin, or undefined if Solana didn't answer. The free connection turns some requests away, so it asks a few times. */
async function look(mint) {
  for (let i = 0; i < 6; i++) {
    if (i) await new Promise(r => setTimeout(r, 250 * i));
    try {
      const r = await fetch("https://solana-rpc.publicnode.com", { method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "base64", commitment: "confirmed" }] }), signal: AbortSignal.timeout(3000) }), { result } = await r.json();
      if (result) return result.value?.owner === TOKEN_2022 ? nameIn(Uint8Array.from(atob(result.value.data[0]), c => c.charCodeAt(0))) : null;
    } catch {}
  }
}
export default {
  async fetch(request, env, context) {
    const url = new URL(request.url), m = url.pathname.match(HEX); if (!m) return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("no", { status: 405 });
    const mint = Uint8Array.from(m[2].match(/../g), h => parseInt(h, 16)), open = { "access-control-allow-origin": "*", "x-content-type-options": "nosniff" };
    if (m[1] === "r") return new Response(rat(mint, 512).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '), { headers: { ...open, "content-type": "image/svg+xml", "cache-control": "public, max-age=31536000, immutable", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });
    const key = new Request(SITE + "/c/" + m[2]), kept = await caches.default.match(key); if (kept) return kept;
    const at = to58(mint), found = await look(at); if (found === null) return Response.json({ error: "no such coin" }, { status: 404, headers: { ...open, "cache-control": "no-store" } });
    const image = `${SITE}/r/${m[2]}.svg`, answer = Response.json({ ...found, description: "A coin with its own rat, from launch.ratsdk.fun.", image, external_url: `${SITE}/#coin=${at}`, properties: { files: [{ uri: image, type: "image/svg+xml" }], category: "image" } }, { headers: { ...open, "cache-control": found ? "public, max-age=86400" : "no-store" } });
    // Without an answer it still gives the picture. The name is in the coin itself.
    if (found) context.waitUntil(caches.default.put(key, answer.clone())); return answer;
  },
};
