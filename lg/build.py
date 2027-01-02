#!/usr/bin/env python3
"""Build LG webOS packages (.ipk): an app + its own JS service (a Party Hub on the TV, lg/service).

    python3 lg/build.py lab                 -> lg/dist/com.duntik.lg.lab.ipk   (LG Lab, the test app)
    python3 lg/build.py quiz spy ...        -> lg/dist/com.duntik.lg.<slug>.ipk
    python3 lg/build.py --all               -> LG Lab + every game of tools/build_shell.py
Options: --cloud URL (fallback hub baked into games), --packs DIR (content packs for the service),
         --ares DIR_OR_BIN (ares-package; default: on PATH), --out DIR (default lg/dist), --no-package,
         --ss-type 2|0  screenSaverProperties.preferredType of the games (default 2; 0 leaves it out).
         --kadr-config FILE  a PRIVATE build of «Кадр» with the owner's TMDB key (kadr_config.json, see
                             kadr/packs/README.md): only `kadr`, only with --out outside the repository, built in a
                             temporary folder that is removed afterwards (lg/tools/build_kadr_private.sh does this).
                             Default builds (CI, lg/dist) never contain a key.

Layout made under build/lg/<app id>/:  app/ (appinfo.json, index.html = loader, game/ = the game page)
and service/ (services.json, package.json, main.js, hub.js, server.js, res/ = phone page, party.js, packs).
Then `ares-package app service -o lg/dist`. App id com.duntik.lg.<slug>, service id <app id>.hub
(webOS: the service name must begin with the app id; no '-' in it).
Games in BUILDERS also get pack builders (lg/service/packs/<name>.js, run by lg/service/packs.js on the TV), with
their data taken from the home hub's pack (kadr_films.data.json from kadr/packs/kadr_films.py).
"""
import importlib.util
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LG = ROOT / "lg"
BUILD = ROOT / "build" / "lg"
VERSION_LAB = "1.1.0"
LAB_PORT = 8890
PREFIX = "com.duntik.lg."
# game folder -> content packs its service builds on the TV (lg/service/packs/<name>.js)
BUILDERS = {"kadr": ["kadr_films"]}
# fields of kadr_config.json a private build carries (kadr/packs/README.md)
KADR_FIELDS = ("api_key", "read_token", "max_items", "exclude_ids", "time_budget_s", "refresh_days", "api_base")
PRIVATE = {"kadr_config": None}
# screenSaverProperties.preferredType of the games (--ss-type): 2 = OLED timeout 30 min with the OSD dimmed (LG's guide),
# 0 = none (the TV's own short timeout; the keep-awake of lg.js answers it). LG Lab never has it, so its screensaver
# tests (rows 17-18) see the TV's short timeout within a few minutes.
SS = {"type": 2}


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, str(path))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


shellb = load("buildshell", ROOT / "tools" / "build_shell.py")
kit = shellb.kit


def png(size, draw):
    from PIL import Image, ImageDraw
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw(ImageDraw.Draw(im), size)
    out = io.BytesIO()
    im.save(out, "PNG")
    return out.getvalue()


