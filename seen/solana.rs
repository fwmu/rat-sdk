// `src/lib.rt`, as `rat-build` makes it for Solana.
#![cfg_attr(target_os = "solana", no_std)]
include!(concat!(env!("OUT_DIR"), "/lib.rs"));
