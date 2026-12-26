#!/usr/bin/env python3
"""Copy one game into its own repository, self-contained: the game + kit + party (phone page, hub) +
the C# shell + build tools + a GitHub workflow that builds the .wgt and the .tpk.

    python3 tools/export_game.py five-letters /home/claude/tizen_game_5letters [--packs DIR]

DIR: content packs (*.json, e.g. the cloud-packs artifact); the ones this game uses are copied into
<game>/packs-data/ and shipped inside the .tpk. Home-only packs (HOME_ONLY_PACKS) are never copied.
The game's own README.md becomes the repo's front page (links rewritten to work from the root) and
<game>/catalog/ is copied to catalog/. Files in the target repo that the export does not produce
(.git, extra files) are left alone; everything it produces is overwritten.

The workflow builds on every push to main; publishing a GitHub Release (tag v*) attaches the .tpk and
.wgt to it from that one run (a tag push alone does not touch releases: no upload race). If the release
was published with an empty description, the same run fills it with the version's CHANGELOG section
(tools/release_notes.py: English, then «По-русски»); or pass it yourself:
    python3 tools/release_notes.py <slug> v1.1.0 > notes.md && gh release create v1.1.0 --notes-file notes.md
"""
import json
import os
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {"dist", "shots", "node_modules", "__pycache__", ".pytest_cache", "build"}
SKIP_FILES = {".DS_Store", "kadr_config.json"}
# Packs that must never leave the home server: private or local-use-only content (see cloud/packs.json),
# and kadr_films (built with the owner's TMDB key).
HOME_ONLY_PACKS = {"svoya_chgk", "svoya_siq", "kadr_films"}
# The public repos must not point at the owner's home network: the LAN hub address baked into party.js
# (and copies of it in games, docs) is replaced, in this order, and any "192.168." left is an error.
# The .tpk does not need it (the shell sets window.PARTY_URL to the TV itself) and is built without --upstream.
LAN_REPLACE = [
    ("var DEFAULT_URL = 'http://192.168.55.78:8787';", "var DEFAULT_URL = '';"),   # party.js: no default hub
    (", then `http://192.168.55.78:8787`.", "; there is no built-in default."),     # party/README.md
    ("var DEFAULT_HUB = '192.168.55.78:8787';", "var DEFAULT_HUB = '', EXAMPLE_HUB = '10.0.0.10:8787';"),  # hub screens
    ("- Адрес хаба в играх по умолчанию `http://192.168.55.78:8787`; у сервера должен быть постоянный IP.",
     "- Адрес хаба задаётся в игре (`Party.configure`, `localStorage.PARTY_URL`) или при сборке `.wgt`: "
     "`kit/build.py --hub URL`; у сервера должен быть постоянный IP. В `.tpk` хаб встроен в само приложение."),
    ("http://192.168.55.78:8787/", "http://<IP хаба>:8787/"),       # party/README.md examples (Russian text)
    ("http://192.168.55.78:8787", "http://<hub IP>:8787"),
    ("192.168.1.10:8787", "10.0.0.10:8787"),                        # example addresses
]
TEXT_SUFFIXES = {".js", ".py", ".md", ".html", ".css", ".json", ".txt", ".cs", ".xml", ".yml", ".sh", ".csv"}

KIT_FILES = ["build.py", "tvkit.js", "tvkit.css", "icon.py", "config.template.xml", "README.md", "LG.md", "LG-INSTALL.md"]
PARTY_FILES = ["party.js", "server.py", "README.md"]
PARTY_DIRS = ["phone", "vendor"]