def lab_icon(size):
    def d(g, s):
        g.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.2), fill=(16, 22, 40, 255))
        g.rectangle([int(s * .18), int(s * .2), int(s * .82), int(s * .62)], outline=(90, 162, 255, 255), width=max(2, s // 18))
        g.rectangle([int(s * .42), int(s * .62), int(s * .58), int(s * .72)], fill=(90, 162, 255, 255))
        for i, c in enumerate([(73, 224, 122), (255, 211, 107), (255, 107, 107)]):
            x = int(s * (.3 + .2 * i))
            g.ellipse([x - s // 14, int(s * .8) - s // 14, x + s // 14, int(s * .8) + s // 14], fill=c + (255,))
    return png(size, d)


def resized(src_bytes, size):
    return kit.resized_png(src_bytes, size)


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(data, str):
        data = data.encode("utf-8")
    path.write_bytes(data)


def kadr_films_data():
    """The lists, filters, thresholds and curated films of the home hub's pack, for the TV's JS builder."""
    m = load("kadr_films_pack", ROOT / "kadr" / "packs" / "kadr_films.py")
    return {"name": m.NAME, "ttl_hours": m.TTL_HOURS, "description": m.DESCRIPTION, "max_problems": m.MAX_PROBLEMS,
            "cats": list(m.CATS), "attribution": m.ATTRIBUTION, "default_api": m.DEFAULT_API, "default_img": m.DEFAULT_IMG,
            "lists": [[c, k, p, n] for c, k, p, n in m.LISTS], "newyear_keywords": list(m.NEWYEAR_KEYWORDS),
            "min_votes": m.MIN_VOTES, "seeds": m.SEEDS, "seeds_en": m.SEEDS_EN}


BUILDER_DATA = {"kadr_films": kadr_films_data}


def write_builders(d, names):
    """service/packs/<name>.js + <name>.data.json"""
    if not names:
        return
    (d / "packs").mkdir(parents=True, exist_ok=True)
    for n in names:
        shutil.copy(LG / "service" / "packs" / (n + ".js"), d / "packs" / (n + ".js"))
        if n in BUILDER_DATA:
            write(d / "packs" / (n + ".data.json"), json.dumps(BUILDER_DATA[n](), ensure_ascii=False, separators=(",", ":")) + "\n")


def read_kadr_config(path):
    try:
        cfg = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        kit.fail("--kadr-config %s: cannot read it as JSON (%s)" % (path, type(e).__name__))
    if not isinstance(cfg, dict) or not str(cfg.get("api_key") or cfg.get("read_token") or "").strip():
        kit.fail("--kadr-config %s: needs {\"api_key\": \"...\"} (or \"read_token\")" % path)
    key = str(cfg.get("api_key") or cfg.get("read_token") or "")
    if "ВСТАВЬТЕ" in key:
        kit.fail("--kadr-config %s: this is the example file, put your own TMDB key in it" % path)
    return {k: cfg[k] for k in KADR_FIELDS if k in cfg}


def service_dir(out, app_id, port, version, title, cloud, packs, slug=None):
    svc = app_id + ".hub"
    if "-" in svc or re.search(r"\.\d", svc):
        kit.fail("service id %r: no '-' and no '.<digit>' (Luna rules)" % svc)
    d = out / "service"
    d.mkdir(parents=True, exist_ok=True)
    for f in ("main.js", "hub.js", "server.js", "packs.js"):
        shutil.copy(LG / "service" / f, d / f)
    shutil.copy(LG / "common" / "lgawake.js", d / "lgawake.js")      # the keep-awake window (also in the page)
    builders = BUILDERS.get(slug, [])
    write_builders(d, builders)
    if slug == "kadr" and PRIVATE["kadr_config"]:
        # a private build only (main() checks that): the owner's key next to the service, read by packs/kadr_films.js
        write(d / "kadr_config.json", json.dumps(PRIVATE["kadr_config"], ensure_ascii=False, indent=1) + "\n")
        print("    kadr: the TMDB key from --kadr-config is in this private package")
    write(d / "services.json", json.dumps({"id": svc, "description": title + " hub",
                                           "services": [{"name": svc, "description": "Party Hub on the TV"}]}, indent=2) + "\n")
    write(d / "package.json", json.dumps({"name": svc, "version": version, "description": title + " hub",
                                          "main": "main.js", "license": "MIT"}, indent=2) + "\n")
    write(d / "lg-service.json", json.dumps({"app": app_id, "service": svc, "port": port, "tries": 10,
                                             "version": version, "upstream": cloud or None, "builders": builders},
                                            indent=2) + "\n")
    res = d / "res"
    shutil.copytree(ROOT / "party" / "phone", res / "phone")
    shutil.copy(ROOT / "party" / "party.js", res / "party.js")
    (res / "lab").mkdir(parents=True, exist_ok=True)
    shutil.copy(LG / "lab" / "phone.html", res / "lab" / "phone.html")
    if packs:
        (res / "packs").mkdir()
        for f in sorted(Path(packs).glob("*.json")):
            if f.name != "index.json":
                shutil.copy(f, res / "packs" / f.name)
    return d, svc


def appinfo(app_id, version, title, extra=None, ss_type=None):
    ss_type = SS["type"] if ss_type is None else ss_type
    info = {
        "id": app_id, "version": version, "vendor": "duntik", "type": "web", "main": "index.html", "title": title,
        "icon": "icon.png", "largeIcon": "largeIcon.png", "splashBackground": "splash.png", "resolution": "1920x1080",
        "disableBackHistoryAPI": True, "handlesRelaunch": False, "iconColor": "#101114",
        # ACG (Luna permissions): checked on webOS 26 when enforcement is on, required from webOS 27. The app's
        # own service needs no group; the in-app service has no declaration of its own (it is covered here).
        "requiredACG": ["activity.operation", "network.query", "systemconfig.query", "deviceinfo.query"],
    }
    if ss_type:
        info["screenSaverProperties"] = {"preferredType": ss_type}
    info.update(extra or {})
    return json.dumps(info, ensure_ascii=False, indent=2) + "\n"


def build_lab(cloud=None, packs=None):
    app_id = PREFIX + "lab"
    out = BUILD / app_id
    if out.exists():
        shutil.rmtree(out)
    app = out / "app"
    app.mkdir(parents=True)
    for f in (LG / "lab" / "app").iterdir():
        shutil.copy(f, app / f.name)
    shutil.copy(LG / "common" / "lgbridge.js", app / "lgbridge.js")
    shutil.copy(LG / "common" / "lgawake.js", app / "lgawake.js")
    shutil.copy(LG / "common" / "lg-awake.mp4", app / "lg-awake.mp4")
    shutil.copy(LG / "common" / "lg-awake.webm", app / "lg-awake.webm")
    shutil.copy(ROOT / "party" / "party.js", app / "party.js")
    shutil.copy(ROOT / "cloud" / "client" / "party-ws.js", app / "party-ws.js")
    svcd, svc = service_dir(out, app_id, LAB_PORT, VERSION_LAB, "LG Lab", cloud, packs)
    write(app / "lab-info.js", "window.LAB_INFO = %s;\n" % json.dumps({"version": VERSION_LAB, "app": app_id, "service": svc, "port": LAB_PORT}))
    html = (app / "index.html").read_text(encoding="utf-8")
    html = html.replace('<script src="lgbridge.js"></script>', '<script src="lab-info.js"></script>\n<script src="lgbridge.js"></script>')
    write(app / "index.html", html)
    write(app / "icon.png", lab_icon(80))
    write(app / "largeIcon.png", lab_icon(130))
    write(app / "splash.png", shellb.make_splash(lab_icon(512), "#0a0c12"))
    write(app / "appinfo.json", appinfo(app_id, VERSION_LAB, "LG Lab", ss_type=0))
    print("OK  %s  (LG Lab %s, service %s, port %d)" % (out, VERSION_LAB, svc, LAB_PORT))
    return out


def find_ares(hint):
    cands = []
    if hint:
        h = Path(hint)
        cands += [h, h / "ares-package", h / "node_modules" / ".bin" / "ares-package"]
    w = shutil.which("ares-package")
    if w:
        cands.append(Path(w))
    for c in cands:
        if c.is_file():
            return str(c)
    return None


def package(out, dist, ares):
    dist.mkdir(parents=True, exist_ok=True)
    tmp = out / "pkg"
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir()
    dirs = [str(out / "app")] + ([str(out / "service")] if (out / "service").is_dir() else [])
    r = subprocess.run([ares] + dirs + ["-o", str(tmp)], capture_output=True, text=True)
    sys.stdout.write(r.stdout[-2000:])
    if r.returncode != 0:
        sys.stderr.write(r.stderr[-4000:])
        kit.fail("ares-package failed for %s" % out.name)
    ipks = list(tmp.glob("*.ipk"))
    if len(ipks) != 1:
        kit.fail("ares-package: expected one .ipk in %s" % tmp)
    target = dist / (out.name + ".ipk")
    shutil.move(str(ipks[0]), str(target))
    shutil.rmtree(tmp)
    print("IPK %s (%.0f KB)" % (target, target.stat().st_size / 1024.0))
    return target


def main(argv):
    def take(flag):
        nonlocal argv
        if flag not in argv:
            return None
        i = argv.index(flag)
        v = argv[i + 1]
        argv = argv[:i] + argv[i + 2:]
        return v
    cloud = take("--cloud")
    packs = take("--packs")
    ares_hint = take("--ares")
    dist = Path(take("--out") or (LG / "dist"))
    kadr_cfg = take("--kadr-config")
    ss_type = take("--ss-type")
    if ss_type is not None:
        if ss_type not in ("0", "2"):
            kit.fail("--ss-type: 2 or 0")
        SS["type"] = int(ss_type)
    nopkg = "--no-package" in argv
    argv = [a for a in argv if a != "--no-package"]
    names = argv
    tmp_build = None
    if kadr_cfg:
        global BUILD
        out_abs = dist.resolve()
        if names != ["kadr"]:
            kit.fail("--kadr-config: a private build is for `kadr` alone")
        if nopkg:
            kit.fail("--kadr-config: --no-package is not allowed (the key would stay in the build folder)")
        if out_abs == ROOT or ROOT in out_abs.parents:
            kit.fail("--kadr-config: --out must be outside the repository (a package with the key must never be committed)")
        PRIVATE["kadr_config"] = read_kadr_config(kadr_cfg)
        tmp_build = Path(tempfile.mkdtemp(prefix="lg-private-"))
        BUILD = tmp_build
    if names == ["--all"]:
        names = ["lab"] + shellb.GAMES
    if not names:
        sys.stderr.write(__doc__)
        return 2
    ares = None if nopkg else find_ares(ares_hint)
    if not nopkg and not ares:
        kit.fail("ares-package not found: npm install -g @webos-tools/cli, or --ares DIR, or --no-package")
    gamebuild = None
    try:
        for n in names:
            if n == "lab":
                out = build_lab(cloud, packs)
            else:
                if gamebuild is None:
                    gamebuild = load("lggame", LG / "wrapper" / "build_game.py")
                out = gamebuild.build_game(n, cloud, packs, sys.modules[__name__])
            if not nopkg:
                package(out, dist, ares)
    finally:
        if tmp_build:
            shutil.rmtree(str(tmp_build), ignore_errors=True)   # the private build folder holds the key
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
