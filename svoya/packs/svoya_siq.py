# -*- coding: utf-8 -*-
"""
Content pack for «Своя игра»: the owner's own SIGame packages (.siq) converted into the game's shape.

Put .siq files (downloaded by you for your own use) into the folder `svoya_siq/` next to this file
(or set SVOYA_SIQ_DIR). The hub rebuilds the pack every 15 minutes, or at once with
    curl -X POST http://<hub>:8787/packs/svoya_siq/rebuild
Nothing is downloaded and nothing is bundled into the TV app — the packages stay on your server.
SIGame packages are written by many different authors and carry no common licence; play them at home.

Format (.siq = ZIP with content.xml; spec: github.com/VladimirKhil/SI, assets/siq_5.xsd; MIT-licensed software):
  package › rounds › round (type="final" = final round) › themes › theme › questions › question (price)
  * version 5: question text is <params><param name="question" type="content"><item type="text|image|audio|video|html">
    answers in <right><answer>; question type in the `type` attribute (secret*, stake, noRisk, …);
  * version 4 (older packages): <scenario><atom type="text|say|image|voice|video|marker">, the type in
    <type name="cat|bagcat|auction|sponsored"><param name="theme|cost">.
Text questions are converted; a question that needs a picture, sound or video is skipped and counted
(`skipped`), because the TV game shows text only. «Кот в мешке» (cat, bagcat, secret…) → kind "cat" with its own
theme and price; auction/stake → "auction"; sponsored/noRisk → "norisk"; secretNoQuestion (a gift) is skipped.

Output: {"version": 1, "source": "siq", "themes": [...], "finals": [...],
         "packages": [{"id", "title", "author", "skipped", "rounds": [{"name", "themes": [ids]}], "finals": [ids]}]}
"""

import hashlib
import os
import re
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile

NAME = "svoya_siq"
TTL_HOURS = 0.25
DESCRIPTION = "Своя игра: ваши пакеты SIGame (.siq) из папки на сервере"
MAX_PROBLEMS = 0
VERSION = 1
HERE = os.path.dirname(os.path.abspath(__file__))
FOLDER = os.environ.get("SVOYA_SIQ_DIR", os.path.join(HERE, "svoya_siq"))
MAX_FILES = 40
MAX_XML = 20 * 1024 * 1024
MAX_THEMES_PER_ROUND = 8
MAX_Q_PER_THEME = 7

TEXT_TYPES = ("text", "say", "")
MEDIA_TYPES = ("image", "voice", "audio", "video", "html")
CAT_TYPES = ("cat", "bagcat", "secret", "secretpublicprice")
AUCTION_TYPES = ("auction", "stake")
NORISK_TYPES = ("sponsored", "norisk")


def _local(tag):
    return tag.split("}", 1)[1] if "}" in tag else tag


def _kids(el, name):
    return [c for c in list(el) if _local(c.tag) == name]


def _kid(el, name):
    k = _kids(el, name)
    return k[0] if k else None


def _txt(el):
    return re.sub(r"\s+", " ", "".join(el.itertext()) if el is not None else "").strip()


def _int(s):
    m = re.search(r"-?\d+", s or "")
    return int(m.group(0)) if m else None


def _slug(s):
    return hashlib.sha1(s.encode("utf-8")).hexdigest()[:10]


def _read_content(path):
    with zipfile.ZipFile(path) as z:
        names = {urllib.parse.unquote(n): n for n in z.namelist()}
        real = names.get("content.xml")
        if real is None:
            raise ValueError("no content.xml")
        info = z.getinfo(real)
        if info.file_size > MAX_XML:
            raise ValueError("content.xml is too big")
        raw = z.read(real)
    text = raw.decode("utf-8-sig", "replace")
    if "<!DOCTYPE" in text[:2000] or "<!ENTITY" in text:
        raise ValueError("DTD in content.xml is not supported")
    return ET.fromstring(text.encode("utf-8"))


def _authors(pkg_el):
    """«@id» references resolve through <global><Authors>; plain text is used as is"""
    glob = {}
    g = _kid(pkg_el, "global")
    if g is not None:
        for a in g.iter():
            if _local(a.tag) == "Authors" and a.get("id"):
                parts = [(_kid(a, k).text or "").strip() for k in ("Name", "Surname") if _kid(a, k) is not None]
                glob[a.get("id")] = " ".join(p for p in parts if p)
    info = _kid(pkg_el, "info")
    out = []
    if info is not None and _kid(info, "authors") is not None:
        for a in _kids(_kid(info, "authors"), "author"):
            t = (a.text or "").strip()
            if t.startswith("@"):
                t = glob.get(t[1:], "")
            if t:
                out.append(t)
    return ", ".join(out)[:80]


def _comment(q):
    info = _kid(q, "info")
    if info is None:
        return ""
    c = _kid(info, "comments")
    return _txt(c)[:400] if c is not None else ""


