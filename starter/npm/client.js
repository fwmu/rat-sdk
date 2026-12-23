// Writes a TypeScript client from a program's `instructions!` and `state!`.
//
// Rattle's code doesn't say who signs or what may change, so two comment lines above each
// instruction do. Everything in them that the code also says must match it.

const HEADER = "// Made by `npx rat-sdk client`. Don't edit it: change the program and run that again.";
const ARGS = { u8: "u8", u64: "u64", i64: "i64", address: "Address" };
const FIELDS = { u8: "u8", U64: "u64", I64: "i64", Address: "Address" };
const TYPES = { u8: "number", u64: "bigint", i64: "bigint", Address: "Address" };
const SIZES = { u8: 1, u64: 8, i64: 8, Address: 32 };

const size = (type) => (typeof type === "number" ? type : SIZES[type]);
const typescript = (type) => (typeof type === "number" ? "Uint8Array" : TYPES[type]);
const camel = (name) => name.replace(/_+([a-z0-9])/g, (_, c) => c.toUpperCase());
const list = (text) => text.split(/,(?![^[]*\])/).map((part) => part.trim()).filter(Boolean);

/** A type as one of `SIZES`' names, or a number for that many bytes. */
function type(text, names, where) {
  const bytes = /^\[\s*u8\s*;\s*(\d+)\s*\]$/.exec(text);
  if (bytes) return Number(bytes[1]);
  if (Object.hasOwn(names, text)) return names[text];
  throw new Error(`${where}: can't read the type \`${text}\``);
}

/** The text between the bracket at `from` and the one that closes it. */
function inside(text, from) {
  let depth = 0;
  for (let at = from; at < text.length; at++) {
    if ("{[(".includes(text[at])) depth++;
    if ("}])".includes(text[at]) && --depth === 0) return text.slice(from + 1, at);
  }
  throw new Error("a bracket is never closed");
}

function unique(names, where) {
  const twice = names.find((name, i) => names.indexOf(name) !== i);
  if (twice) throw new Error(`${where}: \`${twice}\` is there twice`);
}

function instruction(source, code, tag, name) {
  const found = [...source.matchAll(new RegExp(`((?:^[ \\t]*///.*\\n)*)(?:^[ \\t]*#\\[.*\\n)*^[ \\t]*(?:pub )?fn ${name}\\(input: Input<(\\d+)>\\)`, "gm"))];
  if (found.length !== 1) throw new Error(`${name}: there must be one \`fn ${name}(input: Input<N>)\` in this file`);
  const about = found[0][1].replace(/^[ \t]*\/\/\/ ?/gm, "");
  const start = code.search(new RegExp(`\\bfn ${name}\\(input:`));
  const body = inside(code, code.indexOf("{", start));

  const part = (key) => {
    const at = about.search(new RegExp(`^${key}: \\[`, "m"));
    if (at < 0) throw new Error(`${name}: it needs a line above it like \`/// ${key}: [${key === "accounts" ? "user: signer mut, vault: mut, system" : "amount: u64"}]\``);
    return list(inside(about, about.indexOf("[", at)));
  };
  const accounts = part("accounts").map((entry) => {
    const parts = /^(\w+)(?::((?: signer| mut)+))?$/.exec(entry.replace(/\s+/g, " "));
    if (!parts) throw new Error(`${name}: can't read the account \`${entry}\`. Write \`name\`, \`name: mut\`, \`name: signer\` or \`name: signer mut\``);
    const marks = (parts[2] ?? "").trim().split(" ");
    return { name: parts[1], signer: marks.includes("signer"), mut: marks.includes("mut") };
  });
  const data = part("data").map((entry) => {
    const parts = /^(\w+): (.+)$/.exec(entry);
    if (!parts) throw new Error(`${name}: can't read the data \`${entry}\`. Write \`name: type\``);
    return { name: parts[1], type: type(parts[2], { ...ARGS, Address: "Address" }, name) };
  });
  unique(accounts.map((a) => camel(a.name)), name);
  unique(data.map((d) => camel(d.name)), name);

  const names = accounts.map((a) => a.name).join(", ");
  if (accounts.length !== Number(found[0][2])) throw new Error(`${name}: it takes ${found[0][2]} accounts, but the comment lists ${accounts.length}`);
  const taken = /let \[([^\]]*)\] = input\.accounts;/.exec(body);
  if (!taken) throw new Error(`${name}: it needs a line like \`let [${names}] = input.accounts;\``);
  const used = list(taken[1]).map((n) => n.replace(/^mut /, "").replace(/^_(?=.)/, "")).join(", ");
  if (used !== names) throw new Error(`${name}: the accounts differ.\n  comment: ${names}\n  code:    ${used}`);

  const reader = /let (?:mut )?(\w+) = Args::new\(input\.data\);/.exec(body)?.[1];
  if (!reader && !/Args::new\(input\.data\)\.end\(\)\?/.test(body)) throw new Error(`${name}: it must read its data here, with \`Args::new(input.data)\``);
  if (reader && !new RegExp(`\\b${reader}\\.end\\(\\)\\?`).test(body)) throw new Error(`${name}: it must finish with \`${reader}.end()?\``);
  const read = reader ? [...body.matchAll(new RegExp(`\\b${reader}\\.(\\w+)(?:::<(\\d+)>)?\\(\\)`, "g"))].filter((m) => m[1] !== "end").map((m) => {
    if (m[1] === "bytes" && m[2]) return Number(m[2]);
    if (Object.hasOwn(ARGS, m[1])) return ARGS[m[1]];
    throw new Error(`${name}: can't tell what \`${m[0]}\` reads. For bytes, write how many: \`${reader}.bytes::<8>()\``);
  }) : [];
  const show = (types) => types.map((t) => (typeof t === "number" ? `[u8; ${t}]` : t)).join(", ") || "nothing";
  if (show(read) !== show(data.map((d) => d.type))) throw new Error(`${name}: the data differs.\n  comment: ${show(data.map((d) => d.type))}\n  code:    ${show(read)}`);
  return { tag, name, accounts, data, about: about.split(/^(?:accounts|data): \[/m)[0].trim() };
}

