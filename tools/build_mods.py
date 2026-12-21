"""Build data/mods.json from a Modrinth modpack.

Usage (from the StanCraft folder):
    python tools/build_mods.py path/to/StanCraft-0.2.0.mrpack
    python tools/build_mods.py path/to/modrinth.index.json

What it does:
  1. Reads modrinth.index.json (directly, or from inside the .mrpack, which is a zip).
  2. Keeps the files under mods/ and finds each one's Modrinth project id in its download URL.
  3. Asks the Modrinth API for each project's name, one-line description and link.
  4. Writes data/mods.json. French descriptions already in that file are kept (matched by
     project id), so you only translate new mods.

Only the Python standard library is used. The site never runs this: it just reads the JSON.
"""

import argparse
import json
import re
import sys
import urllib.parse
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

API = "https://api.modrinth.com/v2/projects"
USER_AGENT = "StanCraft-site-tools/1.0 (mod list generator)"
PROJECT_ID = re.compile(r"cdn\.modrinth\.com/data/([A-Za-z0-9]{8})/")
SKIP_CATEGORIES = {"forge", "neoforge", "fabric", "quilt", "minecraft", "datapack"}

ROOT = Path(__file__).resolve().parent.parent


def read_index(path: Path) -> dict:
    if path.suffix == ".mrpack" or zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            return json.loads(z.read("modrinth.index.json").decode("utf-8"))
    return json.loads(path.read_text(encoding="utf-8"))


def fetch_projects(ids: list[str]) -> dict[str, dict]:
    found = {}
    for start in range(0, len(ids), 100):
        chunk = ids[start:start + 100]
        url = API + "?ids=" + urllib.parse.quote(json.dumps(chunk))
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=30) as resp:
            for project in json.load(resp):
                found[project["id"]] = project
    return found


def side_of(env: dict | None) -> str:
    env = env or {}
    if env.get("server") == "unsupported":
        return "client"
    if env.get("client") == "unsupported":
        return "server"
    return "both"


def nice_name(file_path: str) -> str:
    stem = Path(file_path).stem
    stem = re.sub(r"[-_+]?(mc)?\d[\w.+-]*$", "", stem)  # drop version numbers
    return stem.replace("-", " ").replace("_", " ").strip().title() or Path(file_path).name


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("pack", type=Path, help=".mrpack file or modrinth.index.json")
    parser.add_argument("--out", type=Path, default=ROOT / "data" / "mods.json")
    parser.add_argument("--placeholder", action="store_true", help="mark the list as an example on the site")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # Windows consoles

    index = read_index(args.pack)
    old = {}
    if args.out.exists():
        for mod in json.loads(args.out.read_text(encoding="utf-8")).get("mods", []):
            old[mod.get("id") or mod["name"]] = mod

    files = [f for f in index.get("files", []) if f["path"].startswith("mods/")]
    ids = []
    for f in files:
        match = next((PROJECT_ID.search(u) for u in f.get("downloads", []) if PROJECT_ID.search(u)), None)
        f["_id"] = match.group(1) if match else None
        if f["_id"] and f["_id"] not in ids:
            ids.append(f["_id"])

    projects = fetch_projects(ids) if ids else {}

    mods, seen = [], set()
    for f in files:
        pid = f["_id"]
        if pid and pid in seen:
            continue
        seen.add(pid)
        p = projects.get(pid) if pid else None
        key = pid or nice_name(f["path"])
        previous = old.get(key, {})
        description = dict(previous.get("description", {}))
        if p:
            description["en"] = p["description"].strip()
            entry = {
                "id": pid,
                "name": p["title"].strip(),
                "url": f"https://modrinth.com/{p['project_type']}/{p['slug']}",
                "categories": [c for c in p.get("categories", []) if c not in SKIP_CATEGORIES][:3],
            }
        else:
            entry = {"id": None, "name": previous.get("name") or nice_name(f["path"]), "url": previous.get("url", ""), "categories": previous.get("categories", [])}
            description.setdefault("en", "")
        entry["description"] = description
        entry["side"] = side_of(f.get("env"))
        mods.append(entry)

    mods.sort(key=lambda m: m["name"].casefold())
    deps = index.get("dependencies", {})
    loader = next((k for k in ("neoforge", "forge", "fabric-loader", "quilt-loader") if k in deps), None)
    out = {
        "placeholder": args.placeholder,
        "generated": date.today().isoformat(),
        "pack": {"name": index.get("name"), "version": index.get("versionId"),
                 "minecraft": deps.get("minecraft"), "loader": loader, "loaderVersion": deps.get(loader)},
        "mods": mods,
    }
    args.out.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    missing_fr = [m["name"] for m in mods if not m["description"].get("fr")]
    print(f"Wrote {len(mods)} mods to {args.out}")
    print(f"Pack: {index.get('name')} {index.get('versionId')} · Minecraft {deps.get('minecraft')} · {loader} {deps.get(loader)}")
    print("  -> copy these into config.js (modpack) if they changed.")
    if missing_fr:
        print(f"{len(missing_fr)} mods have no French description yet (English is shown): " + ", ".join(missing_fr))
    return 0


if __name__ == "__main__":
    sys.exit(main())
