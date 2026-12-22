"""Starts a Solana program written in Rattle."""
import re
import shutil
import sys
from pathlib import Path


def main():
    name = sys.argv[1] if len(sys.argv) == 2 else ""
    if not re.fullmatch("[a-z][a-z0-9-]*", name):
        sys.exit("Usage: rat-sdk my-program\nA name has small letters, digits and dashes, and starts with a letter.")
    new = Path(name)
    if new.exists():
        sys.exit(f"{name} already exists.")
    shutil.copytree(Path(__file__).parent / "template", new)
    (new / "gitignore").rename(new / ".gitignore")
    for file in ("Cargo.toml", "README.md"):
        path = new / file
        text = path.read_text().replace("my-program", name).replace("my_program", name.replace("-", "_"))
        path.write_text(text)
    print(f"Made {name}. To build it:\n\n  cd {name}\n  cargo build-sbf --tools-version v1.59")
