#!/usr/bin/env python3
"""Build a tvkit game for Samsung (Tizen .wgt) and/or LG (webOS .ipk).

    python3 build.py <game-dir>                    -> <game-dir>/dist/<id>.wgt          (Samsung, as before)
    python3 build.py --target webos <game-dir>     -> <game-dir>/dist/<webos-id>.ipk    (LG)
    python3 build.py --target all <game-dir>       -> both
    python3 build.py --hub https://party-hub.NAME.workers.dev <game-dir>
                                                   -> the same, with the cloud hub as the default hub
                                                      (also: "hub" in game.json, or TVGAMES_HUB=...)
    python3 build.py --dev <game-dir>              -> copy tvkit.css / tvkit.js into <game-dir>/src/
                                                      so src/index.html opens straight from disk

<game-dir>/game.json : {"id": "HigherLowr", "name": "Больше-меньше", "version": "0.1.0"}
                       optional: "webos_id": "com.duntik.higherlower", "hub": "https://..."
<game-dir>/src/      : index.html, icon.png (512x512), everything else the game needs

Samsung: the .wgt is a plain zip with config.xml at the root. It is NOT signed: the installer
used for this TV re-signs the package.

LG: the .ipk is what `ares-package` makes (an `ar` archive: debian-binary, control.tar.gz,
data.tar.gz with usr/palm/applications/<id>/ and usr/palm/packages/<id>/packageinfo.json).
App id: game.json "webos_id", else com.duntik.<folder name without "-">. Icons 80x80 and 130x130
are made from src/icon.png (needs Pillow). Install with webOS Dev Manager or `ares-install`.
See kit/LG.md.
"""
import gzip
import io
import json
import os
import re
import shutil
import struct
import sys
import tarfile
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

KIT = Path(__file__).resolve().parent
SHIM = KIT.parent / "cloud" / "client" / "party-ws.js"   # WebSocket transport for the cloud hub
KIT_FILES = ("tvkit.css", "tvkit.js")
SKIP_NAMES = {".DS_Store", "Thumbs.db", "config.xml", "appinfo.json"}
FIXED_TIME = (2026, 1, 1, 0, 0, 0)  # reproducible archives
FIXED_EPOCH = 1767225600            # 2026-01-01 00:00:00 UTC, same moment for the .ipk
TARGETS = ("tizen", "webos", "all")
WEBOS_VENDOR = "duntik"
WEBOS_ID_PREFIX = "com.duntik."
WEBOS_ICON = "webos-icon-80.png"
WEBOS_LARGE_ICON = "webos-icon-130.png"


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
    if not re.match(r"^[A-Za-z0-9]{10}$", meta["id"]):
        fail('game.json: "id" = %r — Tizen требует ровно 10 латинских букв или цифр (например HigherLowr)' % meta["id"])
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


# --------------------------------------------------------------------------- common


def collect(game_dir):
    """Check the game and read every file that goes into a package: {archive name: bytes}."""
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
    return meta, src, files


def bake_hub(files, hub):
    """Make `hub` the default Party Hub of the app: party-cloud.js (= the default address + the
    WebSocket shim of cloud/client/party-ws.js) is added and loaded right before party.js.
    A hub chosen in the game's own settings (Party.configure / localStorage.PARTY_URL) still wins.
    (Design from cloud/patches/kit-build-hub.patch.)"""
    if not re.match(r"^https?://[^\s/]+(:\d+)?/?$", hub):
        fail("--hub: нужен адрес вида https://party-hub.имя.workers.dev (без пути), а не %r" % hub)
    html = files["index.html"].decode("utf-8")
    m = re.search(r"""<script[^>]*\bsrc\s*=\s*["'](?:\./)?party\.js["'][^>]*>\s*</script>""", html)
    if not m:
        print("build.py: --hub: index.html не подключает party.js — игра без телефонов, адрес хаба не нужен")
        return False
    url = json.dumps(hub.rstrip("/"))
    if b"PARTY_DEFAULT_HUB" in files.get("party.js", b""):
        # party.js 1.2.0 (late): a default below localStorage.PARTY_URL and Party.configure
        line = "window.PARTY_DEFAULT_HUB = window.PARTY_DEFAULT_HUB || %s;\n" % url
    else:
        # an older bundled party.js only knows PARTY_URL (above localStorage, below Party.configure)
        line = "window.PARTY_URL = window.PARTY_URL || %s;\n" % url
    body = "/* generated by kit/build.py --hub: the default hub of this build */\n" + line
    if SHIM.is_file():
        files["party-cloud.js"] = body.encode("utf-8") + SHIM.read_bytes()
        note = " (WebSocket-транспорт включён)"
    else:
        files["party-cloud.js"] = body.encode("utf-8")
        note = " (нет %s — без WebSocket, через SSE)" % SHIM
    tag = '<script src="party-cloud.js"></script>\n'
    files["index.html"] = (html[:m.start()] + tag + html[m.start():]).encode("utf-8")
    print("build.py: хаб по умолчанию: %s%s" % (hub.rstrip("/"), note))
    return True