function states(code) {
  return [...code.matchAll(/\bstate!\s*\{/g)].map((at) => {
    const text = inside(code, at.index + at[0].length - 1);
    const head = /struct (\w+) = (\d+)\s*\{/.exec(text);
    if (!head) throw new Error("can't read a `state!`");
    const fields = list(inside(text, head.index + head[0].length - 1)).map((entry) => {
      const parts = /^(?:pub )?(\w+)\s*:\s*(.+)$/s.exec(entry);
      if (!parts) throw new Error(`${head[1]}: can't read the field \`${entry}\``);
      return { name: parts[1], type: type(parts[2], FIELDS, `${head[1]}.${parts[1]}`) };
    });
    unique(fields.map((f) => camel(f.name)), head[1]);
    return { name: head[1], kind: Number(head[2]), fields };
  });
}

/** The client for the program in `source`. */
export function client(source) {
  // The same text without comments, for everything but the lines above an instruction.
  const code = source.replace(/\/\/.*/g, "");
  const at = /\binstructions!\s*\{/.exec(code);
  if (!at) throw new Error("there is no `instructions!` in this file");
  const calls = list(inside(code, at.index + at[0].length - 1)).map((entry) => {
    const parts = /^(\d+) => (\w+)$/.exec(entry);
    if (!parts || Number(parts[1]) > 255) throw new Error(`can't read the instruction \`${entry}\``);
    return instruction(source, code, Number(parts[1]), parts[2]);
  });
  const held = states(code);
  const reserved = calls.find((c) => /^(delete|export|function|import|new|switch|this|throw|var|void|with|default|null|case|catch|class|debugger|extends|finally|instanceof|package|private|protected|public|interface|implements|let|static|yield|await|eval|arguments|bytes|join)$/.test(camel(c.name)));
  if (reserved) throw new Error(`${reserved.name}: TypeScript can't have a function with that name`);
  unique([...calls.map((c) => camel(c.name)), ...held.flatMap((s) => [s.name, `read${s.name}`])], "the client");

  const out = [HEADER, `import {
  AccountRole, getAddressDecoder, getAddressEncoder, getI64Decoder, getI64Encoder, getU64Decoder, getU64Encoder, getU8Encoder,
  type Address, type ReadonlyUint8Array, type TransactionSigner,
} from "@solana/kit";
`];
  for (const { tag, name, accounts, data, about } of calls) {
    const role = (a) => `AccountRole.${a.mut ? "WRITABLE" : "READONLY"}${a.signer ? "_SIGNER" : ""}`;
    const value = (d) => (typeof d.type === "number" ? `bytes(data.${camel(d.name)}, ${d.type})` : `$${d.type}.encode(data.${camel(d.name)})`);
    if (about) out.push(`/** ${about.replaceAll("*/", "* /").split("\n").join("\n * ")} */`);
    out.push(`export function ${camel(name)}(
  program: Address,
  accounts: { ${accounts.map((a) => `${camel(a.name)}: ${a.signer ? "TransactionSigner" : "Address"}`).join("; ")} },${data.length ? `
  data: { ${data.map((d) => `${camel(d.name)}: ${typescript(d.type)}`).join("; ")} },` : ""}
) {
  return {
    programAddress: program,
    accounts: [
${accounts.map((a) => { const it = `accounts.${camel(a.name)}`; return `      { address: ${a.signer ? `${it}.address` : it}, role: ${role(a)}${a.signer ? `, signer: ${it}` : ""} } as const,`; }).join("\n")}
    ],
    data: join(${[`[${tag}]`, ...data.map(value)].join(", ")}),
  };
}
`);
  }
  for (const { name, kind, fields } of held) {
    let offset = 1;
    const reads = fields.map((f) => {
      const from = offset;
      offset += size(f.type);
      const value = f.type === "u8" ? `data[${from}]!` : typeof f.type === "number" ? `new Uint8Array(data.slice(${from}, ${offset}))` : `${f.type}$.decode(data, ${from})`;
      return `    ${camel(f.name)}: ${value},`;
    });
    out.push(`export type ${name} = { ${fields.map((f) => `${camel(f.name)}: ${typescript(f.type)}`).join("; ")} };

/** Reads \`${name}\` from an account. It throws unless \`program\` owns the account and it holds one. */
export function read${name}(program: Address, account: { programAddress: Address; data: ReadonlyUint8Array }): ${name} {
  const { data } = account;
  if (account.programAddress !== program || data.length !== ${offset} || data[0] !== ${kind}) throw new Error("This account doesn't hold ${/^[AEIOU]/.test(name) ? "an" : "a"} ${name}");
  return {
${reads.join("\n")}
  };
}
`);
  }
  out.push(`// These throw if a number doesn't fit.
const $u8 = getU8Encoder(), $u64 = getU64Encoder(), $i64 = getI64Encoder(), $Address = getAddressEncoder();
const u64$ = getU64Decoder(), i64$ = getI64Decoder(), Address$ = getAddressDecoder();

function bytes(value: Uint8Array, length: number) {
  if (value.length !== length) throw new Error(\`Expected \${length} bytes, not \${value.length}\`);
  return value;
}

function join(...parts: ArrayLike<number>[]) {
  const all = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}`);
  return out.join("\n") + "\n";
}

/** Whether `text` is a client that this made, so that it's fine to replace. */
export const made = (text) => text.startsWith(HEADER);
