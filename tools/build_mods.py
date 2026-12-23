"""Build data/mods.json from a modpack.

Usage (from the StanCraft folder):
    python tools/build_mods.py path/to/instance/mods [--server path/to/server/mods]
    python tools/build_mods.py path/to/StanCraft-0.2.0.mrpack
    python tools/build_mods.py path/to/modrinth.index.json

With a folder of mods (a CurseForge or Prism instance), nothing is downloaded: the name, the
description and the link come from the file each NeoForge mod carries. With --server, the mods that
only one side has are marked. Shortened descriptions end with "...".

With a Modrinth pack:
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
import tomllib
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


LINK_HOSTS = ("curseforge.com", "modrinth.com", "github.com")  # author sites come and go


def short(text: str, limit: int = 140) -> str:
    """The first sentences that fit, on one line."""
    if len(text) > limit:  # keep what comes before a list or the credits
        text = next((part for part in re.split(r"\n\s*[-*] |Credits:", text) if part.strip()), "")
    text = " ".join(text.split()).removesuffix(":")
    if len(text) <= limit:
        return text
    cut = max(text.rfind(end, 0, limit) for end in (". ", "! ", "? "))
    return text[:cut + 1] if cut > 20 else text[:limit].rsplit(" ", 1)[0].rstrip(" ,.;:") + "..."


def good_link(url: str) -> str:
    # The old CurseForge addresses now lead to its general Minecraft page.
    url = re.sub(r"^https?://minecraft\.curseforge\.com/projects/", "https://www.curseforge.com/minecraft/mc-mods/", url or "")
    match = re.match(r"https?://([^/]+)(/.+)", url)
    host = match.group(1).lower().removeprefix("www.") if match else ""
    return f"https://{match.group(1)}{match.group(2)}" if any(host == h or host.endswith("." + h) for h in LINK_HOSTS) else ""


def read_folder(folder: Path) -> list[dict]:
    """One entry per .jar, from its META-INF/neoforge.mods.toml."""
    jars = sorted(folder.glob("*.jar"))
    if not jars:
        sys.exit(f"No .jar files in {folder}. Give the 'mods' folder itself. Nothing was changed.")
    entries = []
    for jar in jars:
        mod = {}
        try:
            with zipfile.ZipFile(jar) as z:
                mod = tomllib.loads(z.read("META-INF/neoforge.mods.toml").decode("utf-8-sig"))["mods"][0]
        except (KeyError, IndexError, UnicodeDecodeError, tomllib.TOMLDecodeError, zipfile.BadZipFile) as error:
            print(f"{jar.name}: no readable description ({type(error).__name__})")
        name, text = (mod.get("displayName") or nice_name(jar.name)).strip(), short(mod.get("description", ""))
        entries.append({
            "file": jar.name,
            "id": mod.get("modId"),
            "name": name,
            "url": good_link(mod.get("displayURL", "")),
            "categories": [],
            "description": {"en": "" if text.casefold() == name.casefold() else text},
        })
    return entries


def from_folders(player: Path, server: Path | None, old: dict) -> list[dict]:
    mine = read_folder(player)
    theirs = read_folder(server) if server else mine
    names = {m["file"] for m in mine}, {m["file"] for m in theirs}
    mods = mine + [m for m in theirs if m["file"] not in names[0]]
    for m in mods:
        file = m.pop("file")
        m["side"] = "client" if file not in names[1] else "server" if file not in names[0] else "both"
        french = old.get(m["id"] or m["name"], {}).get("description", {}).get("fr")
        if french:
            m["description"]["fr"] = french
    return mods


def write_list(out: Path, pack: dict | None, mods: list[dict], placeholder: bool) -> None:
    mods.sort(key=lambda m: m["name"].casefold())
    data = {"placeholder": placeholder, "generated": date.today().isoformat(), "pack": pack, "mods": mods}
    out.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(mods)} mods to {out}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("pack", type=Path, help="folder of mods, .mrpack file or modrinth.index.json")
    parser.add_argument("--server", type=Path, help="with a folder: the server's mods folder")
    parser.add_argument("--out", type=Path, default=ROOT / "data" / "mods.json")
    parser.add_argument("--placeholder", action="store_true", help="mark the list as an example on the site")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # Windows consoles

    old = {}
    if args.out.exists():
        for mod in json.loads(args.out.read_text(encoding="utf-8")).get("mods", []):
            old[mod.get("id") or mod["name"]] = mod

    if args.pack.is_dir():
        write_list(args.out, None, from_folders(args.pack, args.server, old), args.placeholder)
        return 0

    index = read_index(args.pack)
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

    deps = index.get("dependencies", {})
    loader = next((k for k in ("neoforge", "forge", "fabric-loader", "quilt-loader") if k in deps), None)
    write_list(args.out, {"name": index.get("name"), "version": index.get("versionId"),
                          "minecraft": deps.get("minecraft"), "loader": loader, "loaderVersion": deps.get(loader)},
               mods, args.placeholder)

    missing_fr = [m["name"] for m in mods if not m["description"].get("fr")]
    print(f"Pack: {index.get('name')} {index.get('versionId')} · Minecraft {deps.get('minecraft')} · {loader} {deps.get(loader)}")
    print("  -> copy these into config.js (modpack) if they changed.")
    if missing_fr:
        print(f"{len(missing_fr)} mods have no French description yet (English is shown): " + ", ".join(missing_fr))
    return 0


if __name__ == "__main__":
    sys.exit(main())
