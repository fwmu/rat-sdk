// Runs the deploy command against a pretend Draft, so it needs no network.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { deploy } from "./npm/deploy.js";

const quiet = { say() {}, pause: 0 };

function elf(version, extra = 0) {
  const bytes = Buffer.alloc(64 + extra);
  bytes.write("\x7fELF", "latin1");
  bytes.writeUInt32LE(version, 48);
  return bytes;
}

function setUp(program) {
  const path = join(mkdtempSync(join(tmpdir(), "rat-")), "a.so");
  writeFileSync(path, program);
  const draft = { calls: [], made: 0, status: "ready", end: "deployed", sha: "", refuse: undefined };
  globalThis.fetch = async (url, { method = "GET", headers = {}, body } = {}) => {
    draft.calls.push({ url, method, headers });
    if (draft.refuse) return new Response(JSON.stringify({ message: draft.refuse }), { status: 429 });
    const expires_at = new Date(Date.now() + 1e8).toISOString();
    if (method === "POST") {
      draft.made++;
      draft.status = "ready";
      return Response.json({ id: `drf_${draft.made}`, program_id: `Program${draft.made}`, lease_secret: "secret", max_bytes: JSON.parse(body).max_bytes, expires_at }, { status: 201 });
    }
    if (method === "PUT") {
      draft.sha = createHash("sha256").update(body).digest("hex");
      draft.status = "deploying";
      return Response.json({}, { status: 202 });
    }
    const now = { status: draft.status, binary_sha256: draft.sha, expires_at, error: "bad program" };
    if (draft.status === "deploying") draft.status = draft.end;
    return Response.json(now);
  };
  return { path, draft };
}

test("deploys, then updates the same address", async () => {
  const { path, draft } = setUp(elf(3));
  assert.equal((await deploy(path, quiet)).address, "Program1");
  const put = draft.calls.find((c) => c.method === "PUT");
  assert.equal(put.headers.authorization, "Bearer secret");
  assert.equal(put.headers["x-expected-sha256"], draft.sha);
  assert.equal(statSync(join(path, "../draft.json")).mode & 0o777, 0o600);
  writeFileSync(path, elf(3, 8));
  assert.equal((await deploy(path, quiet)).address, "Program1");
  assert.equal(draft.made, 1);
});

test("asks for a new address when the old one is closed, expired or too small", async () => {
  const { path, draft } = setUp(elf(3));
  await deploy(path, quiet);
  draft.status = "closed";
  assert.equal((await deploy(path, quiet)).address, "Program2");
  const file = join(path, "../draft.json");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file)), expires_at: "2020-01-01" }));
  assert.equal((await deploy(path, quiet)).address, "Program3");
  writeFileSync(path, elf(3, 70_000));
  assert.equal((await deploy(path, quiet)).address, "Program4");
});

test("says what went wrong", async () => {
  const { path, draft } = setUp(elf(0));
  await assert.rejects(deploy(path, quiet), /not an SBPF v3 program/);
  assert.equal(draft.calls.length, 0);
  writeFileSync(path, elf(3));
  draft.refuse = "try tomorrow";
  await assert.rejects(deploy(path, quiet), /Draft said no \(429\): try tomorrow/);
  draft.refuse = undefined;
  draft.end = "failed";
  await assert.rejects(deploy(path, quiet), /The deploy failed: bad program/);
});