def convert_question(q):
    """-> (item or None, reason). item: {q, a, alt?, c?, p?, kind?, ct?}"""
    qtype = (q.get("type") or "").lower()
    tparams = {}
    t4 = _kid(q, "type")
    if t4 is not None:
        qtype = (t4.get("name") or "").lower()
        for p in _kids(t4, "param"):
            tparams[(p.get("name") or "").lower()] = _txt(p)
    texts, media = [], False
    scen = _kid(q, "scenario")
    if scen is not None:                                  # version 4
        for atom in _kids(scen, "atom"):
            at = (atom.get("type") or "text").lower()
            if at == "marker":
                break                                     # after the marker: the answer side
            if at in MEDIA_TYPES:
                media = True
            elif at in TEXT_TYPES:
                t = _txt(atom)
                if t:
                    texts.append(t)
    params = _kid(q, "params")
    if params is not None:                                # version 5
        for p in _kids(params, "param"):
            pname = (p.get("name") or "").lower()
            if pname == "question":
                for it in _kids(p, "item"):
                    it_type = (it.get("type") or "text").lower()
                    if it_type in MEDIA_TYPES:
                        media = True
                    elif it_type in TEXT_TYPES and (it.get("placement") or "screen") != "background":
                        t = _txt(it)
                        if t:
                            texts.append(t)
            elif pname in ("theme",):
                tparams["theme"] = _txt(p)
            elif pname in ("price",):
                ns = _kid(p, "numberSet")
                tparams["cost"] = ns.get("minimum") if ns is not None else _txt(p)
    if qtype == "secretnoquestion":
        return None, "gift"
    if media:
        return None, "media"
    text = " ".join(texts).strip()
    right = _kid(q, "right")
    answers = [_txt(a) for a in _kids(right, "answer")] if right is not None else []
    answers = [a for a in answers if a]
    if not text or not answers:
        return None, "empty"
    if len(text) > 600 or len(answers[0]) > 120:
        return None, "long"
    item = {"q": text, "a": answers[0]}
    alt = [a for a in answers[1:6] if len(a) <= 120]
    if alt:
        item["alt"] = alt
    c = _comment(q)
    if c:
        item["c"] = c
    price = _int(q.get("price"))
    if price and price > 0:
        item["p"] = price
    if qtype in CAT_TYPES:
        item["kind"] = "cat"
        item["ct"] = (tparams.get("theme") or "")[:80] or "Кот в мешке"
        cost = _int(tparams.get("cost"))
        if cost and cost > 0:
            item["p"] = cost
    elif qtype in AUCTION_TYPES:
        item["kind"] = "auction"
    elif qtype in NORISK_TYPES:
        item["kind"] = "norisk"
    return item, ""


def convert_package(path):
    root = _read_content(path)
    if _local(root.tag) != "package":
        raise ValueError("not a SIGame package")
    title = (root.get("name") or os.path.splitext(os.path.basename(path))[0]).strip()[:120]
    pid = "p" + _slug(os.path.basename(path) + "|" + title)
    pkg = {"id": pid, "title": title, "author": _authors(root), "src": "SIGame: " + os.path.basename(path),
           "skipped": 0, "rounds": [], "finals": []}
    themes, finals = [], []
    rounds_el = _kid(root, "rounds")
    for ri, rnd in enumerate(_kids(rounds_el, "round") if rounds_el is not None else []):
        is_final = (rnd.get("type") or "").lower() == "final"
        rname = (rnd.get("name") or "").strip()[:60] or ("Финал" if is_final else "Раунд %d" % (ri + 1))
        ids = []
        ths = _kid(rnd, "themes")
        for ti, th in enumerate(_kids(ths, "theme") if ths is not None else []):
            tname = (th.get("name") or "").strip()[:80] or "Тема %d" % (ti + 1)
            qs_el = _kid(th, "questions")
            items = []
            for q in (_kids(qs_el, "question") if qs_el is not None else []):
                it, why = convert_question(q)
                if it is None:
                    if why != "gift":
                        pkg["skipped"] += 1
                    continue
                if len(items) < MAX_Q_PER_THEME:
                    items.append(it)
            if not items:
                continue
            tid = "%s-r%d-t%d" % (pid, ri + 1, ti + 1)
            if is_final:
                fq = dict(items[0])
                for k in ("p", "kind", "ct"):
                    fq.pop(k, None)
                finals.append({"id": tid, "title": tname, "cat": "misc", "pkg": pid, "src": pkg["src"], "q": fq})
                pkg["finals"].append(tid)
            elif len(ids) < MAX_THEMES_PER_ROUND:
                themes.append({"id": tid, "title": tname, "cat": "misc", "src": pkg["src"], "qs": items})
                ids.append(tid)
        if ids:
            pkg["rounds"].append({"name": rname, "themes": ids})
    return pkg, themes, finals


def build(ctx):
    files = []
    if os.path.isdir(FOLDER):
        files = sorted(f for f in os.listdir(FOLDER) if f.lower().endswith(".siq"))[:MAX_FILES]
    else:
        ctx.log("folder %s does not exist — create it and put .siq files there" % FOLDER)
    out = {"version": VERSION, "source": "siq", "title": "Пакеты SIGame", "themes": [], "finals": [], "packages": [], "errors": {}}
    for f in files:
        try:
            pkg, themes, finals = convert_package(os.path.join(FOLDER, f))
        except Exception as e:                       # a broken file must not hide the others
            out["errors"][f] = str(e)[:200]
            ctx.log("%s: %s" % (f, e))
            continue
        if not pkg["rounds"]:
            out["errors"][f] = "no text questions"
            continue
        out["packages"].append(pkg)
        out["themes"] += themes
        out["finals"] += finals
        ctx.log("%s: «%s», %d rounds, %d themes, %d skipped (media)" % (f, pkg["title"], len(pkg["rounds"]), len(themes), pkg["skipped"]))
    return out


def validate(data):
    p = []
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["wrong version"]
    ids = set(t.get("id") for t in data.get("themes", []))
    fids = set(f.get("id") for f in data.get("finals", []))
    for pkg in data.get("packages", []):
        for r in pkg.get("rounds", []):
            for tid in r.get("themes", []):
                if tid not in ids:
                    p.append("%s: unknown theme %s" % (pkg.get("id"), tid))
        for fid in pkg.get("finals", []):
            if fid not in fids:
                p.append("%s: unknown final %s" % (pkg.get("id"), fid))
    for t in data.get("themes", []):
        for q in t.get("qs", []):
            if not q.get("q") or not q.get("a"):
                p.append("%s: empty question" % t.get("id"))
    return p
