#!/usr/bin/env bash
# Runs a command. If it fails, its errors go where GitHub shows them without signing in.
"$@" > /tmp/log 2>&1 && ! grep -q "declaration uses" /tmp/log && { tail -5 /tmp/log; exit 0; }
said=$(grep -Ev 'PASSED|Replayed' /tmp/log | awk '/(^|[^a-zA-Z])error[ :(]|FAIL|sorry/{n=22} n-->0{print; some=1} {last[NR%40]=$0} END{if(!some) for(i=1;i<=40;i++) print last[(NR+i)%40]}' | head -c 8000)
said=${said//'%'/%25}
echo "::error::$* failed: ${said//$'\n'/%0A}"; exit 1
