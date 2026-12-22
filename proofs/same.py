"""Checks that the proven rules and the rules in the deployed program are the same code."""
import re, sys
from pathlib import Path

root = Path(__file__).parent.parent

def functions(text):
    text = re.sub(r"//.*", "", text)
    text = re.sub(r"^\s*(ensures|requires)\b.*\}\s*$", "", text, flags=re.M)
    found = re.findall(r"^(?:pub )?fn (\w+)([^{]*)\{\n(.*?)\n\}", text, flags=re.S | re.M)
    return {name: " ".join((head + "{" + body).split()) for name, head, body in found}

def same(proof, code, reads):
    """`reads` are the functions whose bodies differ on purpose."""
    proven, used = (functions((root / p).read_text()) for p in (proof, code))
    if not proven or not set(proven) <= set(used):
        sys.exit(f"{proof} proves what {code} doesn't have: {set(proven) - set(used)}")
    for name in proven:
        a, b = proven[name], used[name]
        if name in reads:
            a, b = a.split("{")[0], b.split("{")[0]
        if a != b:
            sys.exit(f"{name} differs:\n  proven: {a}\n  used:   {b}")
    print("same code:", ", ".join(n for n in proven if n not in reads), "| trusted reads:", ", ".join(reads) or "none", "| not proven:", ", ".join(set(used) - set(proven)) or "none")

same("proofs/rules/src/lib.rt", "rules.rs", [])
same("proofs/walk/src/lib.rt", "sdk/src/walk.rs", ["byte", "word"])
