// How many bytes of x86 each kind of sBPF instruction becomes, in real programs.
use solana_sbpf::{assembler::assemble, declare_builtin_function, elf::Executable, program::{BuiltinFunctionDefinition, BuiltinProgram}, test_utils::TestContextObject, verifier::RequisiteVerifier, vm::{Config, ContextObject}};
use std::{collections::BTreeMap, sync::Arc};
type E = Executable<TestContextObject>;
declare_builtin_function!(Stub, fn rust(vm: &mut TestContextObject, _a: u64, _b: u64, _c: u64, _d: u64, _e: u64,) -> Result<u64, Box<dyn std::error::Error>> { vm.consume(100); Ok(0) });
fn loader(noop: u32) -> Arc<BuiltinProgram<TestContextObject>> {
    let mut l = BuiltinProgram::new_loader(Config { noop_instruction_rate: noop, ..Config::default() });
    for n in ["abort","sol_panic_","sol_log_","sol_log_64_","sol_log_compute_units_","sol_log_pubkey","sol_log_data","sol_create_program_address","sol_try_find_program_address","sol_sha256","sol_keccak256","sol_blake3","sol_secp256k1_recover","sol_curve_validate_point","sol_curve_group_op","sol_curve_multiscalar_mul","sol_get_clock_sysvar","sol_get_epoch_schedule_sysvar","sol_get_rent_sysvar","sol_get_fees_sysvar","sol_get_sysvar","sol_get_epoch_stake","sol_memcpy_","sol_memmove_","sol_memcmp_","sol_memset_","sol_invoke_signed_c","sol_invoke_signed_rust","sol_alloc_free_","sol_set_return_data","sol_get_return_data","sol_get_processed_sibling_instruction","sol_get_stack_height","sol_remaining_compute_units","sol_poseidon","sol_alt_bn128_group_op","sol_alt_bn128_compression","sol_big_mod_exp"] { l.register_function(n, (Stub::vm, Stub::codegen)).unwrap(); }
    Arc::new(l)
}

fn kind(op: u8, src: u8) -> &'static str {
    match (op & 7, op) {
        (_, 0x18) => "load 64-bit constant", (_, 0x85) if src == 1 => "call own function", (_, 0x85) => "call by hash", (_, 0x8d) => "call through register", (_, 0x95) => "exit", (_, 0x05) => "jump always",
        (1, _) => "read memory", (2, _) => "write constant to memory", (3, _) => "write register to memory", (5, _) => "jump if", (6, _) => "jump if 32",
        (7, _) | (4, _) => match op >> 4 { 0xb => "mov", 0 | 1 => "add sub", 2 => "mul", 3 | 9 => "div mod", 6 | 7 | 0xc => "shift", 4 | 5 | 0xa => "and or xor", _ => "other alu" }, _ => "other" }
}
#[test]
fn kinds() {
    let mut files: Vec<_> = std::fs::read_dir(std::env::var("PROGRAMS").unwrap()).unwrap().map(|f| f.unwrap().path()).collect(); files.sort();
    for f in files {
        let b = std::fs::read(&f).unwrap(); let name = f.file_stem().unwrap().to_string_lossy().to_string();
        let e = E::from_elf(&b, loader(0)).unwrap(); e.verify::<RequisiteVerifier>().unwrap(); e.jit_compile().unwrap();
        let t = e.get_text_bytes().1.to_vec(); let n = t.len() / 8; let c = e.get_compiled_program().unwrap();
        let p: Vec<u32> = c.pc_section().iter().map(|x| x & 0x7fff_ffff).collect(); let end = c.machine_code_length() as u32;
        let mut m: BTreeMap<&str, Vec<u32>> = BTreeMap::new(); let (mut pc, mut sum, mut odd) = (0, 0u64, 0);
        while pc < n {
            let w = if t[pc * 8] == 0x18 { 2 } else { 1 }; let next = if pc + w < n { p[pc + w] } else { end };
            if next > p[pc] && next - p[pc] < 2000 { m.entry(kind(t[pc * 8], t[pc * 8 + 1] >> 4)).or_default().push(next - p[pc]); sum += (next - p[pc]) as u64 } else { odd += 1 }
            pc += w;
        }
        println!("R {name} {:?} {n} insns {} bytes -> {end} bytes, first at {}, counted {sum}, odd {odd}", e.get_sbpf_version(), t.len(), p[0]);
        for (k, mut v) in m { v.sort(); let s: u64 = v.iter().map(|x| *x as u64).sum(); println!("R   {k}: {} times, median {}, mean {:.1}, min {}, max {}, {:.1}% of code", v.len(), v[v.len() / 2], s as f64 / v.len() as f64, v[0], v[v.len() - 1], s as f64 * 100.0 / sum as f64) }
    }
}
