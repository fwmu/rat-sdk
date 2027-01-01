#!/bin/bash
# Our whole benchmark with LiteSVM's main branch and with two of its open pull requests.
set -e; R=$PWD; B=(master 518 508 499)
if [ "$1" = build ]; then
  rm -rf /tmp/lite; git clone -q https://github.com/LiteSVM/litesvm /tmp/lite; cd /tmp/lite; git fetch -q origin pull/518/head:p518 pull/508/head:p508 pull/499/head:p499; git branch pmaster origin/master; git config user.name t; git config user.email t@t
  for n in 518 508 499; do git checkout -q p$n; git merge -q --no-edit origin/master || { echo "::error::merge $n"; exit 1; }; done
  for b in ${B[@]}; do git -C /tmp/lite checkout -q p$b; cd $R/bench; echo "::notice::building $b"; touch /tmp/lite/crates/*/src/*.rs; cargo +1.99.1 build --release --bins --examples --target-dir /tmp/t 2>/tmp/log || { grep -A6 '^error' /tmp/log | head -c 3000 | sed ':a;N;$!ba;s/\n/%0A/g;s/^/::error::/'; exit 1; }; mkdir -p /tmp/b; cp /tmp/t/release/bench /tmp/b/$b; cp /tmp/t/release/examples/set_account /tmp/b/time-$b; done
else
  cd $R/bench
  for b in ${B[@]}; do /tmp/b/$b > /tmp/out-$b 2>&1 && ok=pass || ok=FAIL; echo "::notice::$b $(git -C /tmp/lite rev-parse --short p$b): $ok, $(wc -l < /tmp/out-$b) lines, same as master: $(cmp -s /tmp/out-master /tmp/out-$b && echo yes || echo NO) $(tail -1 /tmp/out-$b | head -c 200)"; done
  for round in 1 2 3 4 5; do for b in ${B[@]}; do /tmp/b/time-$b >> /tmp/time-$b; done; done
  for b in ${B[@]}; do echo "::notice::set_account ns $b: $(sort -n /tmp/time-$b | tr '\n' ' ')"; done
fi
