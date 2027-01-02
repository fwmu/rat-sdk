"""Builds the website from the benchmark's results and the price of SOL in dollars:
python3 site/build.py bench/results.json 57.36
It also reads launchpad.json, from the same folder."""
import datetime, hashlib, html, json, os, re, shutil, sys
from pathlib import Path

here = Path(__file__).parent
rows = json.loads(Path(sys.argv[1]).read_text())
pads = json.loads(Path(sys.argv[1]).with_name("launchpad.json").read_text())
whole = [r for r in rows if "withdraw" in r]  # Rootbit's vault has no withdraw, so it has no total
price = float(sys.argv[2])
commit = os.environ.get("GITHUB_SHA", "")
REPO = "https://github.com/fwmu/rat-sdk"
LOGO = {"rat-sdk": "logo.svg", "Blood": "logos/blood.svg", "Lean": "logos/lean.png", "Pinocchio, r2": "logos/pinocchio.png"}
LINK = {
    "rat-sdk": REPO,
    "Pinocchio": "https://github.com/anza-xyz/pinocchio",
    "Pinocchio, r2": "https://github.com/anza-xyz/pinocchio",
    "Quasar": "https://github.com/blueshift-gg/quasar",
    "Steel": "https://github.com/regolith-labs/steel",
    "solana-program": "https://github.com/anza-xyz/solana-sdk",
    "Rootbit": "https://github.com/SrMessiSOL/rootbit",
    "Blood": "https://github.com/GausPeerzade/blood-solana",
    "Lean": "https://github.com/aeyakovenko/lean-svm",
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

# The staking rules as they ship. Each edit is one that CI makes, and the part it changes is a button.
rules = (here.parent / "staking/src/rules.rt").read_text()
check = (here.parent / ".github/workflows/check.yml").read_text()
broken = re.findall(r"^ +broken (\w+) (\w+) '(.*?)'(?: '|$)", check, flags=re.M)
assert len(broken) == len(re.findall(r"^ +broken \w+ \w+ ", check, flags=re.M))
BREAKS = [  # function, the part that changes, what CI's edit starts with
    ("may_stake", "!signed", "0,/if !signed/"),
    ("may_stake", "lamports == 0 || ", "s/lamports == 0"),
    ("may_stake", "lock < least_lock || ", "s/lock < least_lock"),
    ("time_staked", "now.saturating_sub(since)", "s/now.saturating_sub"),
    ("time_staked", "time < lock || ", "s/if time < lock || time < 0/"),
    ("time_staked", "MOST_TIME as u64", "s/MOST_TIME as u64"),
    ("reward", " + lock * bonus", "s/ + lock"),
    ("reward", "time as u128 * lamports as u128", "s/time as u128"),
    ("reward", "10_000_000_000_000", "s/as u128 "),
]
code = []
for fn in ("may_stake", "time_staked", "reward"):
    text = html.escape(re.search(rf"^pub fn {fn}\(.*?^}}", rules, flags=re.S | re.M)[0], quote=False)
    for i, (where, part, edit) in enumerate(BREAKS):
        if where == fn:
            assert any(b[0] == "staking" and b[1] == fn and b[2].startswith(edit) for b in broken), f"CI doesn't make the edit {edit}"
            part = html.escape(part, quote=False)
            assert text.count(part) == 1, part
            text = text.replace(part, f'<button type="button" data-break="{i}">{part}</button>')
    code.append(text)
WORDS = "zero one two three four five six seven eight nine ten eleven twelve".split()
data = {"vaults": rows, "pads": pads, "price": price, "logos": {n: LOGO.get(n, f"logos/{n.lower()}.png") for n in LINK}, "broken": [b[:2] for b in broken]}

today = datetime.date.today()
rootbit = next((f'{r["open_bytes"]:,} and {r["deposit_bytes"]:,} bytes' for r in rows if "open_bytes" in r), "")
page = (here / "page.html").read_text()
for key, value in {"PRICE": f"${price:,.2f} on {today:%B} {today.day}, {today.year}", "ROOTBIT": rootbit, "RESULTS": results, "LAUNCHPAD": launchpad, "PAD_ATTACKS": str(min(r["attacks_refused"] for r in pads)), "STRICT": strict, "ATTACKS": str(attacks), "MEASURED": measured, "RULES": "\n\n".join(code), "BREAKS": WORDS[len(BREAKS)], "BROKEN": str(len(broken)), "DATA": json.dumps(data).replace("<", "\\u003c")}.items():
    page = page.replace("{{" + key + "}}", value)
assert "{{" not in page

out = here / "out"
shutil.rmtree(out, ignore_errors=True)
shutil.copytree(here / "logos", out / "logos")
for logo in ("logo.svg", "logo.png"):
    shutil.copy(here.parent / "assets" / logo, out / logo)
(out / "index.html").write_text(page)
for file in ("app.js", "theme.js", "card.png"):
    shutil.copy(here / file, out / file)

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
        binary = (built / f"{file}.so").read_bytes()
        assert int.from_bytes(binary[48:52], "little") == 3, f"{file} is not SBPF v3"
        (out / "programs" / f"{file}.so").write_bytes(binary)
        sums.append(f"{hashlib.sha256(binary).hexdigest()}  {file}.so")
        body.append(
            f'<th scope="row">{title} <small>{what}</small></th><td>{len(binary):,}</td>'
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

# The page that ports Anchor programs, and what a project from it starts with.
(out / "port").mkdir()
style = page[page.index("<style>"):page.index("</style>") + 8]
(out / "port" / "index.html").write_text((here / "port.html").read_text().replace("{{STYLE}}", style))
for file, to in {"port.js": "port.js", "port-page.js": "page.js", "zip.js": "zip.js", "port-card.png": "card.png"}.items():
    shutil.copy(here / file, out / "port" / to)
start = here.parent / "ports/counter"
manifest = (start / "Cargo.toml").read_text()
at = f'git = "{REPO}", ' + (f'rev = "{commit}"' if commit else 'branch = "main"')
manifest, n = re.subn(r'path = "../../[\w-]+"', at, re.sub(r'(?m)^name = .*$', 'name = "NAME"', manifest))
assert n == 2
(out / "port" / "Cargo.toml.txt").write_text(manifest)
for file in ("build.rs", "solana.rs"):
    shutil.copy(start / file, out / "port" / f"{file}.txt")

# The guide. Its code comes from the files that CI tests and proves.
def paint(line):
    if line.lstrip().startswith("//"):
        return f'<span class="c">{html.escape(line)}</span>'
    line = html.escape(line, quote=False)
    if line.lstrip().startswith("ensures "):
        return f'<span class="p">{line}</span>'
    return re.sub(r"\b(fn|let|mut|pub|struct|use|mod|const|if|return|await|async)\b", r'<span class="k">\1</span>', line)

def code(match):
    name, want = match.group(1), html.unescape(match.group(2))
    where, file = name.split("/")
    folder = here.parent / {"blank": "starter/blank", "jar": "learn/jar"}[where]
    lines = (folder / ("" if file == "test.js" else "src") / file).read_text().rstrip("\n").split("\n")
    if want == "#top":
        first, last = 0, next(i for i, l in enumerate(lines) if l.startswith("state!")) - 2
    elif want == "#all":
        first, last = 0, len(lines) - 1
    else:
        first = next(i for i, l in enumerate(lines) if l.startswith(want))
        last = next(i for i in range(first, len(lines)) if lines[i] in ("}", "});"))
        while lines[first - 1].startswith("//"):
            first -= 1
    shown = "\n".join(map(paint, lines[first : last + 1]))
    return f'<div class="file"><span>{file if file == "test.js" else "src/" + file}</span><pre><code>{shown}</code></pre></div>'
(out / "learn").mkdir()
learn, pieces = re.subn(r"<!--code (\S+?)\|(.+?)-->", code, (here / "learn.html").read_text())
assert pieces == 10
(out / "learn" / "index.html").write_text(learn.replace("{{STYLE}}", style))
shutil.copy(here / "learn-card.png", out / "learn" / "card.png")

# The same guide for someone's coding agent, with what the library really has.
def signatures():
    wanted = {"input": "Account", "args": "Args", "state": "Account", "system": "system", "sysvar": "sysvar", "pda": "pda", "token": "token", "log": "log"}
    newer = {"start", "u16", "rest"}  # not in the version on crates.io yet
    for file, prefix in wanted.items():
        text = (here.parent / "sdk/src" / f"{file}.rt").read_text()
        text = text.split("impl Account {", 1)[1] if prefix == "Account" else text
        text = text.split("\n}\n", 1)[0] if prefix == "Account" else text
        yield f"// {prefix}"
        for item in re.findall(r"(?:[ \t]*///[^\n]*\n)*pub (?:struct (?:Clock|Holding|Coin)\b[^}]*\}|const (?:MINT_SPACE|ACCOUNT_SPACE|TOKEN|SYSTEM|ASSOCIATED)\b[^=;]*)", text):
            yield from item.removeprefix("pub ").strip().replace("\npub ", "\n").split("\n")
        for about, line in re.findall(r"((?:[ \t]*///[^\n]*\n)*)(?:[ \t]*#\[[^\n]*\n)*[ \t]*(pub (?:const |unsafe )*fn [^{]*?)\s*\{", text):
            name = re.search(r"fn (\w+)", line).group(1)
            if name in newer:
                continue
            yield from (l.strip() for l in about.splitlines())
            yield re.sub(r",? \)", ")", re.sub(r"\s+", " ", line).replace("( ", "(")).removeprefix("pub ") + ";"
        yield ""
agent = (here / "agent.md").read_text().replace("{{API}}", "\n".join(signatures()).strip())
agent = re.sub(r"\{\{(jar/\S+)\}\}", lambda m: (here.parent / "learn" / m.group(1)).read_text().strip(), agent)
assert "{{" not in agent
(out / "learn" / "agent.md").write_text(agent)
(out / "llms.txt").write_text("# rat-sdk\n\n> A small library for writing Solana programs in Rattle, a language that can prove code. Experimental and unaudited.\n\n- [Write a program](https://ratsdk.fun/learn/agent.md): the rules, every function, and a whole program with its tests\n- [Source](https://github.com/fwmu/rat-sdk)\n")

(out / "404.html").write_text((here / "404.html").read_text().replace("{{STYLE}}", style))

# The rules that `npx rat-sdk add` puts in a program.
def part(match):
    rule = re.sub(r"(?m)^//!.*\n", "", (here.parent / "starter/parts" / f"{match.group(1)}.rt").read_text()).strip()
    shown = "\n".join(map(paint, rule.split("\n")))
    return f'<div class="file"><span>npx rat-sdk add {match.group(1)}</span><pre><code>{shown}</code></pre></div>'
(out / "parts").mkdir()
parts, n = re.subn(r"<!--part (\w+)-->", part, (here / "parts.html").read_text())
assert n == len(list((here.parent / "starter/parts").glob("*.rt")))
(out / "parts" / "index.html").write_text(parts.replace("{{STYLE}}", style))
shutil.copy(here / "parts-card.png", out / "parts" / "card.png")

# How many of the programs in use are on sBPF v3. bench/versions.mjs writes data.json.
(out / "v3").mkdir()
(out / "v3" / "index.html").write_text((here / "v3.html").read_text().replace("{{STYLE}}", style))
for file in ("page.js", "data.json", "card.png"):
    shutil.copy(here / "v3" / file, out / "v3" / file)

# How fat is your program?
(out / "fat").mkdir()
(out / "fat" / "index.html").write_text((here / "fat.html").read_text().replace("{{STYLE}}", style))
for file in ("weigh.js", "inside.js", "scene.js", "page.js"):
    shutil.copy(here / "fat" / file, out / "fat" / file)
shutil.copy(here / "fat-card.png", out / "fat" / "card.png")

# How hungry is your program?
(out / "hungry").mkdir()
(out / "hungry" / "index.html").write_text((here / "hungry.html").read_text().replace("{{STYLE}}", style))
for file in ["page.js", "count.js"]:
    shutil.copy(here / "hungry" / file, out / "hungry" / file)
shutil.copy(here / "hungry-card.png", out / "hungry" / "card.png")

# Rob an AI agent's allowance
(out / "allowance").mkdir()
# The prize on mainnet shows up once its agent's key is in here for everyone.
key = here / "allowance" / "prize-key.json"
prize = (here / "allowance" / "prize.html").read_text().replace("{{KEY}}", key.read_text().strip()) if key.exists() else ""
(out / "allowance" / "index.html").write_text((here / "allowance.html").read_text().replace("{{STYLE}}", style).replace("{{PRIZE}}", prize))
if prize:
    shutil.copy(here / "allowance" / "prize.js", out / "allowance" / "prize.js")
for file in ["page.js", "rob.js"]:
    shutil.copy(here / "allowance" / file, out / "allowance" / file)
shutil.copy(here / "allowance-card.png", out / "allowance" / "card.png")

# Rat Run, the game
(out / "run").mkdir()
(out / "run" / "index.html").write_text((here / "run.html").read_text().replace("{{STYLE}}", style))
for file in ["page.js", "draw.js", "model.js", "chain.js", "wallet.js", "config.json"]:
    shutil.copy(here / "run" / file, out / "run" / file)
shutil.copytree(here / "run" / "lib", out / "run" / "lib")
shutil.copy(here / "run-card.png", out / "run" / "card.png")

# The pit, where snakes in Solana assembly fight
(out / "pit").mkdir()
(out / "pit" / "index.html").write_text((here / "pit.html").read_text().replace("{{STYLE}}", style).replace("{{PROOF}}", (here / "pit" / "proof.html").read_text()))
for file in ["page.js", "scene.js", "model.js", "compile.js", "config.json"]:
    shutil.copy(here / "pit" / file, out / "pit" / file)
shutil.copy(here / "pit-card.png", out / "pit" / "card.png")

# The launchpad and the lottery, with play money
shutil.copytree(here / "play", out / "play", ignore=shutil.ignore_patterns("*.html"))
for page_name, bytes_ in {"launch": 30976, "lottery": 8544, "quantum": 4064}.items():  # what is on devnet
    shutil.copytree(here / page_name, out / page_name)
    (out / page_name / "index.html").write_text((here / f"{page_name}.html").read_text().replace("{{STYLE}}", style).replace("{{PLAY}}", (here / "play" / "style.html").read_text()).replace("{{BYTES}}", f"{bytes_:,}"))

# The launchpad is a site of its own, launch.ratsdk.fun, on another Pages project. The old address leads there.
shutil.copytree(out / "launch" / "lib", out / "launch-type")
own = here / "out-launch"
shutil.rmtree(own, ignore_errors=True)
shutil.move(out / "launch", own)
shutil.copytree(out / "play", own / "play")
(own / "run" / "lib").mkdir(parents=True)
shutil.copy(here / "run" / "chain.js", own / "run" / "chain.js")
for lib in ("app.js", "mobile.js"):  # the wallets, for mainnet
    shutil.copy(here / "run" / "lib" / lib, own / "run" / "lib" / lib)
shutil.copy(here / "theme.js", own / "theme.js")
shutil.copy(here.parent / "assets" / "logo.svg", own / "logo.svg")
for file in [own / "index.html", *own.glob("*.js")]:  # these moved up a folder
    file.write_text(re.sub(r"""(["'(])\.\./(play|run|theme\.js|logo\.svg)""", r"\1./\2", file.read_text()))
# Wallets ask this small worker for the name and the rat of a coin. Everything else is a file.
(own / "_worker.js").write_text((here / "run" / "chain.js").read_text().replace("export ", "") + (here / "launch" / "rat.js").read_text().replace("export ", "") + (here / "launch-names.js").read_text())
(own / "_routes.json").write_text('{"version":1,"include":["/c/*","/r/*","/i/*"],"exclude":[]}')
shutil.rmtree(own / "lib")
(out / "launch").mkdir()
(out / "launch" / "index.html").write_text('<!doctype html><meta charset="utf-8"><title>Launch</title><link rel="canonical" href="https://launch.ratsdk.fun/"><script>location.replace("https://launch.ratsdk.fun/" + location.hash)</script><meta http-equiv="refresh" content="1;url=https://launch.ratsdk.fun/"><a href="https://launch.ratsdk.fun/">launch.ratsdk.fun</a>')

# Everything in one place, with the numbers of the day in status.json
status, facts = (here / "status.html").read_text(), json.loads((here / "status.json").read_text())
ELSEWHERE = {"hopsol": "https://hopsol.app", "launch": "https://launch.ratsdk.fun/"}
CARDS = [
    ("play", "quantum", "The quantum vault", "It opens with hashes and not with an ordinary key. Try to steal from it.", "Devnet, free"),
    ("play", "launch", "Launch", "Make a play coin, then buy it and sell it on a real curve that turns into a pool.", "Devnet, free"),
    ("play", "lottery", "The lottery", "It runs by itself: nobody holds the pot, and anyone can check the winner.", "Devnet, free"),
    ("play", "pit", "The Pit", "Write a snake in TypeScript, Python or Rust, or build it from blocks. It fights ours on Solana.", "Devnet, free"),
    ("play", "run", "Rat Run", "A running game where you can’t fake your score. Solana replays every move.", "Mainnet and devnet"),
    ("play", "allowance", "Rob this AI agent", "Its real key is public, and the program still guards its money.", "Mainnet, with a prize"),
    ("play", "bounty", "Break the vault, win $500", "1,872 bytes, and all the code is public. The first one in gets paid.", "Devnet, until 28 February 2027"),
    ("play", "piggy", "Piggy bank", "Pick its rules in plain English, then let the thieves in.", "No wallet, no code"),
    ("play", "gameboy", "Game Boy signer", "Send SOL from a Game Boy Color. Its transaction reader is written in Lean.", "In your browser, or download the ROM"),
    ("check", "seen", "What are you approving?", "Paste a Squads proposal, and read what it really does before you vote.", "Squads v4, on mainnet"),
    ("check", "fat", "How fat is your program?", "Paste the address of any Solana program, and a rat weighs it.", "Any program on mainnet"),
    ("check", "hungry", "How hungry is it?", "See how much compute a program eats.", "Any program on mainnet"),
    ("check", "race", "The race", "The same program in six languages, attacked the same way.", "Real measurements"),
    ("build", "learn", "Your first Solana program", "A guide for beginners, from nothing to a program with a proof.", "Start here"),
    ("build", "parts", "Pick your rules", "A daily limit, a second signer, a time lock or an heir. One command writes it all.", "Proven rules"),
    ("build", "port", "Move an Anchor program", "Paste your code and get a start in rat-sdk.", "Stays in your browser"),
    ("build", "twin", "Did the rewrite change anything?", "Run your tests on two builds at once, and see the first difference.", "One command"),
    ("build", "hopsol", "hopSOL", "Liquid staking that hops between pools. A real product, built with rat-sdk.", "Mainnet, no outside audit yet"),
    ("build", "programs", "Built programs", "Download the finished programs, built in public from the source.", "With checksums"),
]
(out / "status").mkdir()
cards = "\n".join(f'<a class="card fr" data-k="{k}" href="{ELSEWHERE.get(to, f"../{to}/")}"><img src="{to}.jpg" alt="" width="640" height="360" loading="lazy"><div><h3>{title}</h3><p>{say}</p><small>{where}</small></div></a>' for k, to, title, say, where in CARDS)
days = [(d, n) for d, n in facts["views"]["days"] if n]; top = max(n for _, n in days); short = lambda n: f"{n / 1000:.1f}K" if n >= 1000 else str(n); day = datetime.date.fromisoformat(facts["date"])
for key, value in {"STYLE": style, "CARDS": cards, "AGE": str((day - datetime.date.fromisoformat(facts["start"])).days + 1), "VIEWS": short(facts["views"]["total"]), "BARS": "".join(f'<div><b>{short(n)}</b><i style="height:{n / top * 70:.1f}%"></i><span>{d}</span></div>' for d, n in days), "BARS_SAY": ", ".join(f"{d} {n:,}" for d, n in days),
                   "FOLLOWERS": str(facts["followers"]), "NPM": f'{facts["npm"]:,}', "REPORTS": str(facts["reports"]), "REPORTERS": str(facts["reporters"]), "MERGED": str(facts["merged"]), "DATE": f"{day.day} {day:%B %Y}", "GIT": "https://github.com/fwmu/rat-sdk/blob/main", "TREE": "https://github.com/fwmu/rat-sdk/tree/main"}.items():
    status = status.replace("{{" + key + "}}", value)
assert "{{" not in status
(out / "status" / "index.html").write_text(status)
shutil.copy(here / "status" / "page.js", out / "status" / "page.js")
for picture in [f"{c[1]}.jpg" for c in CARDS] + ["card.png"]:
    shutil.copy(here / "status" / picture, out / "status" / picture)

# How hopSOL was moved, and the command that checked it.
(out / "twin").mkdir()
(out / "twin" / "index.html").write_text((here / "twin.html").read_text().replace("{{STYLE}}", style))
shutil.copy(here / "twin-card.png", out / "twin" / "card.png")

# The race: the same vaults, one for each language or library.
RACERS = {  # name in the results: what the lane says
    "rat-sdk": ("Rattle", "rat-sdk, ours"),
    "Blood": ("Blood", "blood-solana"),
    "Lean": ("Lean", "lean-svm"),
    "Rootbit": ("Rootbit", "its own language"),
    "Pinocchio, r2": ("Pinocchio", "Rust"),
    "Anchor": ("Anchor", "Rust"),
}
by_name = {r["name"]: r for r in rows}
racers = [by_name[n] | {"label": label, "with": what, "logo": data["logos"][n], "ours": n == "rat-sdk"} for n, (label, what) in RACERS.items() if n in by_name]
assert len(racers) == len(RACERS) or not os.environ.get("CI"), "a racer has no results"
assert all(r["attacks_refused"] == len(r["attacks"]) == 11 for r in racers if "withdraw" in r)
(out / "race").mkdir()
race = (here / "race.html").read_text()
race_table = results.replace('src="', 'src="../')
for key, value in {"STYLE": style, "TABLE": race_table, "PRICE": f"${price:,.2f} on {today:%B} {today.day}, {today.year}", "MEASURED": measured.strip(), "DATA": json.dumps(racers).replace("<", "\\u003c")}.items():
    race = race.replace("{{" + key + "}}", value)
assert "{{" not in race
(out / "race" / "index.html").write_text(race)
shutil.copy(here / "race-page.js", out / "race" / "page.js")
shutil.copy(here / "race-card.png", out / "race" / "card.png")

# The piggy bank. It runs the proven rules, which CI compiles for the browser.
wasm = Path(sys.argv[1]).with_name("piggy.wasm")
assert wasm.exists() or not os.environ.get("CI"), "the piggy bank has no rules"
(out / "piggy").mkdir()
(out / "piggy" / "index.html").write_text((here / "piggy.html").read_text().replace("{{STYLE}}", style))
shutil.copy(here / "piggy-page.js", out / "piggy" / "page.js")
shutil.copy(here / "piggy-scene.js", out / "piggy" / "scene.js")
shutil.copy(here / "piggy-card.png", out / "piggy" / "card.png")
if wasm.exists():
    shutil.copy(wasm, out / "piggy" / "rules.wasm")

# The Game Boy signer. Its ROM and emulator come from github.com/fwmu/gameboy-signer.
(out / "gameboy").mkdir()
(out / "gameboy" / "index.html").write_text((here / "gameboy.html").read_text().replace("{{STYLE}}", style))
shutil.copy(here / "gameboy-page.js", out / "gameboy" / "page.js")
for f in ("gb.js", "cable.js", "signer.gb", "signer.json", "card.png"):
    shutil.copy(here / "gameboy" / f, out / "gameboy" / f)

# Seen: what a multisig proposal really does.
(out / "seen").mkdir()
(out / "seen" / "index.html").write_text((here / "seen.html").read_text().replace("{{STYLE}}", style))
for f in ("page.js", "read.js", "words.js", "hill.webp", "hill-small.webp", "card.png"):
    shutil.copy(here / "seen" / f, out / "seen" / f)

# The infection: who was picked, what was sent and who bought after that. ~/x-growth/ratsdk/infection writes data.json.
(out / "infection").mkdir()
(out / "infection" / "index.html").write_text((here / "infection.html").read_text().replace("{{STYLE}}", style))
for f in ("page.js", "data.json", "card.png", "candles.json"):
    shutil.copy(here / "infection" / f, out / "infection" / f)
chart = (here / "launch" / "candles.js").read_text(); assert "AXIS = 66" in chart
(out / "infection" / "candles.js").write_text(chart.replace("AXIS = 66", "AXIS = 74"))  # its prices are longer

# The bounty. The page names one file by its size, so it has to be the one that's deployed.
(out / "bounty").mkdir()
(out / "bounty" / "index.html").write_text((here / "bounty.html").read_text().replace("{{STYLE}}", style))
shutil.copy(here / "bounty-page.js", out / "bounty" / "page.js")
shutil.copy(here / "bounty-card.png", out / "bounty" / "card.png")
if built.is_dir():
    assert hashlib.sha256((built / "vault_rat.so").read_bytes()).hexdigest() == "4d9a05be15e72d6ac8c61e81c782ec082c3ea19c4c47711fc8cefe70a501584b", "the vault isn't the one in the bounty any more"

# Browsers and Cloudflare keep a script for hours. Each version gets a file name of its own, so a page never runs with an old one.
stamped = {}
def stamp(file):
    """Copies a script, and those it loads, to a name with its version in it, and returns that name."""
    if file not in stamped:
        code = re.sub(r"""((?:from |import\()["'])(\.[^"'?]*/)([^"'?/]+\.js)(["'])""", lambda m: f"{m[1]}{m[2]}{stamp((file.parent / m[2] / m[3]).resolve())}{m[4]}", file.read_text())
        stamped[file] = f"{file.stem}.{hashlib.sha256(code.encode()).hexdigest()[:10]}.js"
        file.with_name(stamped[file]).write_text(code)
    return stamped[file]
for page in [*out.resolve().rglob("*.html"), *own.resolve().rglob("*.html")]:
    text = page.read_text()
    page.write_text(re.sub(r'(<script\b[^>]*\bsrc=")([^":?]*/)?([^":?/]+\.js)(")', lambda m: f"{m[1]}{m[2] or ''}{stamp((page.parent / (m[2] or '') / m[3]).resolve())}{m[4]}", text))