WORKFLOW = """# Builds the game for Samsung TVs: dist/{file}.tpk (C# app with its own game server inside: phones
# connect to the TV itself) and dist/{file}.wgt (web app). Publishing a GitHub Release (tag v*, e.g.
# v1.0.0) attaches both files to it; only that one job touches the release (no tag-push trigger, so two
# runs can never upload or --clobber the same assets at once).
name: build

on:
  push:
    branches: [main]
  workflow_dispatch:
  release:
    types: [published]

concurrency:
  group: build-${{{{ github.ref }}}}
  cancel-in-progress: false

permissions:
  contents: write

jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - uses: actions/setup-dotnet@v4
        with:
          dotnet-version: 8.0.x
      - name: Web app (.wgt)
        run: python3 kit/build.py {slug}
      - name: C# app (.tpk)
        run: |
          python3 tools/build_shell.py {slug} --packs {slug}/packs-data
          dotnet build build/shell/{slug}/TvShell.csproj -c Release
          mkdir -p dist
          cp "$(find build/shell/{slug}/bin/Release -name '*.tpk' | head -n1)" dist/{file}.tpk
          cp {slug}/dist/*.wgt dist/{file}.wgt
          ls -la dist
      - name: Check the packages (no home-only packs, no home network address)
        run: |
          for f in dist/*; do
            echo "== $f"; unzip -l "$f" | tee list.txt | grep -E 'res/packs/|shell.json' || true
            if grep -Ei 'svoya_chgk|svoya_siq|kadr_films|kadr_config' list.txt; then echo "::error::home-only content in $f"; exit 1; fi
            rm -rf chk && mkdir chk && unzip -q "$f" -d chk
            if grep -rIl '192[.]168[.]' chk; then echo "::error::home network address in $f"; exit 1; fi
            cat chk/res/shell.json 2>/dev/null || true
          done
          rm -rf chk list.txt
      - uses: actions/upload-artifact@v4
        with:
          name: {file}
          path: dist/*
      - name: Release notes from the CHANGELOG
        # an empty release description (or only GitHub's "Full Changelog" line) gets the version's CHANGELOG
        # section, English then Russian (tools/release_notes.py); notes written by hand are left alone
        if: github.event_name == 'release'
        env:
          GH_TOKEN: ${{{{ github.token }}}}
          TAG: ${{{{ github.event.release.tag_name }}}}
        run: |
          if ! python3 tools/release_notes.py {slug} "$TAG" > notes.md; then
            echo "::warning::{slug}/CHANGELOG.md has no section for $TAG: release notes not set"; exit 0
          fi
          body=$(gh release view "$TAG" --json body --jq .body)
          if [ -z "$(printf '%s' "$body" | grep -v '^\\*\\*Full Changelog\\*\\*' | tr -d '[:space:]')" ]; then
            gh release edit "$TAG" --notes-file notes.md && echo "release notes set from the CHANGELOG"
          else
            echo "the release already has a description: left as it is"
          fi
          rm -f notes.md
      - name: Attach to the release
        if: github.event_name == 'release'
        env:
          GH_TOKEN: ${{{{ github.token }}}}
        run: gh release upload "${{{{ github.event.release.tag_name }}}}" dist/* --clobber
"""

GITIGNORE = """__pycache__/
*.pyc
node_modules/
build/
dist/
*/dist/
*/shots/
shots/
packs/kadr_config.json
"""

README = """# {name_en} · {name_ru}

{desc_en}

A game for Samsung Smart TVs (Tizen). English and Russian; the TV starts in English and remembers the choice.
Phones are the controllers: scan the QR code on the TV. The C# build (`.tpk`) carries its own game server,
so the phones connect to the TV itself — no other computer and no internet needed.

## Install
- **`.tpk` (recommended):** download it from the latest release and install it with Apps2Samsung
  (`apps2samsung-cli install {file}.tpk --tv <TV IP>`) or Tizen Studio.
- **`.wgt`:** the same game as a web app; phones then need a Party Hub (`party/server.py`) on the home network.

## Build
```
python3 kit/build.py {slug}                                   # {slug}/dist/*.wgt
python3 tools/build_shell.py {slug} --packs {slug}/packs-data # build/shell/{slug}/ (C# project)
dotnet build build/shell/{slug}/TvShell.csproj -c Release     # .tpk (needs .NET 8 + nuget.org)
```
GitHub Actions does both on every push (`.github/workflows/build.yml`) and attaches them to releases.

## Layout
`{slug}/` the game · `kit/` TV kit (screens, remote, languages) · `party/` phone page + Party Hub ·
`shell/src/` C# shell (WebView + hub) · `tools/` build scripts.

---

## {name_ru}

{desc_ru}

Игра для телевизоров Samsung (Tizen), на английском и русском; при первом запуске — английский, выбор
запоминается. Телефоны — пульты: отсканируйте QR на экране. Версия `.tpk` (C#) содержит свой игровой сервер,
телефоны подключаются прямо к телевизору — ни компьютер, ни интернет не нужны.
"""


LINK = re.compile(r'(\]\(\s*<?|\bsrc\s*=\s*["\']|\bhref\s*=\s*["\']|^\[[^\]]+\]:\s*<?)([^)"\'>\s]+)', re.M)


