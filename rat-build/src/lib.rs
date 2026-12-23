//! Builds a Rattle crate for Solana. Call `solana()` from `build.rs`, and copy
//! `vault-rat/solana.rs`, which includes what this makes.
//!
//! Rattle's compiler only makes programs for x86-64 Linux. But code in its Rust dialect means
//! the same as in Rust, so this takes out what only Rattle reads, such as contracts, and
//! Solana's own compiler builds the rest. It changes no other code.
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
        fs::write(Path::new(&out).join(name).with_extension("rs"), code).unwrap();
    }
}

const PANIC: &str = r#"
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    #[cfg(not(target_feature = "static-syscalls"))]
    unsafe extern "C" { fn abort() -> !; }
    // SBPF v3 calls the runtime by number. This is the hash of `abort`.
    #[cfg(target_feature = "static-syscalls")]
    let abort: extern "C" fn() -> ! = unsafe { core::mem::transmute(0xb6fc1a11 as usize) };
    #[allow(unused_unsafe)]
    unsafe { abort() }
}
"#;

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
    use super::to_rust;

    #[test]
    fn takes_out_only_what_rattle_reads() {
        let code = "#![dialect(Rust)]\n#[total]\n#[inline]\nfn half(n: u64) -> u64\n    requires { n > 0 }\n    ensures small {\n        (r : _) → { r < n }\n    }\n{\n    let ensures_it = n;\n    ensures_it / 2\n}\n";
        let rust = "\n\n#[inline]\nfn half(n: u64) -> u64\n\n\n\n\n{\n    let ensures_it = n;\n    ensures_it / 2\n}\n";
        assert_eq!(to_rust(code).unwrap(), rust);
    }

    #[test]
    fn refuses_what_it_cannot_split() {
        assert!(to_rust("    requires { a } {\n").is_err());
        assert!(to_rust("    requires\n    { a }\n").is_err());
        assert!(to_rust("    requires { a\n").is_err());
    }
}
