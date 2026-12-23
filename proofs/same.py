"""Checks that the proven rules and the rules in the deployed program are the same code."""
import re, sys
from pathlib import Path

root = Path(__file__).parent.parent

def functions(text):
    text = re.sub(r"//.*", "", text)
    text = re.sub(r"^\s*(ensures|requires)\b.*\}\s*$", "", text, flags=re.M)
    found = re.findall(r"^(?:pub )?fn (\w+)([^{]*)\{\n(.*?)\n\}", text, flags=re.S | re.M)
    return {name: " ".join((head + "{" + body).split()) for name, head, body in found}

def constants(text):
    return dict(re.findall(r"^(?:pub )?const (\w+): (\w+ = [^;]+);", text, flags=re.M))

def same(proof, code, reads, also=()):
    """`reads` are the functions whose bodies differ on purpose. `also` has the rest of the code."""
    texts = [(root / proof).read_text(), "\n".join((root / p).read_text() for p in (code, *also))]
    proven, used = map(functions, texts)
    fixed, given = map(constants, texts)
    for name, value in fixed.items():
        if given.get(name) != value:
            sys.exit(f"{name} differs: proven with {value}, used with {given.get(name)}")
    if not proven or not set(proven) <= set(used):
        sys.exit(f"{proof} proves what {code} doesn't have: {set(proven) - set(used)}")
    for name in proven:
        a, b = proven[name], used[name]
        if name in reads:
            a, b = a.split("{")[0], b.split("{")[0]
        if a != b:
            sys.exit(f"{name} differs:\n  proven: {a}\n  used:   {b}")
    print("same code:", ", ".join(n for n in proven if n not in reads), "| trusted reads:", ", ".join(reads) or "none", "| not proven:", ", ".join(set(used) - set(proven)) or "none")

same("proofs/rules/src/lib.rt", "rules.rt", [])
same("proofs/walk/src/lib.rt", "sdk/src/walk.rt", ["byte", "word"])
same("proofs/checks/src/lib.rt", "vault-rat/src/checks.rt", ["refuse", "equal", "zero"], ["rules.rt", "sdk/src/lib.rt"])
same("proofs/curve/src/lib.rt", "launchpad/curve.rt", [])
same("proofs/extensions/src/lib.rt", "sdk/src/extensions.rt", [])
same("proofs/escrow/src/lib.rt", "escrow/src/checks.rt", ["refuse", "same"], ["sdk/src/lib.rt"])