def relink(text, slug, repo, where):
    """A README's relative links rewritten for a copy that lives in `where` (repo root or repo/<slug>).
    The source may be written for its game folder (docs/x.png, ../LICENSE) or for the repo root
    (<slug>/docs/x.png); each link is resolved in the exported repo and made relative to `where`.
    URLs, anchors and absolute paths stay."""
    def fix(m):
        url = m.group(2)
        if re.match(r"^([a-z][a-z0-9+.-]*:|#|/)", url, re.I):
            return m.group(0)
        path, frag = (url.split("#", 1) + [""])[:2]
        path = path[2:] if path.startswith("./") else path
        game_rel, root_rel = repo / slug / path, repo / path
        if path.startswith(slug + "/") or (not game_rel.exists() and root_rel.exists()):
            dest = root_rel
        else:
            dest = game_rel
        new = os.path.relpath(os.path.normpath(str(dest)), str(where)).replace(os.sep, "/")
        return m.group(1) + new + ("#" + frag if frag else "")
    return LINK.sub(fix, text)


def check_links(readme, repo):
    """Relative link targets of a README that do not exist in the repo."""
    missing = []
    for m in LINK.finditer(readme.read_text(encoding="utf-8")):
        url = m.group(2)
        if re.match(r"^([a-z][a-z0-9+.-]*:|#|/)", url, re.I):
            continue
        target = (readme.parent / url.split("#")[0]).resolve()
        if not target.exists() or repo.resolve() not in [target] + list(target.parents):
            missing.append(url)
    return missing


def copy_tree(src, dst):
    for p in sorted(src.rglob("*")):
        rel = p.relative_to(src)
        if any(part in SKIP_DIRS or part.startswith(".") for part in rel.parts) or p.name in SKIP_FILES:
            continue
        if p.is_dir():
            continue
        out = dst / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(p, out)


def pack_names(game_dir):
    names = []
    for py in sorted((game_dir / "packs").glob("*.py")) if (game_dir / "packs").is_dir() else []:
        m = re.search(r'^NAME\s*=\s*["\']([a-z0-9_-]+)["\']', py.read_text(encoding="utf-8"), re.M)
        if m:
            names.append(m.group(1))
    return names


