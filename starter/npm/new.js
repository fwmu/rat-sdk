#!/usr/bin/env node
import { cpSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const name = process.argv[2] ?? "";
if (process.argv.length !== 3 || !/^[a-z][a-z0-9-]*$/.test(name)) {
  console.error("Usage: npx rat-sdk my-program\nA name has small letters, digits and dashes, and starts with a letter.");
  process.exit(1);
}
if (existsSync(name)) {
  console.error(`${name} already exists.`);
  process.exit(1);
}
cpSync(fileURLToPath(new URL("template", import.meta.url)), name, { recursive: true });
renameSync(join(name, "gitignore"), join(name, ".gitignore"));
for (const file of ["Cargo.toml", "README.md", "package.json", "test.js"]) {
  const path = join(name, file);
  const text = readFileSync(path, "utf8").replaceAll("my-program", name).replaceAll("my_program", name.replaceAll("-", "_"));
  writeFileSync(path, text);
}
console.log(`Made ${name}. To build and test it:\n\n  cd ${name}\n  npm install\n  npm run build\n  npm test`);
