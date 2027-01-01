#!/bin/bash
# Our whole benchmark with LiteSVM's main branch and with two of its open pull requests.
set -e; R=$PWD; B=(master 518 508 499)
if [ "$1" = build ]; then
  rm -rf /tmp/lite; git clone -q https://github.com/LiteSVM/litesvm /tmp/lite; cd /tmp/lite; git fetch -q origin pull/518/head:p518 pull/508/head:p508 pull/499/head:p499; git branch pmaster origin/master; git config user.name t; git config user.email t@t
  for n in 518 508 499; do git checkout -q p$n; git merge -q --no-edit origin/master || { echo "::error::merge $n"; exit 1; }; done
  for b in ${B[@]}; do git -C /tmp/lite checkout -q p$b; cd $R/bench; echo "::notice::building $b"; touch /tmp/lite/crates/*/src/*.rs; cargo +1.99.1 build --release --bins --examples --target-dir /tmp/t 2>/tmp/log || { grep -A6 '^error' /tmp/log | head -c 3000 | sed ':a;N;$!ba;s/\n/%0A/g;s/^/::error::/'; exit 1; }; mkdir -p /tmp/b; cp /tmp/t/release/bench /tmp/b/$b; cp /tmp/t/release/examples/set_account /tmp/b/time-$b; done
else
  cd $R/bench
  # Keys are random, and so is the search for an address. Six runs each: what can a line say?
  for b in ${B[@]}; do for n in 1 2 3 4 5 6; do /tmp/b/$b > /tmp/o-$b-$n 2>&1 || echo "::error::$b run $n failed"; done; done
  python3 - ${B[@]} <<'P'
import sys
runs={b:[open(f'/tmp/o-{b}-{n}').read().splitlines() for n in range(1,7)] for b in sys.argv[1:]}
M=runs['master']; n=len(M[0]); moves=[i for i in range(n) if len({r[i] for r in M})>1]
print(f'::notice::master: {n} lines, {len(moves)} change from run to run: '+' / '.join(M[0][i].strip()[:110] for i in moves[:4]))
for b,R in runs.items():
    bad=[i for i in range(n) if i not in moves and any(len(r)!=n or r[i]!=M[0][i] for r in R)]
    print(f'::notice::{b}: 6 runs, {len(bad)} fixed lines differ from master '+' / '.join(R[0][i].strip()[:120]+' <> '+M[0][i].strip()[:120] for i in bad[:3]))
P
  for round in 1 2 3 4 5; do for b in ${B[@]}; do /tmp/b/time-$b >> /tmp/time-$b; done; done
  for b in ${B[@]}; do echo "::notice::set_account ns $b: $(sort -n /tmp/time-$b | tr '\n' ' ')"; done
fi
