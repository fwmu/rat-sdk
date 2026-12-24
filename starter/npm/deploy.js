// Puts a built program on devnet through Draft (https://0tx.io/draft), which lends the SOL for it.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const PROGRAMS = "https://0tx.io/draft/v1/programs";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function call(url, options = {}) {
  const response = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(60_000) });
  const text = await response.text();
  let body = {};
  try { body = JSON.parse(text); } catch {}
  if (!response.ok) {
    const why = body.message ?? body.error?.message ?? body.error ?? text.slice(0, 200);
    throw new Error(`Draft said no (${response.status}): ${typeof why === "string" ? why : JSON.stringify(why)}`);
  }
  return body;
}

/** The only program in target/deploy. */
function built() {
  const folder = "target/deploy";
  const found = existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith(".so")) : [];
  if (found.length === 1) return join(folder, found[0]);
  throw new Error(found.length ? `Say which one: npx rat-sdk deploy ${folder}/${found[0]}` : `There is no program in ${folder}. Run npm run build first.`);
}

/** Deploys `path`, or the program in target/deploy, and gives back its address. Run it again to update the same address. */
export async function deploy(path = built(), { say = console.log, pause = 3000 } = {}) {
  const program = readFileSync(path);
  const elf = program.length > 52 && program.readUInt32BE(0) === 0x7f454c46;
  if (!elf || program.readUInt32LE(48) < 3) throw new Error(`${path} is not an SBPF v3 program. Build it with --arch v3.`);

  // The lease has a secret in it. It stays next to the program in target, which git ignores.
  const file = join(dirname(path), "draft.json");
  let lease = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
  if (lease && (Date.parse(lease.expires_at) < Date.now() || program.length > lease.max_bytes)) lease = undefined;
  if (lease) {
    const { status } = await call(`${PROGRAMS}/${lease.id}`);
    if (status === "closing" || status === "closed") lease = undefined;
  }
  if (!lease) {
    const { id, program_id, lease_secret, max_bytes, expires_at } = await call(PROGRAMS, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "rat-sdk" },
      body: JSON.stringify({ max_bytes: Math.max(65_536, program.length * 2) }),
    });
    if (!/^drf_\w+$/.test(id) || !program_id || !lease_secret) throw new Error("Draft gave an answer this doesn't understand.");
    lease = { id, program_id, lease_secret, max_bytes, expires_at };
    writeFileSync(file, JSON.stringify(lease, null, 2), { mode: 0o600 });
  }

  const sha256 = createHash("sha256").update(program).digest("hex");
  say(`Sending ${program.length.toLocaleString("en")} bytes to devnet...`);
  await call(`${PROGRAMS}/${lease.id}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${lease.lease_secret}`, "content-type": "application/octet-stream", "x-expected-sha256": sha256 },
    body: program,
  });
  for (let tries = 0; ; tries++) {
    const now = await call(`${PROGRAMS}/${lease.id}`);
    if (now.status === "failed") throw new Error(`The deploy failed: ${typeof now.error === "string" ? now.error : JSON.stringify(now.error)}`);
    if (now.status === "deployed" && now.binary_sha256 === sha256) {
      if (now.expires_at) lease.expires_at = now.expires_at;
      break;
    }
    if (tries === 60) throw new Error("It is taking too long. Run this again in a minute.");
    await wait(pause);
  }
  return { address: lease.program_id, expires: new Date(lease.expires_at), page: `https://0tx.io/draft/p/${lease.program_id}` };
}
