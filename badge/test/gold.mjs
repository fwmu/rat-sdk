import { readFileSync, writeFileSync } from "node:fs";
const R = await import("../../site/seen/read.js"), W = {};
const real = JSON.parse(readFileSync("../../site/seen/real.json")); let out = "return {\n", gold = [];
const flat = (l) => [l.say, l.from, l.to, l.mint, l.more, !!l.care, !!l.unknown].map((x) => String(x ?? "")).join("|").replaceAll("’", "'").replaceAll("“",'"').replaceAll("”",'"');
for (const [at, a] of Object.entries(real)) {
  const d = new Uint8Array(Buffer.from(a.data, "base64")), r = R.read(d);
  gold.push([at, r.kind, r.multisig, r.number, r.status ?? "", (r.yes ?? []).join(","), (r.no ?? []).join(",")].join("|"));
  const all = r.kind === "transfers" ? r.keys.map((k) => k.at) : [];
  for (const t of r.tables ?? []) for (const i of t.writes) all.push(`W${t.at}:${i}`);
  for (const t of r.tables ?? []) for (const i of t.reads) all.push(`R${t.at}:${i}`);
  for (const l of r.kind === "settings" ? r.lines : r.kind === "transfers" ? R.explain(r, all) : []) gold.push("  " + flat(l));
  out += `{"${at}","${a.data}","${r.multisig}","${r.number}","${a.kind}"},\n`;
}
writeFileSync("real.lua", out + "}\n"); writeFileSync("gold.txt", gold.join("\n") + "\n"); console.log(gold.length, "lines");
