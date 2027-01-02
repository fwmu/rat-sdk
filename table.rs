// A table of how many bytes of x86 each sBPF opcode becomes on average, from real programs, and how well it predicts a program that is not in the table.
use solana_sbpf::{declare_builtin_function, elf::Executable, program::{BuiltinFunctionDefinition, BuiltinProgram}, test_utils::TestContextObject, verifier::RequisiteVerifier, vm::{Config, ContextObject}};
use std::{collections::BTreeMap, convert::TryInto, sync::Arc};
type E = Executable<TestContextObject>;
declare_builtin_function!(Stub, fn rust(vm: &mut TestContextObject, _a: u64, _b: u64, _c: u64, _d: u64, _e: u64,) -> Result<u64, Box<dyn std::error::Error>> { vm.consume(100); Ok(0) });
fn loader(noop: u32) -> Arc<BuiltinProgram<TestContextObject>> {
    let mut l = BuiltinProgram::new_loader(Config { noop_instruction_rate: noop, ..Config::default() });
    for n in ["abort","sol_panic_","sol_log_","sol_log_64_","sol_log_compute_units_","sol_log_pubkey","sol_log_data","sol_create_program_address","sol_try_find_program_address","sol_sha256","sol_keccak256","sol_blake3","sol_secp256k1_recover","sol_curve_validate_point","sol_curve_group_op","sol_curve_multiscalar_mul","sol_get_clock_sysvar","sol_get_epoch_schedule_sysvar","sol_get_rent_sysvar","sol_get_fees_sysvar","sol_get_sysvar","sol_get_epoch_stake","sol_memcpy_","sol_memmove_","sol_memcmp_","sol_memset_","sol_invoke_signed_c","sol_invoke_signed_rust","sol_alloc_free_","sol_set_return_data","sol_get_return_data","sol_get_processed_sibling_instruction","sol_get_stack_height","sol_remaining_compute_units","sol_poseidon","sol_alt_bn128_group_op","sol_alt_bn128_compression","sol_big_mod_exp"] { l.register_function(n, (Stub::vm, Stub::codegen)).unwrap(); }
    Arc::new(l)
}

type T = BTreeMap<(u8, u8), (u64, u64)>;
fn mean(ts: &[&T], k: &(u8, u8)) -> f64 { let (mut n, mut s) = (0, 0); for t in ts { if let Some(x) = t.get(k) { n += x.0; s += x.1 } } if n == 0 { for t in ts { for (a, x) in t.iter() { if a.0 == k.0 { n += x.0; s += x.1 } } } } if n == 0 { 30.0 } else { s as f64 / n as f64 } }
#[test]
fn table() {
    let mut files: Vec<_> = std::fs::read_dir(std::env::var("PROGRAMS").unwrap()).unwrap().map(|f| f.unwrap().path()).collect(); files.sort();
    let mut all: Vec<(String, bool, T, u64, usize)> = vec![];
    for f in files {
        let b = std::fs::read(&f).unwrap(); let name = f.file_stem().unwrap().to_string_lossy().to_string();
        let e = match E::from_elf(&b, loader(0)) { Ok(e) => e, Err(x) => { println!("R {name} not loaded {}", format!("{x:?}").chars().take(100).collect::<String>()); continue } };
        if let Err(x) = e.verify::<RequisiteVerifier>() { println!("R {name} {x:?}"); continue } if let Err(x) = e.jit_compile() { println!("R {name} {x:?}"); continue }
        let t = e.get_text_bytes().1.to_vec(); let n = t.len() / 8; let c = e.get_compiled_program().unwrap();
        let p: Vec<u32> = c.pc_section().iter().map(|x| x & 0x7fff_ffff).collect(); let end = c.machine_code_length() as u32;
        let (mut m, mut pc) = (T::new(), 0);
        while pc < n {
            let op = t[pc * 8]; let w = if op == 0x18 { 2 } else { 1 }; let next = if pc + w < n { p[pc + w] } else { end };
            let imm = i32::from_le_bytes(t[pc * 8 + 4..pc * 8 + 8].try_into().unwrap()); let class = if op == 0x85 { (t[pc * 8 + 1] >> 4 == 1) as u8 } else if op == 0x18 { 0 } else if (-128..128).contains(&imm) { 0 } else if (-65536..65536).contains(&imm) { 1 } else { 2 };
            let x = m.entry((op, class)).or_default(); x.0 += 1; x.1 += next.saturating_sub(p[pc]) as u64; pc += w;
        }
        all.push((name, format!("{:?}", e.get_sbpf_version()) >= "V3".to_string(), m, end as u64, n));
    }
    for new in [false, true] {
        for i in 0..all.len() { if all[i].1 != new { continue } let rest: Vec<&T> = all.iter().enumerate().filter(|(j, a)| *j != i && a.1 == new).map(|(_, a)| &a.2).collect();
            let g: f64 = 4549.0 + all[i].2.iter().map(|(k, x)| mean(&rest, k) * x.0 as f64).sum::<f64>();
            println!("R {} {} {} insns, x86 {}, predicted {:.0}, off {:+.1}%", if new { "new" } else { "old" }, all[i].0, all[i].4, all[i].3, g, (g / all[i].3 as f64 - 1.0) * 100.0) }
        let ts: Vec<&T> = all.iter().filter(|a| a.1 == new).map(|a| &a.2).collect(); let mut keys: Vec<(u8, u8)> = ts.iter().flat_map(|t| t.keys().copied()).collect(); keys.sort(); keys.dedup();
        println!("R {} {}", if new { "NEW" } else { "OLD" }, keys.iter().map(|k| format!("{:x}.{}:{:.1}", k.0, k.1, mean(&ts, k))).collect::<Vec<_>>().join(" "));
    }
}