def main(argv):
    packs = None
    if "--packs" in argv:
        i = argv.index("--packs")
        packs = Path(argv[i + 1])
        argv = argv[:i] + argv[i + 2:]
    if len(argv) != 2:
        sys.stderr.write(__doc__)
        return 2
    slug, target = argv[0], Path(argv[1])
    game = ROOT / slug
    meta = json.loads((game / "game.json").read_text(encoding="utf-8"))
    target.mkdir(parents=True, exist_ok=True)

    if (target / slug).exists():
        shutil.rmtree(target / slug)
    copy_tree(game, target / slug)
    for name in KIT_FILES:
        if (ROOT / "kit" / name).is_file():
            (target / "kit").mkdir(exist_ok=True)
            shutil.copy2(ROOT / "kit" / name, target / "kit" / name)
    for name in PARTY_FILES:
        (target / "party").mkdir(exist_ok=True)
        shutil.copy2(ROOT / "party" / name, target / "party" / name)
    for d in PARTY_DIRS:
        if (target / "party" / d).exists():
            shutil.rmtree(target / "party" / d)
        copy_tree(ROOT / "party" / d, target / "party" / d)
    (target / "cloud" / "client").mkdir(parents=True, exist_ok=True)
    shutil.copy2(ROOT / "cloud" / "client" / "party-ws.js", target / "cloud" / "client" / "party-ws.js")
    if (target / "shell" / "src").exists():
        shutil.rmtree(target / "shell" / "src")
    copy_tree(ROOT / "shell" / "src", target / "shell" / "src")
    (target / "tools").mkdir(exist_ok=True)
    shutil.copy2(ROOT / "tools" / "build_shell.py", target / "tools" / "build_shell.py")
    shutil.copy2(ROOT / "tools" / "release_notes.py", target / "tools" / "release_notes.py")

    data = target / slug / "packs-data"
    data.mkdir(exist_ok=True)
    used = pack_names(game)
    shipped = [n for n in used if n not in HOME_ONLY_PACKS]
    if packs:
        for n in used:
            if n in HOME_ONLY_PACKS:
                continue
            f = packs / (n + ".json")
            if f.is_file():
                shutil.copy2(f, data / f.name)
    shipped = [n for n in shipped if (data / (n + ".json")).is_file()]   # only what is really in packs-data
    (data / "README.md").write_text("Content packs shipped inside the .tpk (built by the Party Hub packs in ../packs/): %s\n"
                                    % (", ".join(shipped) or "none"), encoding="utf-8")

    # release file name: the English name in CamelCase ("Higher or Lower" -> HigherOrLower)
    words = re.split(r"[^A-Za-z0-9]+", meta.get("name_en") or slug)
    file = "".join(w[:1].upper() + w[1:] for w in words) or slug
    legacy = re.sub(r"[^A-Za-z0-9]+", "", meta.get("name_en") or slug)   # the name used before 1.0.0 exports
    wf = target / ".github" / "workflows"
    wf.mkdir(parents=True, exist_ok=True)
    (wf / "build.yml").write_text(WORKFLOW.format(slug=slug, file=file, name_en=meta.get("name_en", meta["name"])),
                                encoding="utf-8")
    shutil.copy2(ROOT / "LICENSE", target / "LICENSE")   # MIT, the owner's choice for all games
    gi = target / ".gitignore"
    if not gi.exists():
        gi.write_text(GITIGNORE, encoding="utf-8")
    if (game / "catalog").is_dir():                       # the Apps2Samsung manifest + PR text
        if (target / "catalog").exists():
            shutil.rmtree(target / "catalog")
        copy_tree(game / "catalog", target / "catalog")
    for man in sorted((target / slug / "catalog").glob("*.json")) + sorted((target / "catalog").glob("*.json")):
        # the release asset is <file>.tpk: the manifest must match it and save it under the same name
        text = man.read_text(encoding="utf-8")
        for asset in json.loads(text).get("assets", []):
            if not re.search(asset.get("match", ""), file + ".tpk"):
                sys.stderr.write("ERROR %s: assets match %r does not match %s.tpk\n" % (man, asset.get("match"), file))
                return 1
            out = asset.get("output_name")
            if out and out != file + ".tpk":
                text = text.replace(json.dumps(out), json.dumps(file + ".tpk"))
                print("NOTE %s: output_name %s -> %s.tpk" % (man.relative_to(target), out, file))
        man.write_text(text, encoding="utf-8")
    readme = target / "README.md"
    if (game / "README.md").is_file():                   # the game's own README is the front page
        text = (game / "README.md").read_text(encoding="utf-8")
        readme.write_text(relink(text, slug, target, target), encoding="utf-8")
        (target / slug / "README.md").write_text(relink(text, slug, target, target / slug), encoding="utf-8")
    elif not readme.exists() or len(readme.read_text(encoding="utf-8").strip().splitlines()) <= 2:
        readme.write_text(README.format(
            slug=slug, file=file, name_ru=meta["name"], name_en=meta.get("name_en", meta["name"]),
            desc_en=meta.get("description_en", ""), desc_ru=meta.get("description", "")), encoding="utf-8")
    for md in (readme, target / slug / "README.md"):
        bad = check_links(md, target) if md.is_file() else []
        if bad:
            print("WARN %s: links to missing files: %s" % (md.relative_to(target), ", ".join(bad)))
    if legacy != file:                                   # docs written with the old file name
        for f in [readme, target / slug / "README.md", target / slug / "CHANGELOG.md"] + \
                sorted((target / "catalog").glob("*")) + sorted((target / slug / "catalog").glob("*")):
            if f.is_file():
                t = f.read_text(encoding="utf-8")
                t2 = t.replace(legacy + ".tpk", file + ".tpk").replace(legacy + ".wgt", file + ".wgt")
                if t2 != t:
                    f.write_text(t2, encoding="utf-8")
                    print("NOTE %s: %s.tpk/.wgt -> %s" % (f.relative_to(target), legacy, file))
    lan = []
    for f in sorted(target.rglob("*")):
        if ".git" in f.parts or not f.is_file() or f.suffix not in TEXT_SUFFIXES:
            continue
        text = f.read_text(encoding="utf-8", errors="surrogateescape")
        new = text
        for a, b in LAN_REPLACE:
            new = new.replace(a, b)
        if "EXAMPLE_HUB = " in new:                       # the hub screen's "for example ..." text
            new = new.replace("') + DEFAULT_HUB + ", "') + EXAMPLE_HUB + ")
        if new != text:
            f.write_text(new, encoding="utf-8", errors="surrogateescape")
        if "192.168." in new:
            lan.append(str(f.relative_to(target)))
    if lan:
        sys.stderr.write("ERROR home network address left in: %s\n" % ", ".join(lan))
        return 1
    leaked = sorted(str(p.relative_to(target)) for p in target.rglob("*")
                    if ".git" not in p.parts and (p.name == "kadr_config.json" or
                                                   (p.suffix == ".json" and p.stem in HOME_ONLY_PACKS)))
    if leaked:
        sys.stderr.write("ERROR home-only content in the export: %s\n" % ", ".join(leaked))
        return 1
    print("OK  %s -> %s  (packs: %s)" % (slug, target, ", ".join(sorted(p.name for p in data.glob('*.json'))) or "none"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
