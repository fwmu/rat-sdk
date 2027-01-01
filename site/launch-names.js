// What a wallet asks launch.ratsdk.fun about a coin: /c/<mint in hex> for its name, /i/<mint in hex> for its picture, and /r/<mint in hex>.svg for its rat.
// A coin without a picture has its rat. build.py puts chain.js and rat.js in front of this.
const HEX = /^\/(c|r|i)\/([0-9a-f]{64})(\.svg)?$/, SITE = "https://launch.ratsdk.fun", TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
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
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", MOST = 400_000, MOST_GIF = 1_500_000, hex = b => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
/** What kind of picture these bytes are. Only kinds that can't hold a program. */
export function kindOf(b) {
  const starts = (at, ...want) => want.every((x, i) => b[at + i] === x);
  return starts(0, 137, 80, 78, 71, 13, 10, 26, 10) ? "image/png" : starts(0, 255, 216, 255) ? "image/jpeg" : starts(0, 82, 73, 70, 70) && starts(8, 87, 69, 66, 80) ? "image/webp" : starts(0, 71, 73, 70, 56) ? "image/gif" : null;
}
/** The mint and the picture's hash, from the signed transaction that makes a coin. Throws if it isn't one, or if nobody signed it. */
export async function pledge(bytes, program) {
  let p = 0; const byte = () => { if (p >= bytes.length) throw Error("short"); return bytes[p++] }, size = () => { let n = 0, s = 0, b; do { b = byte(); n |= (b & 127) << s; s += 7 } while (b & 128 && s < 21); return n }, take = n => { if (p + n > bytes.length) throw Error("short"); return bytes.slice(p, p += n) };
  const names = Array.from({ length: size() }, () => take(64)), message = bytes.slice(p); if (bytes[p] & 128) p++; p += 3;
  const keys = Array.from({ length: size() }, () => take(32)); take(32);
  const list = Array.from({ length: size() }, () => { const at = keys[byte()]; take(size()); return { at: at && to58(at), data: take(size()) } });
  const maker = keys[0], key = await crypto.subtle.importKey("raw", maker, "Ed25519", false, ["verify"]); if (!await crypto.subtle.verify("Ed25519", key, names[0], message)) throw Error("nobody signed it");
  const make = list.find(x => x.at === program && x.data[0] === 0 && x.data.length === 37), memo = list.filter(x => x.at === MEMO).map(x => new TextDecoder().decode(x.data).match(/^picture ([0-9a-f]{64})$/)?.[1]).find(Boolean); if (!make || !memo) throw Error("no coin or no picture");
  return { mint: hex(await own(from58(program), new TextEncoder().encode("mint"), maker, make.data.slice(1, 5))), memo };
}
let config = null;
const settings = async (env, url) => config ??= await (await env.ASSETS.fetch(new Request(new URL("/config.json", url)))).json();
/** Keeps a coin's picture. The body is the size of the transaction in two bytes, the transaction, and the picture. The first picture stays for good. */
async function keep(request, env, url, mint) {
  const no = (status, error) => Response.json({ error }, { status }); if (+request.headers.get("content-length") > MOST_GIF + 1300) return no(413, "That picture is too big.");
  const from = new Request(`${SITE}/count/${encodeURIComponent(request.headers.get("cf-connecting-ip") ?? "")}`), count = +(await (await caches.default.match(from))?.text() ?? 0); if (count >= 30) return no(429, "That’s a lot of pictures. Try again in an hour.");
  const body = new Uint8Array(await request.arrayBuffer()), size = body[0] | body[1] << 8, picture = body.slice(2 + size), type = kindOf(picture);
  if (!type) return no(415, "That file isn’t a picture."); if (picture.length > (type === "image/gif" ? MOST_GIF : MOST)) return no(413, "That picture is too big.");
  const { mainnet } = await settings(env, url), said = await pledge(body.slice(2, 2 + size), mainnet).catch(() => null);
  if (said?.mint !== mint || said.memo !== hex(new Uint8Array(await crypto.subtle.digest("SHA-256", picture)))) return no(403, "Only the coin’s maker can give it a picture.");
  await caches.default.put(from, new Response(String(count + 1), { headers: { "cache-control": "public, max-age=3600" } }));
  const old = await env.PICTURES.head(mint); if (old) return old.customMetadata?.sha === said.memo ? Response.json({ ok: true }) : no(409, "That coin has a picture already.");
  await env.PICTURES.put(mint, picture, { onlyIf: { etagDoesNotMatch: "*" }, httpMetadata: { contentType: type }, customMetadata: { sha: said.memo } });
  return (await env.PICTURES.head(mint))?.customMetadata?.sha === said.memo ? Response.json({ ok: true }) : no(409, "That coin has a picture already.");
}
export default {
  async fetch(request, env, context) {
    const url = new URL(request.url), m = url.pathname.match(HEX); if (!m) return env.ASSETS.fetch(request);
    if (m[1] === "i" && request.method === "POST") return keep(request, env, url, m[2]);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("no", { status: 405 });
    const mint = Uint8Array.from(m[2].match(/../g), h => parseInt(h, 16)), open = { "access-control-allow-origin": "*", "x-content-type-options": "nosniff" };
    if (m[1] === "r") return new Response(rat(mint, 512).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '), { headers: { ...open, "content-type": "image/svg+xml", "cache-control": "public, max-age=31536000, immutable", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });
    const hidden = (await settings(env, url)).hidden.includes(to58(mint));
    if (m[1] === "i") {
      const kept = hidden ? null : await env.PICTURES.get(m[2]); if (!kept) return new Response(null, { status: 204, headers: { ...open, "cache-control": "public, max-age=60" } });
      return new Response(kept.body, { headers: { ...open, "content-type": kept.httpMetadata.contentType, "cache-control": "public, max-age=86400", "content-security-policy": "default-src 'none'; sandbox" } });
    }
    const key = new Request(SITE + "/c/" + m[2]), kept = await caches.default.match(key); if (kept) return kept;
    const at = to58(mint), found = await look(at); if (found === null) return Response.json({ error: "no such coin" }, { status: 404, headers: { ...open, "cache-control": "no-store" } });
    const own = hidden ? null : await env.PICTURES.head(m[2]), image = own ? `${SITE}/i/${m[2]}` : `${SITE}/r/${m[2]}.svg`, type = own ? own.httpMetadata.contentType : "image/svg+xml", answer = Response.json({ ...found, description: "A coin with its own rat, from launch.ratsdk.fun.", image, external_url: `${SITE}/#coin=${at}`, properties: { files: [{ uri: image, type }], category: "image" } }, { headers: { ...open, "cache-control": found ? `public, max-age=${own ? 86400 : 300}` : "no-store" } });
    // Without an answer it still gives the picture. The name is in the coin itself.
    if (found) context.waitUntil(caches.default.put(key, answer.clone())); return answer;
  },
};
