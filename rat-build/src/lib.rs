//! Builds a Rattle crate for Solana. Call `solana()` from `build.rs`, and copy
//! `vault-rat/solana.rs`, which includes what this makes.
//!
//! Rattle's compiler only makes programs for x86-64 Linux. But code in its Rust dialect means
//! the same as in Rust, so this takes out what only Rattle reads, such as contracts, and
//! Solana's own compiler builds the rest. For SBPF v3 it also makes calls to the runtime go by
//! number. It changes no other code.
use std::{env, fs, path::Path};

/// Attributes that only Rattle reads.
const MARKS: [&str; 4] = ["#[total]", "#![dialect(", "#![targets(", "#![confined"];
/// The words that start a clause of a contract.
const CLAUSES: [&str; 4] = ["requires", "ensures", "invariant", "decreases"];

pub fn solana() {
    let out = env::var("OUT_DIR").unwrap();
    println!("cargo:rerun-if-changed=src");
    let program = fs::read_to_string("Cargo.toml").unwrap().contains("cdylib");
    let on_solana = env::var("CARGO_CFG_TARGET_OS").is_ok_and(|os| os == "solana");
    let by_numbers = on_solana && env::var("CARGO_CFG_TARGET_FEATURE").is_ok_and(|f| f.split(',').any(|f| f == "static-syscalls"));
    for entry in fs::read_dir("src").unwrap() {
        let path = entry.unwrap().path();
        if path.extension().is_none_or(|e| e != "rt") {
            panic!("{} isn't a .rt file, and this doesn't look inside folders", path.display());
        }
        println!("cargo:rerun-if-changed={}", path.display());
        let mut code = to_rust(&fs::read_to_string(&path).unwrap()).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
        let name = path.file_stem().unwrap().to_str().unwrap();
        if name == "lib" {
            // A file that `include!` reads can't have these.
            code = code.replace("//!", "//");
            if on_solana && program {
                code += PANIC;
            }
        }
        if by_numbers {
            code = by_number(&code).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
        }
        fs::write(Path::new(&out).join(name).with_extension("rs"), code).unwrap();
    }
}

const PANIC: &str = r#"
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    unsafe extern "C" {
        fn abort() -> !;
    }
    unsafe { abort() }
}
"#;

/// Programs for SBPF v3, which is all that the networks let you deploy, call the runtime by
/// number instead of by name. This turns each function in an `unsafe extern "C"` block into one
/// that does. Rattle has no way to say it, since its code can't depend on the target.
fn by_number(code: &str) -> Result<String, String> {
    let mut out = String::new();
    let mut within = false;
    for (i, line) in code.lines().enumerate() {
        let text = line.trim();
        if !within && text == "unsafe extern \"C\" {" {
            within = true;
        } else if within && text == "}" {
            within = false;
        } else if within && !text.is_empty() && !text.starts_with("//") {
            out += &call(text).ok_or(format!("line {}: in an `extern` block, put each function on its own line", i + 1))?;
        } else {
            out += line;
        }
        out += "\n";
    }
    Ok(out)
}

/// The function that calls the number, for a line like `fn sol_log_(text: *const u8, len: u64);`.
fn call(line: &str) -> Option<String> {
    let head = line.strip_suffix(';')?;
    let (name, rest) = head.trim_start_matches("pub ").strip_prefix("fn ")?.split_once('(')?;
    let (args, returns) = rest.rsplit_once(')')?;
    let (mut names, mut types, mut depth) = (String::new(), String::new(), 0);
    for arg in args.split_inclusive(|c| {
        depth += matches!(c, '[' | '(' | '<') as i32 - matches!(c, ']' | ')' | '>') as i32;
        c == ',' && depth == 0
    }) {
        if arg.trim().is_empty() { continue; }
        let (name, of) = arg.trim().trim_end_matches(',').split_once(": ")?;
        names += &format!("{name}, ");
        types += &format!("{of}, ");
    }
    let number = murmur3(name.as_bytes());
    Some(format!("#[allow(improper_ctypes_definitions)] #[inline(always)] unsafe {head} {{ let call: extern \"C\" fn({types}){returns} = unsafe {{ core::mem::transmute({number:#x}usize) }}; call({names}) }}"))
}

