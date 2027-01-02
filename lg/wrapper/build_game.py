"""One game -> build/lg/com.duntik.lg.<slug>/{app[,service]} (called by lg/build.py).

Games with phones (index.html loads party.js): app/index.html is the loader (loader.js: start the service, choose
the hub), app/game/ is the game page with lg-info.js, lgbridge.js, lg.js and party-ws.js put first in <head>;
service/ is the Party Hub (lg/service) on the game's port (tools/build_shell.py PORTS).
Games without phones (five-letters): the game page is app/index.html itself, no service.
"""
import json
import re
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent


def head_inject(html, tags):
    m = re.search(r"<head[^>]*>", html, re.I)
    if m:
        return html[:m.end()] + "\n" + tags + html[m.end():]
    return tags + html


def build_game(name, cloud, packs, B):
    kit, shellb = B.kit, B.shellb
    game_dir = B.ROOT / name
    meta, src, files = kit.collect(game_dir)
    slug = game_dir.name
    app_id = B.PREFIX + re.sub(r"[^a-z0-9]", "", slug.lower())
    version = kit.webos_version(meta)
    html = files["index.html"].decode("utf-8")
    phones = re.search(r"""<script[^>]*\bsrc\s*=\s*["'](?:\./)?party\.js["']""", html) is not None
    port = shellb.PORTS.get(slug, 8820)
    out = B.BUILD / app_id
    if out.exists():
        shutil.rmtree(out)
    app = out / "app"
    page = app / "game" if phones else app
    page.mkdir(parents=True)
    title_en = (meta.get("name_en") or meta["name"]).strip()
    service = app_id + ".hub" if phones else None
    info = {"app": app_id, "service": service, "port": port, "party": phones, "cloud": cloud or None, "mode": "auto",
            "game": slug, "version": version, "keepAwake": meta.get("keep_awake") is not False,
            "awakeMedia": meta.get("keep_awake_media") is not False}
    tags = ('<script src="lg-info.js"></script>\n<script src="lgbridge.js"></script>\n<script src="lgawake.js"></script>\n'
            '<script src="lg.js"></script>\n' +
            ('<script src="party-ws.js"></script>\n' if phones else ""))
    files = dict(files)
    files["index.html"] = head_inject(html, tags).encode("utf-8")
    files["lg-info.js"] = ("window.LG_INFO = %s;\n" % json.dumps(info, ensure_ascii=False)).encode("utf-8")
    files["lgbridge.js"] = (B.LG / "common" / "lgbridge.js").read_bytes()
    files["lgawake.js"] = (B.LG / "common" / "lgawake.js").read_bytes()
    files["lg.js"] = (HERE / "lg.js").read_bytes()
    if info["keepAwake"] and info["awakeMedia"]:
        files["lg-awake.mp4"] = (B.LG / "common" / "lg-awake.mp4").read_bytes()   # the media keep-alive (lg.js)
        files["lg-awake.webm"] = (B.LG / "common" / "lg-awake.webm").read_bytes()
    if phones:
        files["party-ws.js"] = (B.ROOT / "cloud" / "client" / "party-ws.js").read_bytes()
    for rel, data in files.items():
        p = page / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
    bg = shellb.game_bg(meta, src)
    icon = (src / "icon.png").read_bytes()
    if phones:
        B.write(app / "lg-info.js", files["lg-info.js"])
        B.write(app / "lgbridge.js", files["lgbridge.js"])
        B.write(app / "loader.js", (HERE / "loader.js").read_bytes())
        B.write(app / "index.html", LOADER_HTML.replace("{{BG}}", bg).replace("{{TITLE}}", title_en))
        B.service_dir(out, app_id, port, version, title_en, cloud, packs, slug=slug)
    B.write(app / "icon.png", B.resized(icon, 80))
    B.write(app / "largeIcon.png", B.resized(icon, 130))
    B.write(app / "splash.png", shellb.make_splash(icon, bg))
    acg = ["activity.operation", "network.query", "systemconfig.query", "deviceinfo.query"]
    B.write(app / "appinfo.json", B.appinfo(app_id, version, title_en, {"iconColor": bg}))
    # the Russian title for a TV in Russian (webOS app localisation: resources/<lang>/appinfo.json)
    if meta.get("name_en") and meta["name"].strip() != title_en:
        B.write(app / "resources" / "ru" / "appinfo.json", json.dumps({"title": meta["name"].strip()}, ensure_ascii=False, indent=2) + "\n")
    print("OK  %s  (%s «%s» %s, %s, port %s)" % (out, app_id, meta["name"], version,
                                                "phones: hub service" if phones else "remote only, no service", port if phones else "-"))
    return out


LOADER_HTML = """<!doctype html>
<html><head><meta charset="utf-8"><title>{{TITLE}}</title>
<style>html,body{margin:0;height:100%;background:{{BG}};overflow:hidden}</style>
</head><body>
<script src="lg-info.js"></script>
<script src="lgbridge.js"></script>
<script src="loader.js"></script>
</body></html>
"""
