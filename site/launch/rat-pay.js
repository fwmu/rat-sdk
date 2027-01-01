// Paying with RAT: Jupiter turns it into SOL in the same transaction that buys the coin, so either both happen or neither does.
import { from58, from64, to58 } from "../run/chain.js";
import { R, W, account, rpc } from "../play/pocket.js";
export const RAT = "3dCmpCZN7SZPenzih9JaR7x5kHJ8Qkmhndrm6zxYpump";
const SOL = "So11111111111111111111111111111111111111112", API = "https://lite-api.jup.ag/swap/v1", TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
// A swap needs these programs and no others. Anything else in Jupiter's answer stops it.
const FINE = new Set(["JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", TOKEN_2022, "11111111111111111111111111111111"]);
/** How many RAT a wallet has, in millionths. */
export const ratsOf = async at => (await rpc("getTokenAccountsByOwner", at, { mint: RAT }, { encoding: "base64", commitment: "confirmed" })).value.reduce((n, a) => n + new DataView(from64(a.account.data[0]).buffer).getBigUint64(64, true), 0n);
/** What `amount` RAT are worth: { out, least, raw }, in lamports. `least` is what it gives even if the price falls by 1.5 percent. */
export async function quote(amount) {
  const r = await fetch(`${API}/quote?inputMint=${RAT}&outputMint=${SOL}&amount=${amount}&slippageBps=150&maxAccounts=26&restrictIntermediateTokens=true`), raw = await r.json().catch(() => null);
  if (!r.ok || !raw?.outAmount || raw.inputMint !== RAT || raw.outputMint !== SOL || raw.inAmount !== String(amount)) throw Error("No price for RAT right now. Try again in a moment.");
  return { out: BigInt(raw.outAmount), least: BigInt(raw.otherAmountThreshold), raw };
}
const change = i => { if (!FINE.has(i.programId)) throw Error("That swap looked wrong, so nothing was sent."); return { program: from58(i.programId), accounts: i.accounts.map(a => { const key = from58(a.pubkey); return a.isWritable ? W(key) : R(key) }), data: [...from64(i.data)] } };
/** The instructions that swap it for SOL, and the tables that make the transaction short enough. */
export async function swap(k, q) {
  const r = await fetch(`${API}/swap-instructions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quoteResponse: q.raw, userPublicKey: k.at, wrapAndUnwrapSol: true }) }), a = await r.json().catch(() => null);
  if (!r.ok || !a?.swapInstruction) throw Error("Jupiter couldn’t make that swap. Try again in a moment.");
  const list = [...a.setupInstructions, a.swapInstruction, a.cleanupInstruction].filter(Boolean); if (list.some(i => i.accounts.some(x => x.isSigner && x.pubkey !== k.at))) throw Error("That swap looked wrong, so nothing was sent.");
  const tables = await Promise.all(a.addressLookupTableAddresses.map(async at => { const t = await account(at); if (!t) throw Error("Solana didn’t answer. Try again."); return { key: from58(at), has: Array.from({ length: (t.data.length - 56) / 32 }, (_, i) => to58(t.data.slice(56 + 32 * i, 88 + 32 * i))) } }));
  return { list: list.map(change), tables };
}