/// The 32-bit murmur3 hash, which is a runtime function's number.
fn murmur3(name: &[u8]) -> u32 {
    let mix = |k: u32| k.wrapping_mul(0xcc9e2d51).rotate_left(15).wrapping_mul(0x1b873593);
    let word = |bytes: &[u8]| bytes.iter().rev().fold(0, |k, b| k << 8 | *b as u32);
    let chunks = name.chunks_exact(4);
    let last = mix(word(chunks.remainder()));
    let mut h = chunks.fold(0u32, |h, k| (h ^ mix(word(k))).rotate_left(13).wrapping_mul(5).wrapping_add(0xe6546b64));
    h ^= last ^ name.len() as u32;
    h = (h ^ h >> 16).wrapping_mul(0x85ebca6b);
    h = (h ^ h >> 13).wrapping_mul(0xc2b2ae35);
    h ^ h >> 16
}

/// Blanks out what only Rattle reads. Every other line stays as it is, at the same number.
///
/// A clause has to start its line. Its braces may go on for several lines, but nothing can follow them.
pub fn to_rust(code: &str) -> Result<String, String> {
    let mut out = String::new();
    let mut depth = 0;
    for (i, line) in code.lines().enumerate() {
        let text = line.trim_start();
        let clause = CLAUSES.iter().any(|c| text.strip_prefix(c).is_some_and(|rest| rest.is_empty() || rest.starts_with([' ', '{'])));
        if depth > 0 || clause {
            for (at, c) in line.char_indices() {
                match c {
                    '{' => depth += 1,
                    '}' => depth -= 1,
                    _ => continue,
                }
                if depth == 0 && !line[at + 1..].trim().is_empty() {
                    return Err(format!("line {}: put what follows this clause on its own line", i + 1));
                }
            }
            if clause && !line.contains('{') {
                return Err(format!("line {}: a clause needs its {{ on the same line", i + 1));
            }
        } else if !MARKS.iter().any(|m| text.starts_with(m)) {
            out += line;
        }
        out += "\n";
    }
    if depth != 0 {
        return Err("a clause never ends".into());
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::{by_number, murmur3, to_rust};

    #[test]
    fn takes_out_only_what_rattle_reads() {
        let code = "#![dialect(Rust)]\n#[total]\n#[inline]\nfn half(n: u64) -> u64\n    requires { n > 0 }\n    ensures small {\n        (r : _) → { r < n }\n    }\n{\n    let ensures_it = n;\n    ensures_it / 2\n}\n";
        let rust = "\n\n#[inline]\nfn half(n: u64) -> u64\n\n\n\n\n{\n    let ensures_it = n;\n    ensures_it / 2\n}\n";
        assert_eq!(to_rust(code).unwrap(), rust);
    }

    #[test]
    fn calls_the_runtime_by_number() {
        // These are the numbers that Solana's own `solana-define-syscall` makes.
        for (name, number) in [("abort", 0xb6fc1a11), ("sol_log_", 0x207559bd), ("sol_sha256", 0x11f49d86), ("sol_invoke_signed_c", 0xa22b9c85),
            ("sol_get_rent_sysvar", 0xbf7188f6), ("sol_log_data", 0x7317b434), ("sol_try_find_program_address", 0x48504a38)] {
            assert_eq!(murmur3(name.as_bytes()), number, "{name}");
        }
        let code = "a\nunsafe extern \"C\" {\n    fn sol_log_(text: *const [u8; 2], len: u64) -> u64;\n}\nb\n";
        let made = by_number(code).unwrap();
        assert_eq!(made.lines().count(), 5);
        assert!(made.contains("extern \"C\" fn(*const [u8; 2], u64, ) -> u64 = unsafe { core::mem::transmute(0x207559bdusize) }; call(text, len, ) }"), "{made}");
        assert!(by_number("unsafe extern \"C\" {\n    fn split(\n    );\n}\n").is_err());
    }

    #[test]
    fn refuses_what_it_cannot_split() {
        assert!(to_rust("    requires { a } {\n").is_err());
        assert!(to_rust("    requires\n    { a }\n").is_err());
        assert!(to_rust("    requires { a\n").is_err());
    }
}
