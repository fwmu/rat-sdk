"""Checks that the proven rules and the rules in the deployed program are the same code."""
import re, sys
from pathlib import Path

root = Path(__file__).parent.parent

def functions(text):
    text = re.sub(r"//.*", "", text)
    text = re.sub(r"^\s*(ensures|requires)\b.*\}\s*$", "", text, flags=re.M)
    found = re.findall(r"pub fn (\w+)(\([^{]*)\{(.*?)\n\}", text, flags=re.S)
    return {name: " ".join((head + "{" + body).split()) for name, head, body in found}

proven = functions((root / "proofs/rules/src/lib.rt").read_text())
used = functions((root / "rules.rs").read_text())
assert set(proven) == {"after_deposit", "after_withdraw"}, proven.keys()
for name, code in proven.items():
    if used.get(name) != code:
        sys.exit(f"{name} differs:\n  proven: {code}\n  used:   {used.get(name)}")
print("same code:", ", ".join(proven))
