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
import re
import struct
import shutil
import sys
import zlib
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
    "brekhnya": 8813, "risovalka": 8814, "kadr": 8815, "bunker": 8816, "perudo": 8817, "battleship": 8818, "tir": 8819, "sync": 8820,
    "oneword": 8821, "ultimate": 8822, "knowme": 8823, "balda": 8824, "bulls": 8825,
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
    <splash-screens>
      <splash-screen src="splash.png" type="img" dpi="hdpi" orientation="landscape" indicator-display="false" />
    </splash-screens>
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


# ---------------------------------------------------------------- launch screen
# The TV shows shared/res/splash.png while the app starts, and the shell's first frame is the same
# picture (Shell.cs `cover`), faded out when the game has drawn its first screen. Both use the game's own
# background colour, so the start goes: launch picture -> the finished home screen, nothing in between.

KIT_BG = "#07080b"


def css_text(path):
    return re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8", errors="replace"), flags=re.S)


def game_bg(meta, src):
    """The colour the game paints its stage with: game.json "bg", else the game's own CSS
    (.tv-stage background / background-color, else :root --bg), else the kit's --bg."""
    def norm(c):
        c = c.lower()
        return "#" + "".join(ch * 2 for ch in c[1:]) if len(c) == 4 else c
    if isinstance(meta.get("bg"), str) and re.fullmatch(r"#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?", meta["bg"].strip()):
        return norm(meta["bg"].strip())
    root_bg, stage_bg = None, None
    for f in sorted(src.glob("*.css")):
        if f.name == "tvkit.css":
            continue
        css = css_text(f)
        for m in re.finditer(r"([^{}]+)\{([^{}]*)\}", css):
            sel, body = m.group(1).strip(), m.group(2)
            if root_bg is None and sel == ":root":
                v = re.search(r"--bg\s*:\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\b", body)
                if v:
                    root_bg = norm(v.group(1))
            if stage_bg is None and re.fullmatch(r"((html|body)\s+)?\.tv-stage", sel):
                for v in re.finditer(r"(?:^|;)\s*background(?:-color)?\s*:([^;]*)", body):
                    if "var(--bg)" in v.group(1):
                        stage_bg = "var"
                    else:
                        hexes = re.findall(r"#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b", v.group(1))
                        if hexes:
                            stage_bg = norm(hexes[-1])
    if stage_bg and stage_bg != "var":
        return stage_bg
    return root_bg or KIT_BG


def _png_read(data):
    """8-bit RGB/RGBA non-interlaced PNG -> (w, h, channels, rows of bytes); None for anything else."""
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    pos, idat, w = 8, [], None
    while pos < len(data):
        n = struct.unpack(">I", data[pos:pos + 4])[0]
        kind, body = data[pos + 4:pos + 8], data[pos + 8:pos + 8 + n]
        pos += 12 + n
        if kind == b"IHDR":
            w, h, depth, ctype, _, _, inter = struct.unpack(">IIBBBBB", body)
            if depth != 8 or ctype not in (2, 6) or inter:
                return None
            ch = 3 if ctype == 2 else 4
        elif kind == b"IDAT":
            idat.append(body)
        elif kind == b"IEND":
            break
    if w is None:
        return None
    raw, stride, rows, prev = zlib.decompress(b"".join(idat)), w * ch, [], bytearray(w * ch)
    for y in range(h):
        f, line = raw[y * (stride + 1)], bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        for i in range(stride):
            a = line[i - ch] if i >= ch else 0
            b, c = prev[i], (prev[i - ch] if i >= ch else 0)
            if f == 1:
                line[i] = (line[i] + a) & 255
            elif f == 2:
                line[i] = (line[i] + b) & 255
            elif f == 3:
                line[i] = (line[i] + ((a + b) >> 1)) & 255
            elif f == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(line)
        prev = line
    return w, h, ch, rows


def _png_write(w, h, rows):
    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xffffffff)
    raw = b"".join(b"\x00" + bytes(r) for r in rows)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) +
            chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def make_splash(icon_png, bg, W=1920, H=1080, size=256):
    """The launch picture: the game's icon (512 px, halved to `size`) in the middle of its background colour.
    Square opaque icons get the rounded corners the TV gives app icons. Pure Python (no Pillow on the CI)."""
    bgc = tuple(int(bg[i:i + 2], 16) for i in (1, 3, 5))
    rows = [bytearray(bytes(bgc) * W) for _ in range(H)]
    img = _png_read(icon_png)
    if img and img[0] == img[1] == size * 2:
        n, ch, src = img[0], img[2], img[3]
        x0, y0, rad = (W - size) // 2, (H - size) // 2, size * 0.22
        for y in range(size):
            r0, r1, out = src[2 * y], src[2 * y + 1], rows[y0 + y]
            for x in range(size):
                i, px = 2 * x * ch, [0.0, 0.0, 0.0, 0.0]
                for line in (r0, r1):
                    for j in (i, i + ch):
                        a = line[j + 3] / 255.0 if ch == 4 else 1.0
                        px[0] += line[j] * a; px[1] += line[j + 1] * a; px[2] += line[j + 2] * a; px[3] += a
                alpha = px[3] / 4.0
                if ch == 3:   # rounded corners, 1 px soft edge
                    dx = max(0.0, abs(x + 0.5 - size / 2.0) - (size / 2.0 - rad))
                    dy = max(0.0, abs(y + 0.5 - size / 2.0) - (size / 2.0 - rad))
                    alpha *= min(1.0, max(0.0, rad - (dx * dx + dy * dy) ** 0.5 + 0.5))
                if alpha <= 0:
                    continue
                k = (x0 + x) * 3
                for c in range(3):
                    col = px[c] / px[3] if px[3] else 0.0
                    out[k + c] = int(round(col * alpha + bgc[c] * (1 - alpha)))
    return _png_write(W, H, rows)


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
    bg = game_bg(meta, src)
    (out / "shared" / "res" / "splash.png").write_bytes(make_splash((src / "icon.png").read_bytes(), bg))
    (out / "res" / "shell.json").write_text(json.dumps({
        "port": PORTS[slug], "app": pkg, "upstream": UPSTREAM, "game": slug, "name": meta["name"], "version": meta["version"],
        "bg": bg,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "TvShell.csproj").write_text(CSPROJ, encoding="utf-8")
    (out / "tizen-manifest.xml").write_text(MANIFEST.format(
        pkg=pkg, version=meta["version"], icon=icon,
        name=escape((meta.get("name_en") or meta["name"]).strip() + LABEL_SUFFIX),
        name_ru=('\n    <label xml:lang="ru-ru">%s</label>' % escape(meta["name"].strip() + LABEL_SUFFIX)) if meta.get("name_en") else ""), encoding="utf-8")
    print("OK  %s  (%s «%s» %s, порт %d, фон %s, файлов игры: %d)" % (out, pkg, meta["name"], meta["version"], PORTS[slug], bg, len(files)))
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
