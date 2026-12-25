#!/usr/bin/env python3
"""Build the HubProbe test apps (Samsung .wgt, unsigned — the installer re-signs).

    python3 build.py            -> dist/HubProbe01.wgt  (screen + Node.js service in one package)
                                   dist/HubProbe02.wgt  (screen only; uses HubProbe01's service —
                                                         checks that one "hub" app can serve every game)
    python3 build.py --local    -> also dist/local/ : service.js runnable with `node` + the screen
                                   for a desktop browser (tests on a computer)
"""
import json
import sys
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
SRC = HERE / "src"
DIST = HERE / "dist"
VERSION = "1.0.0"
FIXED_TIME = (2026, 12, 25, 0, 0, 0)

CONFIG = """<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns:tizen="http://tizen.org/ns/widgets" xmlns="http://www.w3.org/ns/widgets" id="http://tvgames.local/{pkg}" version="{version}" viewmodes="maximized">
    <access origin="*" subdomains="true"></access>
    <tizen:app-control>
        <tizen:src name="index.html" reload="disable"/>
        <tizen:operation name="http://tizen.org/appcontrol/operation/default"/>
        <tizen:uri name=""/>
        <tizen:mime name=""/>
    </tizen:app-control>
    <tizen:application id="{pkg}.app" package="{pkg}" required_version="3.0" launch_mode="single"/>
    <content src="index.html"/>
    <feature name="http://tizen.org/feature/screen.size.all"/>
{feature}    <icon src="icon.png"/>
    <tizen:metadata key="http://samsung.com/tv/metadata/floating.navigation" value="false"/>
    <tizen:metadata key="http://samsung.com/tv/metadata/no_use_process_pool" value="true"/>
    <tizen:metadata key="http://samsung.com/tv/metadata/waitingscreen.type" value="notitle"/>
    <tizen:metadata key="http://tizen.org/metadata/app_ui_type/base_screen_resolution" value="max,hd"/>
    <name>{name}</name>
    <tizen:privilege name="http://tizen.org/privilege/internet"/>
    <tizen:privilege name="http://developer.samsung.com/privilege/network.public"/>
    <tizen:privilege name="http://tizen.org/privilege/tv.inputdevice"/>
    <tizen:privilege name="http://tizen.org/privilege/application.launch"/>
    <tizen:privilege name="http://tizen.org/privilege/application.info"/>
    <tizen:profile name="tv-samsung"/>
{service}    <tizen:setting screen-orientation="landscape" context-menu="disable" background-support="disable" encryption="disable" install-location="auto" hwkey-event="enable"/>
</widget>
"""

SERVICE_XML = """    <tizen:service id="{pkg}.service">
        <tizen:content src="service/service.js"/>
        <tizen:name>HubProbeService</tizen:name>
        <tizen:description>HubProbe test server</tizen:description>
    </tizen:service>
"""


def read(name):
    return (SRC / name).read_text(encoding="utf-8")


def service_js():
    explain = read("explain.js")
    phone = read("service/phone.html")
    body = read("service/service.js").replace("{{VERSION}}", VERSION)
    return ("/* built by probe/build.py — do not edit; sources in probe/src */\n"
            "var EXPLAIN_SRC = %s;\n%s\nvar PHONE_HTML = %s;\n%s"
            % (json.dumps(explain, ensure_ascii=False), explain, json.dumps(phone, ensure_ascii=False), body))


def screen_files(mode, target):
    mode_js = "window.PROBE_MODE = %s; window.PROBE_TARGET = %s; window.PROBE_VERSION = %s;\n" % (
        json.dumps(mode), json.dumps(target), json.dumps(VERSION))
    files = {n: (SRC / n).read_bytes() for n in ["index.html", "probe.css", "probe.js", "explain.js", "qrcode.js", "icon.png"]}
    files["mode.js"] = mode_js.encode("utf-8")
    return files


def write_wgt(pkg, name, files, with_service):
    assert len(pkg) == 10 and pkg.isalnum(), pkg
    files = dict(files)
    files["config.xml"] = CONFIG.format(
        pkg=pkg, version=VERSION, name=escape(name),
        feature='    <feature name="http://tizen.org/feature/web.service"/>\n' if with_service else "",
        service=SERVICE_XML.format(pkg=pkg) if with_service else "").encode("utf-8")
    if with_service:
        files["service/service.js"] = service_js().encode("utf-8")
    DIST.mkdir(exist_ok=True)
    out = DIST / (pkg + ".wgt")
    with zipfile.ZipFile(str(out), "w", zipfile.ZIP_DEFLATED) as z:
        for n in ["config.xml"] + sorted(k for k in files if k != "config.xml"):
            info = zipfile.ZipInfo(n, FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, files[n])
    print("OK  %s  (%d файлов, %.0f КБ)" % (out, len(files), out.stat().st_size / 1024.0))


def main(argv):
    write_wgt("HubProbe01", "Проверка сервера", screen_files("own", ""), True)
    write_wgt("HubProbe02", "Проверка сервера 2", screen_files("client", "HubProbe01.service"), False)
    if "--local" in argv:
        loc = DIST / "local"
        (loc / "screen").mkdir(parents=True, exist_ok=True)
        (loc / "service.js").write_text(service_js(), encoding="utf-8")
        for n, b in screen_files("own", "").items():
            (loc / "screen" / n).write_bytes(b)
        print("OK  %s" % loc)


if __name__ == "__main__":
    main(sys.argv[1:])
