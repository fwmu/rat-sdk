//! Only the escrow and `probe`: `cargo run --example escrow`.
#[path = "../src/escrow.rs"]
mod escrow;

fn main() {
    escrow::run("../escrow/target/deploy/escrow.so", "probe/target/deploy/probe.so");
}
