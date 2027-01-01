// For a step that we can't read ourselves: many programs have a description on chain (an IDL, where Anchor keeps it) with the names
// of what they can do. We look the step up in it. Who wrote that text and whether it's true we can't check, so the page says that.
import { from58, own, to58 } from "../run/chain.js";

const text = (s) => new TextEncoder().encode(s), hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (...p) => new Uint8Array(await crypto.subtle.digest("SHA-256", Uint8Array.from(p.flatMap((x) => [...x]))));
const MOST = 4_000_000, plain = (s) => typeof s === "string" && /^[A-Za-z0-9_]{1,60}$/.test(s) ? s : null;
const snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2").toLowerCase();

/** Where Anchor keeps the description of a program. */
export const placeOf = async (program) => to58(await sha(await own(from58(program)), text("anchor:idl"), from58(program)));

/** The description in an account, or null. */
export async function open(data) {
  try {
    const size = new DataView(data.buffer, data.byteOffset).getUint32(40, true); if (!size || 44 + size > data.length) return null;
    const from = new Blob([data.slice(44, 44 + size)]).stream().pipeThrough(new DecompressionStream("deflate")).getReader(), parts = []; let all = 0;
    for (;;) { const { done, value } = await from.read(); if (done) break; all += value.length; if (all > MOST) { await from.cancel(); return null } parts.push(value) }
    const idl = JSON.parse(await new Blob(parts).text()); return Array.isArray(idl?.instructions) ? idl : null;
  } catch { return null }
}

const SIZES = { u8: 1, u16: 2, u32: 4, u64: 8, u128: 16, i8: 1, i16: 2, i32: 4, i64: 8, i128: 16 };
/** The name of a step, and its plain values up to the first that isn't plain. Null if the description doesn't have it. */
export async function look(idl, data) {
  if (data.length < 8) return null;
  const start = hex(data.subarray(0, 8)); let found = null;
  for (const i of idl.instructions) {
    if (!plain(i?.name)) continue;
    const own = Array.isArray(i.discriminator) ? hex(Uint8Array.from(i.discriminator)) : hex((await sha(text(`global:${snake(i.name)}`))).subarray(0, 8));
    if (own !== start) continue; if (found) return null; found = i;   // two steps with the same start: we can't tell which
  }
  if (!found) return null;
  const values = []; let at = 8, whole = true;
  for (const a of Array.isArray(found.args) ? found.args : []) {
    const name = plain(a?.name), type = a?.type, n = SIZES[type] ?? (type === "bool" ? 1 : type === "pubkey" || type === "publicKey" ? 32 : 0);
    if (!name || !n || at + n > data.length) { whole = false; break }
    const b = data.subarray(at, at + n); at += n;
    if (type === "bool") { if (b[0] > 1) { whole = false; break } values.push([name, b[0] ? "yes" : "no"]); continue }
    if (n === 32) { values.push([name, to58(b)]); continue }
    let v = 0n; b.forEach((x, i) => v |= BigInt(x) << BigInt(8 * i)); values.push([name, String(type[0] === "i" ? BigInt.asIntN(8 * n, v) : v)]);
  }
  if (whole && at !== data.length) whole = false;
  return { program: plain(idl.metadata?.name ?? idl.name), name: snake(found.name).replaceAll("_", " "), values, whole };
}

/** Adds the names to the steps that we can't read. `get` gives the bytes of accounts that belong to a program. They stay unknown. */
export async function named(lines, steps, get) {
  const programs = [...new Set(lines.filter((s) => s.unknown && s.to).map((s) => s.to))].slice(0, 10); if (!programs.length) return lines;
  try {
    const places = await Promise.all(programs.map(placeOf)), got = await get(places, programs), book = {};
    await Promise.all(programs.map(async (p, i) => { book[p] = got[i] && await open(got[i]) }));
    return await Promise.all(lines.map(async (s, i) => {
      const w = s.unknown && book[s.to] ? await look(book[s.to], steps[i].data).catch(() => null) : null;
      return w ? { ...s, named: true, say: `Call ${w.program ?? "a program"}: ${w.name}`, values: w.values, more: `The name${w.values.length ? "s come" : " comes"} from the description published for this program. We can’t check that it’s true.${w.values.some(([, v]) => /^-?\d+$/.test(v)) ? " Numbers are raw, without a decimal point." : ""}${w.whole ? "" : " There is more in it than we can show."}` } : s;
    }));
  } catch { return lines }
}
