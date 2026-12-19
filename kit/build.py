#!/usr/bin/env python3
"""Build a Tizen .wgt for a tvkit game.

    python3 build.py <game-dir>          -> <game-dir>/dist/<id>.wgt
    python3 build.py --dev <game-dir>    -> copy tvkit.css / tvkit.js into <game-dir>/src/
                                            so src/index.html opens straight from disk

<game-dir>/game.json : {"id": "HigherLower", "name": "Больше-меньше", "version": "0.1.0"}
<game-dir>/src/      : index.html, icon.png (512x512), everything else the game needs

The .wgt is a plain zip with config.xml at the root. It is NOT signed: the installer
used for this TV re-signs the package.
"""
import json
import re
import shutil
import struct
import sys
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

KIT = Path(__file__).resolve().parent
KIT_FILES = ("tvkit.css", "tvkit.js")
SKIP_NAMES = {".DS_Store", "Thumbs.db", "config.xml"}
FIXED_TIME = (2026, 1, 1, 0, 0, 0)  # reproducible archives


def fail(msg):
    sys.stderr.write("build.py: ОШИБКА: %s\n" % msg)
    sys.exit(1)


def png_size(path):
    with open(path, "rb") as f:
        head = f.read(24)
    if len(head) < 24 or head[:8] != b"\x89PNG\r\n\x1a\n" or head[12:16] != b"IHDR":
        return None
    return struct.unpack(">II", head[16:24])


def load_game(game_dir):
    if not game_dir.is_dir():
        fail("нет папки игры: %s" % game_dir)
    meta_path = game_dir / "game.json"
    if not meta_path.is_file():
        fail('нет %s (нужно: {"id":"HigherLower","name":"Больше-меньше","version":"0.1.0"})' % meta_path)
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
    except ValueError as e:
        fail("%s — не JSON: %s" % (meta_path, e))
    for key in ("id", "name", "version"):
        if not isinstance(meta.get(key), str) or not meta[key].strip():
            fail('в game.json нет строки "%s"' % key)
    if not re.match(r"^[A-Za-z][A-Za-z0-9]{0,49}$", meta["id"]):
        fail('game.json: "id" = %r — только латинские буквы и цифры, с буквы (например HigherLower)' % meta["id"])
    if not re.match(r"^\d{1,3}\.\d{1,3}(\.\d{1,5})?$", meta["version"]):
        fail('game.json: "version" = %r — нужен вид X.Y.Z (например 0.1.0)' % meta["version"])
    src = game_dir / "src"
    if not src.is_dir():
        fail("нет папки %s" % src)
    return meta, src


def copy_kit(src):
    for name in KIT_FILES:
        if not (KIT / name).is_file():
            fail("в ките нет файла %s" % (KIT / name))
        shutil.copyfile(str(KIT / name), str(src / name))


def dev(game_dir):
    if not (game_dir / "src").is_dir():
        fail("нет папки %s" % (game_dir / "src"))
    copy_kit(game_dir / "src")
    print("dev: tvkit.css и tvkit.js скопированы в %s" % (game_dir / "src"))
    print("     открой file://%s" % (game_dir / "src" / "index.html").resolve())


def build(game_dir):
    meta, src = load_game(game_dir)

    index = src / "index.html"
    icon = src / "icon.png"
    if not index.is_file():
        fail("нет %s" % index)
    if not icon.is_file():
        fail("нет %s (512x512 PNG; сделать: python3 %s icon.svg %s)" % (icon, KIT / "icon.py", icon))
    size = png_size(str(icon))
    if size is None:
        fail("%s — не PNG" % icon)
    if size != (512, 512):
        fail("%s должен быть 512x512, а он %dx%d" % (icon, size[0], size[1]))

    html = index.read_text(encoding="utf-8", errors="replace")
    for name in KIT_FILES:
        if name not in html:
            fail("%s не подключает %s (нужно: рядом с index.html, без пути)" % (index, name))
    if re.search(r"""(?:src|href)\s*=\s*["'](?:https?:)?//""", html):
        print("build.py: ВНИМАНИЕ: index.html ссылается на внешние http(s)-ресурсы — правила кита это запрещают")

    template = (KIT / "config.template.xml").read_text(encoding="utf-8")
    config = (template
              .replace("{{APP_ID}}", meta["id"])
              .replace("{{NAME}}", escape(meta["name"].strip()))
              .replace("{{VERSION}}", meta["version"]))
    if "{{" in config:
        fail("в config.template.xml остались незаполненные {{...}}")

    files = {}  # archive name -> bytes
    for path in sorted(src.rglob("*")):
        rel = path.relative_to(src)
        if any(part.startswith(".") for part in rel.parts) or path.name in SKIP_NAMES:
            continue
        if path.is_dir():
            continue
        if not path.is_file():
            fail("не файл (битая ссылка?): %s" % path)
        files[rel.as_posix()] = path.read_bytes()  # symlinks are followed -> real bytes
    for name in KIT_FILES:  # always ship the kit's current files
        kit_file = KIT / name
        if not kit_file.is_file():
            fail("в ките нет файла %s" % kit_file)
        files[name] = kit_file.read_bytes()
    files["config.xml"] = config.encode("utf-8")

    dist = game_dir / "dist"
    dist.mkdir(exist_ok=True)
    out = dist / (meta["id"] + ".wgt")
    if out.exists():
        out.unlink()
    with zipfile.ZipFile(str(out), "w", zipfile.ZIP_DEFLATED) as z:
        for name in ["config.xml"] + sorted(n for n in files if n != "config.xml"):
            info = zipfile.ZipInfo(name, FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, files[name])

    total = sum(len(b) for b in files.values())
    print("OK  %s  (%s «%s» %s, файлов: %d, %.0f КБ без сжатия, %.0f КБ wgt)" % (
        out, meta["id"], meta["name"], meta["version"], len(files), total / 1024.0, out.stat().st_size / 1024.0))
    return out


def main(argv):
    args = [a for a in argv if a != "--dev"]
    if len(args) != 1 or args[0] in ("-h", "--help"):
        sys.stderr.write(__doc__)
        sys.exit(2)
    game_dir = Path(args[0]).resolve()
    if "--dev" in argv:
        dev(game_dir)
    else:
        build(game_dir)


if __name__ == "__main__":
    main(sys.argv[1:])
