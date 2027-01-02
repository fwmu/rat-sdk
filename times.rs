// Every sBPF instruction costs 1 CU. This measures how long each one takes in the JIT: 1,000 in a row, each waiting for the one before, 2,000 times over.
use solana_sbpf::{assembler::assemble, declare_builtin_function, ebpf, elf::Executable, error::ProgramResult, memory_region::MemoryRegion, program::{BuiltinFunctionDefinition, BuiltinProgram}, test_utils::{run_program, TestContextObject}, verifier::RequisiteVerifier, vm::{Config, ContextObject, ExecutionMode}};
use std::{sync::Arc, time::Instant};
type E = Executable<TestContextObject>;
declare_builtin_function!(Stub, fn rust(vm: &mut TestContextObject, _a: u64, _b: u64, _c: u64, _d: u64, _e: u64,) -> Result<u64, Box<dyn std::error::Error>> { vm.consume(100); Ok(0) });
fn loader(noop: u32) -> Arc<BuiltinProgram<TestContextObject>> {
    let mut l = BuiltinProgram::new_loader(Config { noop_instruction_rate: noop, ..Config::default() });
    for n in ["abort","sol_panic_","sol_log_","sol_log_64_","sol_log_compute_units_","sol_log_pubkey","sol_log_data","sol_create_program_address","sol_try_find_program_address","sol_sha256","sol_keccak256","sol_blake3","sol_secp256k1_recover","sol_curve_validate_point","sol_curve_group_op","sol_curve_multiscalar_mul","sol_get_clock_sysvar","sol_get_epoch_schedule_sysvar","sol_get_rent_sysvar","sol_get_fees_sysvar","sol_get_sysvar","sol_get_epoch_stake","sol_memcpy_","sol_memmove_","sol_memcmp_","sol_memset_","sol_invoke_signed_c","sol_invoke_signed_rust","sol_alloc_free_","sol_set_return_data","sol_get_return_data","sol_get_processed_sibling_instruction","sol_get_stack_height","sol_remaining_compute_units","sol_poseidon","sol_alt_bn128_group_op","sol_alt_bn128_compression","sol_big_mod_exp"] { l.register_function(n, (Stub::vm, Stub::codegen)).unwrap(); }
    Arc::new(l)
}
fn run(e: &E, start: &[u8], budget: u64, mode: ExecutionMode) -> (u64, String, u64, u64, Vec<u8>) {
    let mut m = start.to_vec(); let mut c = TestContextObject { remaining: budget, ..Default::default() };
    let r = MemoryRegion::new(&raw mut *m.as_mut_slice(), ebpf::MM_INPUT_START); let mut mode = mode;
    let o = run_program(e, &mut c, vec![r], &mut mode);
    // The pc after an overrun is checked too. After a normal end only the result counts.
    (o.instruction_count, format!("{:?}", o.result), if matches!(o.result, ProgramResult::Ok(_)) { 0 } else { o.final_pc }, c.remaining, m)
}
fn median(mut v: Vec<f64>) -> f64 { v.sort_by(f64::total_cmp); v[v.len() / 2] }

#[test]
fn times() {
    // r1 points at 64 KB of input that holds zeros, so a load through [r1 + r0] can be chained: the next address waits for the value.
    for (name, set, op) in [
        ("mov64 reg", "", "mov64 r0, r2\nmov64 r2, r0"), ("add64 reg", "", "add64 r0, r3\nadd64 r0, r3"), ("xor64 reg", "", "xor64 r0, r3\nxor64 r0, r3"), ("lsh64 imm", "", "lsh64 r0, 1\nlsh64 r0, 1"),
        ("mul64 reg", "", "mul64 r0, r3\nmul64 r0, r3"), ("div64 reg, big", "mov64 r0, -1", "div64 r0, r4\ndiv64 r0, r4"), ("mod64 reg, big", "mov64 r0, -1", "mod64 r0, r5\nmod64 r0, r5"),
        ("load 8 bytes, chained", "", "ldxdw r1, [r1+0]\nldxdw r1, [r1+0]"), ("load 8 bytes, side by side", "", "ldxdw r0, [r6+0]\nldxdw r0, [r6+8]"), ("store 8 bytes", "", "stxdw [r6+16], r0\nstxdw [r6+24], r0"),
        ("store then load it back", "", "stxdw [r6+16], r0\nldxdw r0, [r6+16]"), ("jump if, never taken", "mov64 r0, 1", "jeq r0, 0, end\njeq r0, 0, end"), ("call own function and return", "", "call f\nexitless")] {
        let call = name.starts_with("call"); let body = if call { "call f\n".repeat(1000) } else { format!("{op}\n").repeat(500) };
        let src = format!("mov64 r6, r1\nmov64 r2, 0\nmov64 r0, 7\nmov64 r3, 3\nmov64 r4, 1\nmov64 r5, -1\n{set}\nmov64 r7, 2000\ntop:\n{body}sub64 r7, 1\njne r7, 0, top\nend:\nmov64 r0, 0\nexit\n{}", if call { "f:\nexit" } else { "" });
        let l = loader(0); let e: E = match assemble(&src, l) { Ok(e) => e, Err(x) => { println!("R {name}: {}", x.chars().take(120).collect::<String>()); continue } };
        if let Err(x) = e.verify::<RequisiteVerifier>() { println!("R {name}: {x:?}"); continue } e.jit_compile().unwrap();
        // the first 8 bytes of the input hold its own address, so that the chained load follows itself
        let mut m = vec![0u8; 4096]; m[..8].copy_from_slice(&ebpf::MM_INPUT_START.to_le_bytes()); let mut cu = 0; let mut ok = String::new();
        let t = median((0..61).map(|_| { let t = Instant::now(); let r = run(&e, &m, 1 << 40, ExecutionMode::Jit); let s = t.elapsed().as_secs_f64(); cu = r.0; ok = r.1; s * 1e9 }).collect());
        println!("R {name}: {:.3} ns per op, {:.3} ns per CU, {cu} CU, {ok}, {:?}", t / 2e6, t / cu as f64, e.get_sbpf_version());
    }
}