# --------------------------------------------------------------------------- Samsung (.wgt)


WEBAPIS_TAG = '<script src="$WEBAPIS/webapis/webapis.js"></script>\n'


def add_webapis(files, meta):
    """Samsung: load the product API (webapis.appcommon.setScreenSaver, used by tvkit.js to keep the
    screen on) the way Samsung documents it — a <script> in index.html, before tvkit.js. Only in the
    .wgt: on a desktop or an LG TV the $WEBAPIS path does not exist. game.json "keep_awake": false skips it."""
    if meta.get("keep_awake") is False:
        return
    html = files["index.html"].decode("utf-8")
    if "webapis/webapis.js" in html:
        return
    m = re.search(r"""<script[^>]*\bsrc\s*=\s*["'](?:\./)?tvkit\.js["'][^>]*>\s*</script>""", html)
    if not m:
        return
    files["index.html"] = (html[:m.start()] + WEBAPIS_TAG + html[m.start():]).encode("utf-8")


def app_names(meta):
    """<name> for config.xml: English first (the games start in English), Russian for a Russian TV.
    game.json "name" is the Russian name; "name_en" (optional) the English one."""
    ru = escape(meta["name"].strip())
    en = escape(str(meta.get("name_en") or "").strip())
    if not en or en == ru:
        return ru
    return en + '</name>\n    <name xml:lang="ru-RU">' + ru


def build_tizen(game_dir, meta, files):
    files = dict(files)
    add_webapis(files, meta)
    template = (KIT / "config.template.xml").read_text(encoding="utf-8")
    config = (template
              .replace("{{APP_ID}}", meta["id"])
              .replace("{{NAME}}", app_names(meta))
              .replace("{{VERSION}}", meta["version"]))
    if "{{" in config:
        fail("в config.template.xml остались незаполненные {{...}}")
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


# --------------------------------------------------------------------------- LG (.ipk)


def webos_id(game_dir, meta):
    wid = meta.get("webos_id")
    if wid is None:
        wid = WEBOS_ID_PREFIX + re.sub(r"[^a-z0-9]", "", game_dir.name.lower())
    if not isinstance(wid, str) or not re.match(r"^[a-z0-9][a-z0-9.\-]*[a-z0-9]$", wid) or ".." in wid:
        fail('webOS id %r: только строчные латинские буквы, цифры, точки и минус (например com.duntik.quiz)' % wid)
    if re.match(r"^(com\.palm|com\.webos|com\.lge|com\.palmdts)(\.|$)", wid):
        fail("webOS id %r начинается с зарезервированного префикса LG" % wid)
    return wid


def webos_version(meta):
    """webOS wants exactly three numbers without leading zeroes: 0.1 -> 0.1.0, 01.2.3 -> 1.2.3."""
    parts = [str(int(p)) for p in meta["version"].split(".")]
    while len(parts) < 3:
        parts.append("0")
    return ".".join(parts)


def resized_png(src_bytes, size):
    try:
        from PIL import Image
    except ImportError:
        fail("для иконок LG нужен Pillow: pip install Pillow")
    im = Image.open(io.BytesIO(src_bytes)).convert("RGBA")
    im = im.resize((size, size), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, "PNG", optimize=True)
    return out.getvalue()


def appinfo_for(app_id, version, meta):
    info = {
        "id": app_id,
        "version": version,
        "vendor": WEBOS_VENDOR,
        "type": "web",
        "main": "index.html",
        "title": meta["name"].strip(),
        "icon": WEBOS_ICON,
        "largeIcon": WEBOS_LARGE_ICON,
        "resolution": "1920x1080",
        "disableBackHistoryAPI": True,   # the kit handles Back (461) itself, incl. the exit dialog
        "handlesRelaunch": False,
        "iconColor": "#101114",
        "requiredACG": [],               # no Luna Service calls
    }
    if meta.get("keep_awake") is not False:
        # the only documented screensaver control for web apps (webostv.developer.lge.com/develop/guides/screensaver):
        # OLED + webOS 5+: 30-minute timeout and the OSD is dimmed instead of the full screensaver
        info["screenSaverProperties"] = {"preferredType": 2}
    return json.dumps(info, ensure_ascii=False, indent=2).encode("utf-8") + b"\n"


