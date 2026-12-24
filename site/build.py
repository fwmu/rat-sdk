"""Builds the website from the benchmark's results and the price of SOL in dollars:
python3 site/build.py bench/results.json 57.36
It also reads launchpad.json, from the same folder."""
import datetime, hashlib, html, json, os, shutil, sys
from pathlib import Path

here = Path(__file__).parent
rows = json.loads(Path(sys.argv[1]).read_text())
pads = json.loads(Path(sys.argv[1]).with_name("launchpad.json").read_text())
whole = [r for r in rows if "withdraw" in r]  # Rootbit's vault has no withdraw, so it has no total
price = float(sys.argv[2])
commit = os.environ.get("GITHUB_SHA", "")
REPO = "https://github.com/fwmu/rat-sdk"
LOGO = {"rat-sdk": "logo.svg", "Pinocchio, r2": "logos/pinocchio.png"}
LINK = {
    "rat-sdk": REPO,
    "Pinocchio": "https://github.com/anza-xyz/pinocchio",
    "Pinocchio, r2": "https://github.com/anza-xyz/pinocchio",
    "Quasar": "https://github.com/blueshift-gg/quasar",
    "Steel": "https://github.com/regolith-labs/steel",
    "solana-program": "https://github.com/anza-xyz/solana-sdk",
    "Rootbit": "https://github.com/SrMessiSOL/rootbit",
    "Anchor": "https://github.com/otter-sec/anchor",
}
SIZES = ["bytes", "lamports"]
columns = ["open", "deposit", "withdraw"] + SIZES
pad_columns = ["create", "buy", "sell"] + SIZES
lowest = lambda rows, columns: {c: min(r[c] for r in rows if c in r) for c in columns}
best, pad_best = lowest(rows, columns), lowest(pads, pad_columns)
rows.sort(key=lambda r: r["open"] + r["deposit"])

def name(r):
    n = html.escape(r["name"])
    logo = LOGO.get(r["name"], f"logos/{r['name'].lower()}.png")
    return f'<th scope="row"><div><img src="{logo}" alt="" width="24" height="24"><span><a href="{LINK[r["name"]]}">{n}</a> <small>{html.escape(r["version"])}</small></span></div></th>'

def number(r, c, best):
    if c not in r:  # One note covers the size and both costs.
        return {"withdraw": '<td class="none">can’t yet</td>', "bytes": '<td class="none" colspan="3">not the full vault</td>'}.get(c, "")
    text = f"{r[c] / 1e9:.5f}" if c == "lamports" else f"{r[c]:,}"
    return f'<td class="best">{text}</td>' if r[c] == best[c] else f"<td>{text}</td>"

def dollars(r, best):
    if "lamports" not in r:
        return ""
    text, lowest = (f"${n / 1e9 * price:,.2f}" for n in (r["lamports"], best["lamports"]))
    return f'<td class="best">{text}</td>' if text == lowest else f"<td>{text}</td>"

def table(head, body):
    head = "".join(f'<th scope="col">{h}</th>' for h in head)
    return f'<div class="wide"><table><thead><tr>{head}</tr></thead><tbody>{"".join(f"<tr>{b}</tr>" for b in body)}</tbody></table></div>'

results = table(
    ["", "Open", "Deposit", "Withdraw", "Bytes", "SOL to deploy", "In dollars"],
    [name(r) + "".join(number(r, c, best) for c in columns) + dollars(r, best) for r in rows],
)
launchpad = table(
    ["", "Create", "Buy", "Sell", "Bytes", "SOL to deploy", "In dollars"],
    [name(r) + "".join(number(r, c, pad_best) for c in pad_columns) + dollars(r, pad_best) for r in pads],
)
word = lambda yes: '<td class="best">refused</td>' if yes else "<td>accepted</td>"
strict = table(
    ["", "Extra account", "Repeated account"],
    [name(r) + word(r["refuses_extra"]) + word(r["refuses_repeated"]) for r in rows],
)
attacks = min(r["attacks_refused"] for r in whole)
measured = f' Measured at commit <a href="{REPO}/commit/{commit}">{commit[:7]}</a>.' if commit else ""

today = datetime.date.today()
rootbit = next((f'{r["open_bytes"]:,} and {r["deposit_bytes"]:,} bytes' for r in rows if "open_bytes" in r), "")
page = (here / "page.html").read_text()
for key, value in {"PRICE": f"${price:,.2f} on {today:%B} {today.day}, {today.year}", "ROOTBIT": rootbit, "RESULTS": results, "LAUNCHPAD": launchpad, "PAD_ATTACKS": str(min(r["attacks_refused"] for r in pads)), "STRICT": strict, "ATTACKS": str(attacks), "MEASURED": measured}.items():
    page = page.replace("{{" + key + "}}", value)
assert "{{" not in page

out = here / "out"
shutil.rmtree(out, ignore_errors=True)
shutil.copytree(here / "logos", out / "logos")
for logo in ("logo.svg", "logo.png"):
    shutil.copy(here.parent / "assets" / logo, out / logo)
(out / "index.html").write_text(page)

# The programs this build made, to download. Only CI has them.
built = Path(sys.argv[1]).with_name("programs")
PROGRAMS = [
    ("vault_rat", "Vault", "holds one user’s SOL", "vault-rat", "main.rs"),
    ("vault_token", "Token vault", "the same for a coin", "vault-token", "tokens.rs"),
    ("escrow", "Escrow", "swaps one coin for another", "escrow", "escrow.rs"),
    ("staking", "Staking", "locks SOL and pays a reward coin", "staking", "staking.rs"),
    ("launchpad_rat", "Launchpad", "sells a new coin on a curve", "launchpad/rat", "launchpad.rs"),
    ("probe", "Probe", "calls the rest of the library", "bench/probe", "escrow.rs"),
]
if built.is_dir():
    (out / "programs").mkdir()
    body, sums = [], []
    for file, title, what, source, test in PROGRAMS:
        data = (built / f"{file}.so").read_bytes()
        assert int.from_bytes(data[48:52], "little") == 3, f"{file} is not SBPF v3"
        (out / "programs" / f"{file}.so").write_bytes(data)
        sums.append(f"{hashlib.sha256(data).hexdigest()}  {file}.so")
        body.append(
            f'<th scope="row">{title} <small>{what}</small></th><td>{len(data):,}</td>'
            f'<td><a href="{REPO}/tree/{commit or "main"}/{source}">source</a></td>'
            f'<td><a href="{REPO}/blob/{commit or "main"}/bench/src/{test}">tests</a></td>'
            f'<td><a href="{file}.so" download>{file}.so</a></td>'
        )
    sums = "\n".join(sums)
    (out / "programs" / "SHA256SUMS").write_text(sums + "\n")
    listing = (here / "programs.html").read_text()
    style = page[page.index("<style>"):page.index("</style>") + 8]
    at = f'<a href="{REPO}/commit/{commit}">{commit[:7]}</a>' if commit else "main"
    for key, value in {"STYLE": style, "PROGRAMS": table(["", "Bytes", "", "", ""], body), "SUMS": sums, "COMMIT": at, "CHECKOUT": commit[:7] or "main"}.items():
        listing = listing.replace("{{" + key + "}}", value)
    assert "{{" not in listing
    (out / "programs" / "index.html").write_text(listing)
