// A coin's own picture: it makes one square and small in the browser, and hands it to the site with the transaction that makes the coin.
import { to58 } from "../run/chain.js";
export const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", hex = b => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
const SIDE = 512, MOST = 400_000, MOST_GIF = 1_500_000, blob = (c, type, q) => new Promise(r => c.toBlob(r, type, q)), nope = Error("That file isn’t a picture I can open. Try a JPG, PNG, WebP or GIF.");
/** Turns a file into { bytes, sha, url }. A GIF stays as it is, so that it keeps moving. Anything else becomes a square, without the place and camera that a photo can carry. */
export async function open(file) {
  let out = file; const gif = file.type === "image/gif"; if (gif && file.size > MOST_GIF) throw Error("That GIF is too big. Up to 1.5 MB works.");
  const image = await createImageBitmap(file).catch(() => { throw nope });
  if (!gif) {
    const c = Object.assign(document.createElement("canvas"), { width: SIDE, height: SIDE }), x = c.getContext("2d"), n = Math.min(image.width, image.height); x.imageSmoothingQuality = "high";
    x.drawImage(image, (image.width - n) / 2, (image.height - n) / 2, n, n, 0, 0, SIDE, SIDE); out = await blob(c, "image/webp", .88); if (out.type !== "image/webp") out = await blob(c, "image/png");
    if (out.size > MOST) { x.globalCompositeOperation = "destination-over"; x.fillStyle = "#fff"; x.fillRect(0, 0, SIDE, SIDE); out = await blob(c, "image/jpeg", .85) }
  }
  image.close(); const bytes = new Uint8Array(await out.arrayBuffer());
  return { bytes, sha: hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))), url: URL.createObjectURL(out) };
}
/** Hands it over. The signature on the transaction shows that it comes from the coin's maker. */
export async function give(mint, signed, { bytes }) {
  const body = Uint8Array.from([signed.length & 255, signed.length >> 8, ...signed, ...bytes]);
  for (let i = 0; ; i++) {
    const r = await fetch(`/i/${hex(mint)}`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body }).catch(() => null); if (r?.ok) return;
    if (i === 2 || r && r.status < 500) throw Error((await r?.json().catch(() => null))?.error ?? "Your picture didn’t upload. Try again.");
    await new Promise(t => setTimeout(t, 600 * (i + 1)));
  }
}
const bare = new Set();
/** Puts the coin's own picture over its rat, if it has one. */
export function over(box, mint) {
  const at = to58(mint); if (bare.has(at)) return box;
  const i = Object.assign(new Image(), { className: "pic", alt: "", decoding: "async" }); i.onload = () => box.classList.add("has"); i.onerror = () => { bare.add(at); i.remove() }; i.src = `/i/${hex(mint)}`; box.append(i); return box;
}
