#!/bin/sh
# Makes the package `launch_curve` for https://den.rattle.fast from `proofs/curve`, in the folder $1.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1/src" "$1/proofs"
{
    echo '//! Prices for a pump.fun-style launchpad: a constant product curve that starts at 30 SOL and'
    echo '//! 1,073 million tokens with 6 decimals. From https://github.com/fwmu/rat-sdk.'
    sed '1,2d' "$here/../curve/src/lib.rt"
    cat "$here/tests.rt"
} > "$1/src/lib.rt"
sed 's/Rattle\.curve\./Rattle.launch_curve./' "$here/../curve/proofs/Lib.antt" > "$1/proofs/Lib.antt"
cp "$here/rat.toml" "$here/../../LICENSE" "$1"
