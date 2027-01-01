// The latest trades of a coin, read out of Solana's own transactions. Each one is only ever read once.
import { from58 } from "../run/chain.js";
import { later as rpc, pause } from "../play/pocket.js";
const known = new Map(); let rent = null;
function read(tx, coin, program, platform) {
  if (!tx || tx.meta.err) return [];
  const { accountKeys, instructions } = tx.transaction.message, more = tx.meta.loadedAddresses, keys = [...accountKeys, ...more?.writable ?? [], ...more?.readonly ?? []], i = keys.indexOf(coin), fees = keys.indexOf(platform), out = []; if (i < 0) return out;
  let moved = tx.meta.postBalances[i] - tx.meta.preBalances[i];
  // The launchpad’s fees left again in the same transaction.
  if (fees > 0) moved += tx.meta.postBalances[fees] - tx.meta.preBalances[fees];
  for (const x of instructions) {
    if (keys[x.programIdIndex] !== program) continue; const d = from58(x.data); if (d[0] === 0) { moved -= rent; continue }
    if (d[0] === 1 || d[0] === 2) out.push({ buy: d[0] === 1, tokens: new DataView(d.buffer, d.byteOffset).getBigUint64(1, true), sol: Math.abs(moved), who: keys[x.accounts[0]], time: tx.blockTime });
  }
  return out;
}
/** Gives `show` the list each time that it gets longer. */
export async function trades(coin, program, platform, show, still) {
  rent ??= await rpc("getMinimumBalanceForRentExemption", 4123);
  const ids = (await rpc("getSignaturesForAddress", coin, { limit: 14, commitment: "confirmed" })).filter(s => !s.err).map(s => s.signature), list = () => ids.flatMap(id => (known.get(id) ?? []).map(t => ({ ...t, id })));
  if (ids.every(id => known.has(id))) return show(list(), true);
  for (const id of ids) {
    if (known.has(id)) continue; if (!still()) return;
    const tx = await rpc("getTransaction", id, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 0 }); if (!tx) continue;
    known.set(id, read(tx, coin, program, platform)); if (!still()) return; show(list(), false); await pause(220);
  }
  show(list(), true);
}
