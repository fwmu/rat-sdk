#!/usr/bin/env node
import { cpSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { client, made } from "./client.js";
import { deploy } from "./deploy.js";

if (process.argv[2] === "client" && process.argv.length > 3) {
  const [from, to] = process.argv.slice(3);
  try {
    if (process.argv.length !== 5) throw new Error("Usage: npx rat-sdk client src/lib.rt client.ts");
    const text = client(readFileSync(from, "utf8"));
    if (existsSync(to) && !made(readFileSync(to, "utf8"))) throw new Error(`${to} already exists, and this didn't make it.`);
    writeFileSync(to, text);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log(`Wrote ${to}.`);
  process.exit();
}

if (process.argv[2] === "deploy" && process.argv.length < 5) {
  try {
    const { address, expires, page } = await deploy(process.argv[3]);
    console.log(`It's live on devnet until ${expires.toDateString()}.\n\n  ${address}\n  ${page}\n\nAnyone can see it. Run this again to update it.`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  process.exit();
}

const name = process.argv[2] ?? "";
if (process.argv.length !== 3 || !/^[a-z][a-z0-9-]*$/.test(name)) {
  console.error("Usage: npx rat-sdk my-program\n       npx rat-sdk client src/lib.rt client.ts\n       npx rat-sdk deploy\nA name has small letters, digits and dashes, and starts with a letter.");
  process.exit(1);
}
if (existsSync(name)) {
  console.error(`${name} already exists.`);
  process.exit(1);
}
cpSync(fileURLToPath(new URL("template", import.meta.url)), name, { recursive: true });
renameSync(join(name, "gitignore"), join(name, ".gitignore"));
for (const file of [".github/workflows/preview.yml", "Cargo.toml", "README.md", "package.json", "test.js"]) {
  const path = join(name, file);
  const text = readFileSync(path, "utf8").replaceAll("my-program", name).replaceAll("my_program", name.replaceAll("-", "_"));
  writeFileSync(path, text);
}
console.log(`Made ${name}. To build and test it:\n\n  cd ${name}\n  npm install\n  npm run build\n  npm test\n\nTo put it on devnet, with no SOL and no wallet:\n\n  npm run deploy`);
