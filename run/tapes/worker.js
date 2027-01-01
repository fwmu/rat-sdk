// ratsdk.fun/run/tapes: keeps the runs that were put on Solana, so that they can still be watched when a public server has dropped its old transactions.
// What comes in is the player's own signed transaction. Its signature is checked here, and the page plays the run again and compares it with the score on Solana.
import { DurableObject } from "cloudflare:workers";
import { from58, from64, to58, to64, same, games } from "../../site/run/chain.js";
import { replay, seedOf } from "../../site/run/model.js";

const SITE = "https://ratsdk.fun", NETS = { mainnet: "4WrSHz9QJjU7SBFp5pNWeqaytuAEhBqB5t9WxzZ7F5bC", devnet: "G8WfeMc5nbmKZnNhMvAQBZZgxRypQBxKcbCsXd534fyQ" }, FIRST = 20_818, LONGEST = 1800, EACH = 40, A_DAY = 3000;
const answer = (status, body) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** The runs in a transaction, if the player really signed it: one signature, and it's from the one who ran. */
export async function signed(wire, on) {
  if (wire.length > 1232 || wire.length < 200 || wire[0] !== 1) return [];
  const message = wire.subarray(65), at = message[0] & 128 ? 1 : 0;
  if (message[at] !== 1) return [];
  const player = message.subarray(at + 4, at + 36);   // after the three counts and the number of keys
  const key = await crypto.subtle.importKey("raw", player, "Ed25519", false, ["verify"]);
  if (!await crypto.subtle.verify("Ed25519", key, wire.subarray(1, 65), message)) return [];
  return games(wire, from58(NETS[on])).filter(g => same(g.player, player)).map(g => ({ ...g, score: replay(seedOf(g.player, g.day), g.tape) })).filter(g => Number.isInteger(g.score) && g.score > 0);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get("origin"), store = env.TAPES.get(env.TAPES.idFromName("tapes"));
    if (url.pathname !== "/run/tapes" || origin && origin !== SITE) return answer(404, { error: "Nothing here." });
    if (request.method === "GET") {
      const on = url.searchParams.get("on"), player = url.searchParams.get("player"), score = Number(url.searchParams.get("score")), day = url.searchParams.get("day");
      if (!Object.hasOwn(NETS, on) || player?.length > 44 || from58(player ?? "")?.length !== 32 || !Number.isSafeInteger(score)) return answer(400, { error: "Ask for a player and a score." });
      const run = await store.find(on, player, score, day === null ? null : Number(day));
      return run ? answer(200, run) : answer(404, { error: "I don’t have that run." });
    }
    if (request.method !== "POST" || origin !== SITE) return answer(403, { error: "Only from the page." });
    try {
      const body = await request.text(); if (body.length > LONGEST) return answer(413, { error: "Too long." });
      const { on, transaction } = JSON.parse(body); if (!Object.hasOwn(NETS, on)) return answer(400, { error: "Which Solana?" });
      const latest = Math.floor(Date.now() / 864e5) + 1, runs = (await signed(from64(transaction), on)).filter(g => g.day >= FIRST && g.day <= latest);
      if (!runs.length) return answer(400, { error: "That isn’t a run its player signed." });
      for (const g of runs) if (!await store.keep(on, to58(g.player), g.day, g.score, to64(g.tape))) return answer(429, { error: "Too many today." });
      return answer(200, { kept: runs.length });
    } catch { return answer(400, { error: "I can’t read that." }) }
  },
};

export class Tapes extends DurableObject {
  constructor(state, env) {
    super(state, env); this.sql = state.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS tapes (net TEXT, player TEXT, day INTEGER, score INTEGER, tape TEXT, kept INTEGER, PRIMARY KEY (net, player, day, score)) WITHOUT ROWID; CREATE INDEX IF NOT EXISTS lately ON tapes (kept)");
  }
  find(on, player, score, day) {
    return this.sql.exec("SELECT day, tape FROM tapes WHERE net = ? AND player = ? AND score = ? AND (? IS NULL OR day = ?) LIMIT 1", on, player, score, day, day).toArray()[0] ?? null;
  }
  keep(on, player, day, score, tape) {
    const now = Date.now();
    if (this.sql.exec("SELECT 1 FROM tapes WHERE net = ? AND player = ? AND day = ? AND score = ?", on, player, day, score).toArray().length) return true;
    if (this.sql.exec("SELECT COUNT(*) AS n FROM tapes WHERE kept > ?", now - 864e5).one().n >= A_DAY) return false;
    this.sql.exec("INSERT INTO tapes VALUES (?, ?, ?, ?, ?, ?)", on, player, day, score, tape, now);
    // A player's best ones and newest ones stay
    this.sql.exec("DELETE FROM tapes WHERE net = ?1 AND player = ?2 AND (day, score) NOT IN (SELECT day, score FROM (SELECT day, score FROM tapes WHERE net = ?1 AND player = ?2 ORDER BY score DESC LIMIT ?3)) AND (day, score) NOT IN (SELECT day, score FROM (SELECT day, score FROM tapes WHERE net = ?1 AND player = ?2 ORDER BY day DESC, score DESC LIMIT ?3))", on, player, EACH / 2);
    return true;
  }
}
