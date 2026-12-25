#!/usr/bin/env python3
"""Make the C# (.NET) project of a game for Samsung TVs: the game + its own Party Hub in one .tpk.

    python3 tools/build_shell.py hat [quiz ...]      -> build/shell/<slug>/  (then: dotnet build -c Release)
    python3 tools/build_shell.py --all

The project = shell/src (C# shell + hub) + res/game (the game's files, as in the .wgt) + res/phone and
res/party.js (the phone page, from party/) + res/shell.json (port, app id). Build it with .NET 8 and
Tizen.NET.Sdk (needs nuget.org; the GitHub workflow .github/workflows/shell-build.yml does it).
"""
import importlib.util
import json
import shutil
import sys
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
SHELL = ROOT / "shell"
OUT = ROOT / "build" / "shell"

# Each game listens on its own port, so two games never fight over one (a game left in the background
# keeps its port). The shell tries the next ports if this one is taken.
PORTS = {
    "five-letters": 8801, "hat": 8802, "higher-lower": 8803, "quiz": 8804, "timeline": 8805, "geo": 8806,
    "spy": 8807, "whoami": 8808, "codenames": 8809, "svoya": 8810, "mafia": 8811, "wavelength": 8812,
    "brekhnya": 8813, "risovalka": 8814, "kadr": 8815,
}
GAMES = sorted(PORTS)

spec = importlib.util.spec_from_file_location("kitbuild", str(ROOT / "kit" / "build.py"))
kit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kit)

CSPROJ = """<Project Sdk="Tizen.NET.Sdk/1.2.1">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>tizen10.0</TargetFramework>
    <AssemblyName>TvShell</AssemblyName>
    <RootNamespace>TvShell</RootNamespace>
    <TizenNetPackageVersion>10.0.0.17508</TizenNetPackageVersion>
    <LangVersion>latest</LangVersion>
  </PropertyGroup>
  <ItemGroup>
    <!-- the Tizen 10 reference set has an old System.Text.Json without JsonNode; TVs run .NET 8 -->
    <PackageReference Include="System.Text.Json" Version="8.0.5" />
  </ItemGroup>
</Project>
"""

MANIFEST = """<?xml version="1.0" encoding="utf-8"?>
<manifest package="{pkg}" version="{version}" api-version="7.0" xmlns="http://tizen.org/ns/packages">
  <profile name="tv" />
  <ui-application appid="{pkg}" exec="TvShell.dll" type="dotnet" multiple="false" nodisplay="false" taskmanage="true" launch_mode="single">
    <label>{name}</label>{name_ru}
    <icon>{icon}</icon>
  </ui-application>
  <privileges>
    <privilege>http://tizen.org/privilege/internet</privilege>
    <privilege>http://tizen.org/privilege/network.get</privilege>
    <privilege>http://tizen.org/privilege/tv.inputdevice</privilege>
  </privileges>
</manifest>
"""


def slug_of(game_dir):
    return game_dir.name


PACKS_DIR = None   # --packs DIR: content packs (*.json from the cloud-packs workflow) shipped in res/packs
LABEL_SUFFIX = ""
UPSTREAM = None    # --upstream URL: the home hub; packs not shipped in the app are fetched from it   # --suffix " C#": a second icon next to the old .wgt while testing


def build(name):
    game_dir = ROOT / name
    meta, src, files = kit.collect(game_dir)
    slug = slug_of(game_dir)
    if slug not in PORTS:
        kit.fail("нет порта для %s в tools/build_shell.py PORTS" % slug)
    pkg = "org.duntik.tv" + slug.replace("-", "")
    out = OUT / slug
    if out.exists():
        shutil.rmtree(out)
    (out / "res" / "game").mkdir(parents=True)
    (out / "shared" / "res").mkdir(parents=True)

    for f in sorted((SHELL / "src").glob("*.cs")):
        shutil.copy(f, out / f.name)
    shutil.copy(SHELL / "src" / "shell.js", out / "res" / "shell.js")
    for rel, data in files.items():
        p = out / "res" / "game" / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
    shutil.copytree(ROOT / "party" / "phone", out / "res" / "phone")
    if PACKS_DIR:
        (out / "res" / "packs").mkdir()
        for f in sorted(Path(PACKS_DIR).glob("*.json")):
            if f.name != "index.json":
                shutil.copy(f, out / "res" / "packs" / f.name)
    shutil.copy(ROOT / "party" / "party.js", out / "res" / "party.js")
    icon = pkg.split(".")[-1] + ".png"
    shutil.copy(src / "icon.png", out / "shared" / "res" / icon)
    (out / "res" / "shell.json").write_text(json.dumps({
        "port": PORTS[slug], "app": pkg, "upstream": UPSTREAM, "game": slug, "name": meta["name"], "version": meta["version"],
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "TvShell.csproj").write_text(CSPROJ, encoding="utf-8")
    (out / "tizen-manifest.xml").write_text(MANIFEST.format(
        pkg=pkg, version=meta["version"], icon=icon,
        name=escape((meta.get("name_en") or meta["name"]).strip() + LABEL_SUFFIX),
        name_ru=('\n    <label xml:lang="ru-ru">%s</label>' % escape(meta["name"].strip() + LABEL_SUFFIX)) if meta.get("name_en") else ""), encoding="utf-8")
    print("OK  %s  (%s «%s» %s, порт %d, файлов игры: %d)" % (out, pkg, meta["name"], meta["version"], PORTS[slug], len(files)))
    return out


def main(argv):
    global LABEL_SUFFIX, PACKS_DIR, UPSTREAM
    if "--upstream" in argv:
        i = argv.index("--upstream")
        UPSTREAM = argv[i + 1]
        argv = argv[:i] + argv[i + 2:]
    if "--packs" in argv:
        i = argv.index("--packs")
        PACKS_DIR = argv[i + 1]
        argv = argv[:i] + argv[i + 2:]
    if "--suffix" in argv:
        i = argv.index("--suffix")
        LABEL_SUFFIX = argv[i + 1]
        argv = argv[:i] + argv[i + 2:]
    names = GAMES if argv == ["--all"] else argv
    if not names:
        sys.stderr.write(__doc__)
        return 2
    for n in names:
        build(n)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