def _tar_gz(entries):
    """entries: list of (name, bytes or None for a directory). Deterministic tar.gz (POSIX ustar, like ares-package)."""
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w", format=tarfile.USTAR_FORMAT) as t:
        for name, data in entries:
            ti = tarfile.TarInfo(name)
            ti.mtime = FIXED_EPOCH
            ti.uid = ti.gid = 0
            ti.uname = ti.gname = ""
            if data is None:
                ti.type = tarfile.DIRTYPE
                ti.mode = 0o755
                t.addfile(ti)
            else:
                ti.mode = 0o644
                ti.size = len(data)
                t.addfile(ti, io.BytesIO(data))
    out = io.BytesIO()
    with gzip.GzipFile(fileobj=out, mode="wb", mtime=FIXED_EPOCH, compresslevel=9) as g:
        g.write(raw.getvalue())
    return out.getvalue()


def _ar(members):
    """Common `ar` archive (what dpkg/opkg/ares-package produce): !<arch> + 60-byte headers."""
    out = io.BytesIO()
    out.write(b"!<arch>\n")
    for name, data in members:
        head = "%-16s%-12d%-6d%-6d%-8s%-10d`\n" % (name, FIXED_EPOCH, 0, 0, "100644", len(data))
        assert len(head) == 60
        out.write(head.encode("ascii"))
        out.write(data)
        if len(data) % 2:
            out.write(b"\n")
    return out.getvalue()


def build_webos(game_dir, meta, files):
    files = dict(files)
    app_id = webos_id(game_dir, meta)
    version = webos_version(meta)
    files[WEBOS_ICON] = resized_png(files["icon.png"], 80)
    files[WEBOS_LARGE_ICON] = resized_png(files["icon.png"], 130)
    files["appinfo.json"] = appinfo_for(app_id, version, meta)

    app_dir = "usr/palm/applications/%s/" % app_id
    pkg_dir = "usr/palm/packages/%s/" % app_id
    packageinfo = json.dumps({"id": app_id, "version": version, "app": app_id}, indent=2).encode("utf-8") + b"\n"

    entries = [("usr/", None), ("usr/palm/", None), ("usr/palm/applications/", None),
               ("usr/palm/packages/", None), (app_dir, None), (pkg_dir, None)]
    dirs = set()
    for name in sorted(files):
        parts = name.split("/")[:-1]
        for i in range(1, len(parts) + 1):
            d = app_dir + "/".join(parts[:i]) + "/"
            if d not in dirs:
                dirs.add(d)
                entries.append((d, None))
        entries.append((app_dir + name, files[name]))
    entries.append((pkg_dir + "packageinfo.json", packageinfo))

    installed = sum(len(b) for b in files.values()) + len(packageinfo)
    control = ("Package: %s\n"
               "Version: %s\n"
               "Section: misc\n"
               "Priority: optional\n"
               "Architecture: all\n"
               "Installed-Size: %d\n"
               "Maintainer: %s <nobody@example.com>\n"
               "Description: %s\n"
               "webOS-Package-Format-Version: 2\n"
               "webOS-Packager-Version: tvkit-build.py\n") % (
        app_id, version, installed, WEBOS_VENDOR, "TV party game (tvkit)")
    ipk = _ar([
        ("debian-binary", b"2.0\n"),
        ("control.tar.gz", _tar_gz([("control", control.encode("utf-8"))])),
        ("data.tar.gz", _tar_gz(entries)),
    ])

    dist = game_dir / "dist"
    dist.mkdir(exist_ok=True)
    out = dist / (app_id + ".ipk")
    out.write_bytes(ipk)
    print("OK  %s  (%s «%s» %s, файлов: %d, %.0f КБ без сжатия, %.0f КБ ipk)" % (
        out, app_id, meta["name"], version, len(files), installed / 1024.0, len(ipk) / 1024.0))
    return out


# --------------------------------------------------------------------------- entry points


def build(game_dir, hub=None, target="tizen"):
    """Returns the list of packages written."""
    if target not in TARGETS:
        fail("--target: tizen, webos или all, а не %r" % target)
    meta, src, files = collect(game_dir)
    hub = hub or meta.get("hub") or os.environ.get("TVGAMES_HUB") or None
    if hub:
        bake_hub(files, hub)
    out = []
    if target in ("tizen", "all"):
        out.append(build_tizen(game_dir, meta, files))
    if target in ("webos", "all"):
        out.append(build_webos(game_dir, meta, files))
    return out


def _take(argv, flag):
    if flag not in argv:
        return None, argv
    i = argv.index(flag)
    if i + 1 >= len(argv):
        fail("%s: нужно значение" % flag)
    return argv[i + 1], argv[:i] + argv[i + 2:]


def main(argv):
    hub, argv = _take(list(argv), "--hub")
    target, argv = _take(argv, "--target")
    args = [a for a in argv if a != "--dev"]
    if len(args) != 1 or args[0] in ("-h", "--help"):
        sys.stderr.write(__doc__)
        sys.exit(2)
    game_dir = Path(args[0]).resolve()
    if "--dev" in argv:
        dev(game_dir)
    else:
        build(game_dir, hub, target or "tizen")


if __name__ == "__main__":
    main(sys.argv[1:])
