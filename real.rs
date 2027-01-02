// Real programs on the base and on a change of the JIT: size, compile time, run time, and the same outcome as the interpreter at every budget.
use solana_sbpf::{assembler::assemble, declare_builtin_function, ebpf, elf::Executable, error::ProgramResult, memory_region::MemoryRegion, program::{BuiltinFunctionDefinition, BuiltinProgram}, test_utils::{run_program, TestContextObject}, verifier::RequisiteVerifier, vm::{Config, ContextObject, ExecutionMode}};
use std::{sync::Arc, time::Instant};
type E = Executable<TestContextObject>;
declare_builtin_function!(Stub, fn rust(vm: &mut TestContextObject, _a: u64, _b: u64, _c: u64, _d: u64, _e: u64,) -> Result<u64, Box<dyn std::error::Error>> { vm.consume(100); Ok(0) });
fn loader(noop: u32) -> Arc<BuiltinProgram<TestContextObject>> {
    let mut l = BuiltinProgram::new_loader(Config { noop_instruction_rate: noop, ..Config::default() });
    for n in ["abort","sol_panic_","sol_log_","sol_log_64_","sol_log_compute_units_","sol_log_pubkey","sol_log_data","sol_create_program_address","sol_try_find_program_address","sol_sha256","sol_keccak256","sol_blake3","sol_secp256k1_recover","sol_curve_validate_point","sol_curve_group_op","sol_curve_multiscalar_mul","sol_get_clock_sysvar","sol_get_epoch_schedule_sysvar","sol_get_rent_sysvar","sol_get_fees_sysvar","sol_get_sysvar","sol_get_epoch_stake","sol_memcpy_","sol_memmove_","sol_memcmp_","sol_memset_","sol_invoke_signed_c","sol_invoke_signed_rust","sol_alloc_free_","sol_set_return_data","sol_get_return_data","sol_get_processed_sibling_instruction","sol_get_stack_height","sol_remaining_compute_units","sol_poseidon","sol_alt_bn128_group_op","sol_alt_bn128_compression","sol_big_mod_exp"] { l.register_function(n, (Stub::vm, Stub::codegen)).unwrap(); }
    Arc::new(l)
}
/// What the runtime gives a program: `n` accounts of `len` bytes that sign and can be written, then the data, then the program's address.
fn input(n: u64, len: usize, data: &[u8]) -> Vec<u8> {
    let mut v = n.to_le_bytes().to_vec();
    for i in 0..n { v.extend([255, 1, 1, 0, 0, 0, 0, 0]); v.extend([i as u8 + 1; 32]); v.extend([9; 32]); v.extend(5_000_000u64.to_le_bytes()); v.extend((len as u64).to_le_bytes()); v.extend(vec![0; (len + 7) / 8 * 8 + 10240]); v.extend([0; 8]); }
    v.extend((data.len() as u64).to_le_bytes()); v.extend(data); v.extend([9; 32]); v
}
fn run(e: &E, start: &[u8], budget: u64, mode: ExecutionMode) -> (u64, String, u64, u64, Vec<u8>) {
    let mut m = start.to_vec(); let mut c = TestContextObject { remaining: budget, ..Default::default() };
    let r = MemoryRegion::new(&raw mut *m.as_mut_slice(), ebpf::MM_INPUT_START); let mut mode = mode;
    let o = run_program(e, &mut c, vec![r], &mut mode);
    // The pc after an overrun is checked too. After a normal end only the result counts.
    (o.instruction_count, format!("{:?}", o.result), if matches!(o.result, ProgramResult::Ok(_)) { 0 } else { o.final_pc }, c.remaining, m)
}
fn median(mut v: Vec<f64>) -> f64 { v.sort_by(f64::total_cmp); v[v.len() / 2] }
fn load(b: &[u8], noop: u32) -> Result<E, String> { let e = E::from_elf(b, loader(noop)).map_err(|e| format!("{e:?}"))?; e.verify::<RequisiteVerifier>().map_err(|e| format!("{e:?}"))?; Ok(e) }
#[test]
fn real() {
    let (mut budgets, mut differ, mut over) = (0u64, 0u64, 0u64);
    let mut files: Vec<_> = std::fs::read_dir(std::env::var("PROGRAMS").unwrap()).unwrap().map(|f| f.unwrap().path()).collect(); files.sort();
    for f in files {
        let name = f.file_stem().unwrap().to_string_lossy().to_string(); let b = std::fs::read(&f).unwrap();
        let e = match load(&b, 0) { Ok(e) => e, Err(x) => { println!("R {name} not loaded {}", x.chars().take(90).collect::<String>()); continue } };
        let insns = e.get_text_bytes().1.len() / 8;
        let t = median((0..41).map(|_| { let e = load(&b, 0).unwrap(); let t = Instant::now(); e.jit_compile().unwrap(); t.elapsed().as_secs_f64() * 1e6 }).collect());
        e.jit_compile().unwrap(); println!("R {name} {insns} insns, {} bytes of machine code, {t:.0} us to compile", e.get_compiled_program().unwrap().machine_code_length());
        let e = load(&b, 256).unwrap(); e.jit_compile().unwrap(); let mut here = 0u64; let mut most = 0;
        for n in [0u64, 2, 5] { for len in [0usize, 82, 165] { for d in 0..24u8 {
            let mut data = vec![d; 41]; if d > 15 { data = vec![d - 16; (d as usize - 15) * 8] }
            let m = input(n, len, &data); let full = run(&e, &m, 20_000, ExecutionMode::Interpreted).0; most = most.max(full);
            // every budget for short runs, and a spread with both ends for long ones
            let step = (full / 400).max(1);
            for x in (0..=full + 1).filter(|x| x % step == 0 || *x < 60 || x + 60 > full) {
                let (a, j) = (run(&e, &m, x, ExecutionMode::Interpreted), run(&e, &m, x, ExecutionMode::Jit));
                budgets += 1; here += 1; if a.1.contains("ExceededMaxInstructions") { over += 1 }
                if a != j { differ += 1; if differ < 6 { println!("R DIFFER {name} n{n} len{len} d{d} budget {x}: {:?} {:?}", (a.0, &a.1, a.2, a.3), (j.0, &j.1, j.2, j.3)) } }
            }
        } } }
        println!("R {name} {here} runs compared, longest {most} CU");
    }
    let fib = |n: u32| format!("mov64 r1, {n}\ncall f\nexit\nf:\nmov64 r0, r1\njlt r1, 2, done\nmov64 r6, r1\nsub64 r1, 1\ncall f\nmov64 r7, r0\nmov64 r1, r6\nsub64 r1, 2\ncall f\nadd64 r0, r7\ndone:\nexit");
    for (name, src) in [("fib(12)", fib(12)), ("30 syscalls of 100 CU", "mov64 r6, 30\na:\nsyscall sol_log_\nsub64 r6, 1\njne r6, 0, a\nexit".into()),
        ("calls with syscalls inside", "mov64 r6, 20\na:\ncall g\nsub64 r6, 1\njne r6, 0, a\nexit\ng:\nsyscall sol_log_\ncall h\nsyscall sol_log_\nexit\nh:\nsyscall sol_log_\nexit".into()),
        ("calls that never return", "f:\ncall f\nexit".to_string())] {
        let e: E = assemble(&src, loader(256)).unwrap(); e.verify::<RequisiteVerifier>().unwrap(); e.jit_compile().unwrap();
        let full = run(&e, &[0; 8], 100_000, ExecutionMode::Interpreted); let (mut here, mut out, mut bad) = (0u64, 0u64, 0u64);
        for x in 0..=full.0 + 1 { let (a, j) = (run(&e, &[0; 8], x, ExecutionMode::Interpreted), run(&e, &[0; 8], x, ExecutionMode::Jit)); here += 1; if a.1.contains("ExceededMaxInstructions") { out += 1 } if a != j { bad += 1; if bad < 4 { println!("R DIFFER {name} budget {x}: {:?} {:?}", (a.0, &a.1, a.2, a.3), (j.0, &j.1, j.2, j.3)) } } }
        println!("R every budget, {name}: {here} budgets, {out} out of budget, {bad} differ, in full {}", full.1); budgets += here; over += out; differ += bad;
    }
    println!("R TOTAL {budgets} runs in both engines, {over} out of budget, {differ} differ");
    for (name, src, units) in [
        ("fib(20), internal calls", "mov64 r1, 20\ncall f\nexit\nf:\nmov64 r0, r1\njlt r1, 2, done\nmov64 r6, r1\nsub64 r1, 1\ncall f\nmov64 r7, r0\nmov64 r1, r6\nsub64 r1, 2\ncall f\nadd64 r0, r7\ndone:\nexit", 21891.0),
        ("100,000 syscalls", "mov64 r6, 100000\na:\nsyscall sol_log_\nsub64 r6, 1\njne r6, 0, a\nexit", 100000.0),
        ("loop of 1,000,000, no calls", "mov64 r0, 0\nmov64 r6, 1000000\na:\nadd64 r0, r6\nsub64 r6, 1\njne r6, 0, a\nexit", 1000000.0)] {
        let e: E = match assemble(src, loader(0)) { Ok(e) => e, Err(x) => { println!("R {name}: {x}"); continue } };
        if let Err(x) = e.verify::<RequisiteVerifier>() { println!("R {name}: {x:?}"); continue } e.jit_compile().unwrap();
        let t: Vec<f64> = (0..101).map(|_| { let t = Instant::now(); let r = run(&e, &[0; 8], 1 << 40, ExecutionMode::Jit); let s = t.elapsed().as_secs_f64(); assert!(r.1.starts_with("Ok"), "{}", r.1); s * 1e9 / units }).collect();
        println!("R {name}: {:.3} ns each", median(t));
    }
}
