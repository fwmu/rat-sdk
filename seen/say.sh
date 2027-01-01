#!/usr/bin/env bash
# Runs a command. If it fails, its errors go where GitHub shows them without signing in.
"$@" > /tmp/log 2>&1 && ! grep -q "declaration uses" /tmp/log && { tail -5 /tmp/log; exit 0; }
{ grep -q 'error' /tmp/log && awk '/error|sorry/{n=22} n-->0' /tmp/log || tail -60 /tmp/log; } | head -c 8000 | sed ':a;N;$!ba;s/%/%25/g;s/\n/%0A/g;s/^/::error::/'
echo; exit 1
