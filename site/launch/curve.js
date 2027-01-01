// The same math as the program's rules.rt, so that the page knows a price before it asks Solana.
import { own, to58 } from "../run/chain.js";
import { number, text } from "../play/pocket.js";
export const START_SOL = 30_000_000_000n, START_TOKENS = 1_073_000_000_000_000n, END = 279_900_000_000_000n, LEAST = 1_000_000_000_000n, SUPPLY = 10n ** 15n;
/** What the curve raises before the coin becomes a pool: about 85 SOL. */
export const RAISE = START_SOL * START_TOKENS / END - START_SOL;
const fees = n => (n + 99n) / 100n * 2n;
export const cost = (c, amount) => { const n = amount * c.sol / (c.tokens - amount) + 1n; return n + fees(n) };
export const pays = (c, amount) => { const n = amount * c.sol / (c.tokens + amount), f = fees(n); return n > f ? n - f : 0n };
/** The most tokens that `lamports` buy, with the fees in it. */
export function tokensFor(c, lamports) {
  let low = 0n, high = c.tokens - (c.pool ? LEAST : END);
  while (low < high) { const middle = (low + high + 1n) / 2n; if (cost(c, middle) <= lamports) low = middle; else high = middle - 1n }
  return low;
}
/** What a billion tokens cost, in lamports. */
export const cap = c => Number(c.sol * SUPPLY / c.tokens);
export const sold = c => c.pool ? 1 : Number(START_TOKENS - c.tokens) / Number(START_TOKENS - END);
export const SIZE = 4123, BRIEF = 279, MINUTES = 2199;
const PRICES = 24, CANDLES = 96, UNIT = 100_000;
/** Reads a coin. Its first `BRIEF` bytes are enough for the board, its first `MINUTES` also hold the one-minute candles, and the longer ones come last. */
export function read({ at, data }) {
  const v = new DataView(data.buffer, data.byteOffset, data.length), word = (a, b) => new TextDecoder().decode(data.slice(a, b)).replace(/\0+$/, ""), n = i => v.getBigUint64(i, true), u = i => v.getUint32(i, true);
  if (data.length < BRIEF || data[0] !== 1) return null;
  const c = { at, maker: data.slice(1, 33), mint: data.slice(33, 65), vault: data.slice(65, 97), number: u(97), pool: data[102] === 1, name: word(103, 127), ticker: word(127, 135), made: Number(n(135)), sol: n(143), tokens: n(151), fees: n(159), trades: u(175) };
  if (!/^[A-Za-z0-9 ]{1,24}$/.test(c.name) || !/^[A-Z0-9]{1,8}$/.test(c.ticker)) return null;
  const from = Math.max(0, c.trades - PRICES + 1);
  c.prices = Array.from({ length: c.trades - from + 1 }, (_, i) => u(179 + 4 * ((from + i) % PRICES)) * UNIT);
  if (data.length >= MINUTES) { const get = from => i => { const p = from + 20 * i; return [u(p), u(p + 4), u(p + 8), u(p + 12), u(p + 16)] }; c.candles = candles(u(275), get(279)); if (data.length === SIZE) c.long = candles(u(2199), get(2203)) }
  return c;
}
/** One candle for each minute that had a trade, or for each quarter of an hour: { time, open, high, low, close, volume }, in seconds and lamports. */
function candles(last, get) {
  const first = Math.max(0, last - CANDLES + 1), out = []; let open = null;
  for (let i = first; i <= last; i++) {
    const [minute, high, low, close, volume] = get(i % CANDLES);
    // The oldest one kept opens where one that is gone closed, so nobody knows where that was.
    if (open !== null || first === 0) out.push({ time: minute * 60, open: (open ?? close) * UNIT, high: high * UNIT, low: low * UNIT, close: close * UNIT, volume: volume * 1000 });
    open = close;
  }
  // The first one holds the price that the coin started at, which its first trade may already have moved.
  if (first === 0 && out.length) out[0].open = Math.round(Number(START_SOL * SUPPLY / START_TOKENS) / UNIT - .5) * UNIT;
  return out;
}
/** Where coin `n` lives. */
export const place = (program, n) => own(program, text("coin"), Uint8Array.from(number(n, 4)));
export const board = program => own(program, text("board")).then(to58);
