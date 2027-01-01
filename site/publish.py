"""Puts the website on Cloudflare, without waiting for CI: python3 site/publish.py [--live]
Without --live it goes to a test address.

The numbers, the programs and the piggy bank's rules are those of the last commit that passed every
check. CI still puts its own build on GitHub Pages, and this takes them from there."""
import hashlib, json, os, re, subprocess, sys, tempfile
from pathlib import Path

here = Path(__file__).parent
ACCOUNT = "e22a7b76eab6f3793545a2608cf2f98b"

def get(path):
    # From GitHub itself. ratsdk.fun is the site that this script changes.
    return subprocess.run(["curl", "-sSf", "--retry", "3", "--resolve", "ratsdk.fun:443:185.199.108.153", f"https://ratsdk.fun/{path}"], check=True, capture_output=True).stdout

home = get("").decode()
data = json.loads(re.search(r'id="data">(.*?)</script>', home, re.S)[1])
commit = re.search(r"Measured at commit <a href=\"[^\"]*/commit/([0-9a-f]{40})", home)[1]
price = json.loads(subprocess.run(["curl", "-sSf", "--retry", "3", "https://api.coinbase.com/v2/prices/SOL-USD/spot"], check=True, capture_output=True).stdout)["data"]["amount"]

with tempfile.TemporaryDirectory() as folder:
    folder = Path(folder)
    (folder / "results.json").write_text(json.dumps(data["vaults"]))
    (folder / "launchpad.json").write_text(json.dumps(data["pads"]))
    (folder / "piggy.wasm").write_bytes(get("piggy/rules.wasm"))
    (folder / "programs").mkdir()
    for line in get("programs/SHA256SUMS").decode().splitlines():
        sha, file = line.split()
        assert re.fullmatch(r"\w+\.so", file)
        program = get(f"programs/{file}")
        assert hashlib.sha256(program).hexdigest() == sha, file
        (folder / "programs" / file).write_bytes(program)
    subprocess.run([sys.executable, str(here / "build.py"), str(folder / "results.json"), price], check=True, env=os.environ | {"GITHUB_SHA": commit, "CI": "1"})

# The rules in the browser have to be the ones in the source.
assert not subprocess.run(["git", "diff", "--name-only", commit, "--", "piggy"], check=True, capture_output=True, cwd=here).stdout, "the piggy bank changed after its rules were compiled. Wait for CI"
print("numbers from", commit[:7])
branch = "main" if "--live" in sys.argv else "test"
for folder, project in {"out": "ratsdk", "out-launch": "ratsdk-launch"}.items():
    subprocess.run(["wrangler", "pages", "deploy", str(here / folder), "--project-name", project, "--branch", branch, "--commit-dirty=true"], check=True, cwd=here / "launch-pages" if project == "ratsdk-launch" else None, env=os.environ | {"CLOUDFLARE_ACCOUNT_ID": ACCOUNT})
