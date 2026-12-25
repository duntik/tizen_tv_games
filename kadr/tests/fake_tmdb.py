#!/usr/bin/env python3
"""A fake TMDB for the tests: the v3 endpoints the pack uses + an image CDN with generated JPEGs.

    python3 tests/fake_tmdb.py [port]      (default 8941; binds 127.0.0.1)

Catalogue: every curated film of src/films.js (same Russian title, year and kind) and of src/films-en.js (English
title; merged into a Russian curated film of the same year and kind when there is exactly one) plus ~285 invented films
with plausible Russian and English titles, spread over the discover lists. `language=en-US` returns English titles
(none for some Russian films, like the real service: then the original Cyrillic title) and English overviews. Auth: api_key=testkey or Bearer eyJtest…; anything else
is 401 like the real service. /t/p/<size>/<file>.jpg renders a deterministic picture (sky, sun, hills, houses).
Control: GET /ctl?fail=<file1,file2> makes those image files 404; /ctl?slow=<ms> delays images; /ctl?reset=1;
GET /stats → request counters.
"""
import hashlib
import io
import json
import random
import re
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8941
BASE = "http://127.0.0.1:%d" % PORT


def seeds():
    js = "var fs=require('fs');eval(fs.readFileSync(process.argv[1],'utf8')+';global.B=KADR_BUNDLED;');" \
         "process.stdout.write(JSON.stringify(B.items));"
    out = subprocess.run(["node", "-e", js, str(ROOT / "src" / "films.js")], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


W1 = ["Тайна", "Дорога", "Последний", "Северный", "Голубой", "Старый", "Весёлый", "Далёкий", "Тихий", "Зелёный", "Солнечный", "Ночной"]
W2 = ["маяк", "остров", "поезд", "город", "сад", "берег", "ветер", "двор", "мост", "лес", "дом", "парус"]
W3 = ["", " на рассвете", " зимой", " у моря", " в тумане", " и звёзды", " навсегда", " в августе"]
EN1 = ["Silent", "Blue", "Last", "Northern", "Golden", "Little", "Lost", "Bright", "Secret", "Wild"]
EN2 = ["Harbor", "Road", "River", "Garden", "Train", "Island", "Bridge", "Forest", "Summer", "Light"]


def seeds_en():
    js = "var fs=require('fs');eval(fs.readFileSync(process.argv[1],'utf8')+';global.B=KADR_BUNDLED_EN;');" \
         "process.stdout.write(JSON.stringify(B.items));"
    out = subprocess.run(["node", "-e", js, str(ROOT / "src" / "films-en.js")], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


OV = ["When the summer holidays begin, a family discovers a secret that changes everything for them.",
      "Two old friends set out on a long journey and learn what really matters along the way.",
      "A clever girl and her grandfather try to save their little seaside town from a greedy developer."]


def build_catalogue():
    rnd = random.Random(42)
    cat = []
    nid = 1000
    for s in seeds():
        nid += 1
        cats = set(s["cats"])
        lang = "ru" if cats & {"soviet", "russian"} else "en"
        genres = []
        if "cartoons" in cats:
            genres.append(16)
        if "kids" in cats:
            genres.append(10751)
        if "series" in cats and s["k"] == "tv":
            genres.append(18)
        if s["t"] in ("Шерлок", "Место встречи изменить нельзя", "Шерлок Холмс и доктор Ватсон"):
            genres.append(80)
        o = s["o"] or (s["t"] if lang == "ru" else "Original " + str(nid))
        te = o if re.search("[A-Za-z]", o) else ("The Russian Film %d" % nid if nid % 3 else s["t"])
        cat.append({"id": nid, "kind": s["k"], "t": s["t"], "o": o,
                    "y": s["y"], "lang": lang, "genres": genres, "votes": 300 + rnd.randint(0, 9000) if lang == "en" else 40 + rnd.randint(0, 900),
                    "kw": "newyear" in cats, "cert": "PG", "seed": True, "te": te, "ov": OV[nid % 3], "country": "RU" if lang == "ru" else "US"})
    for s in seeds_en():
        cats = set(s["cats"])
        twins = [c for c in cat if c["seed"] and c["kind"] == s["k"] and c["y"] == s["y"] and c["lang"] == "en"]
        if len(twins) == 1 and not twins[0].get("en_seed"):
            c = twins[0]
            c["te"] = c["o"] = s["te"]; c["en_seed"] = True
            if "british" in cats:
                c["country"] = "GB"
            continue
        nid += 1
        genres = ([16] if "cartoons" in cats else []) + ([10751] if "kids" in cats else []) + ([18] if s["k"] == "tv" else [])
        cat.append({"id": nid, "kind": s["k"], "t": s["te"], "o": s["te"], "te": s["te"], "y": s["y"], "lang": "en",
                    "genres": genres, "votes": 200 + rnd.randint(0, 9000), "kw": "newyear" in cats, "cert": "PG", "seed": True,
                    "en_seed": True, "ov": "", "country": "GB" if "british" in cats else "US"})
    used = set(c["t"] for c in cat)
    kinds = [("soviet", 60), ("russian", 25), ("cartoons", 40), ("hollywood", 70), ("kids", 25), ("series", 30), ("newyear", 12),
             ("british", 25)]
    for group, n in kinds:
        for i in range(n):
            nid += 1
            while True:
                t = rnd.choice(W1) + " " + rnd.choice(W2) + rnd.choice(W3)
                if group == "series":
                    t += ": " + rnd.choice(["история", "сезон", "хроники"])
                if t not in used:
                    used.add(t)
                    break
            ru = group in ("soviet", "russian") or (group == "cartoons" and i % 4 == 0)
            y = rnd.randint(1955, 1990) if group == "soviet" else rnd.randint(1993, 2023)
            genres = {"cartoons": [16], "kids": [10751], "series": [18]}.get(group, [35])
            if group == "hollywood" and i % 9 == 0:
                genres = [27]                        # horror: must be filtered by without_genres
            o = t if ru else rnd.choice(EN1) + " " + rnd.choice(EN2) + " " + str(i)
            title = t
            if not ru and i % 11 == 5:
                title = o                            # no Russian translation: the pack must drop it
            if ru:
                te = (rnd.choice(EN1) + " " + rnd.choice(EN2) + " of " + str(i)) if i % 3 else t   # some have no English title
            else:
                te = o
            ov = OV[i % 3] if i % 4 else "The story of the %s, told at last." % te     # the second one names the title
            cat.append({"id": nid, "kind": "tv" if group == "series" else "movie", "t": title, "o": o, "y": y,
                        "lang": "ru" if ru else "en", "genres": genres, "votes": rnd.randint(50, 20000) if not ru else rnd.randint(20, 1500),
                        "kw": group == "newyear", "cert": "R" if (group == "hollywood" and i % 13 == 0) else "PG", "seed": False,
                        "te": te, "ov": ov, "country": "GB" if group == "british" else ("RU" if ru else "US")})
    return cat


CAT = build_catalogue()
BY_ID = {(c["kind"], c["id"]): c for c in CAT}
STATE = {"fail": set(), "slow": 0, "requests": {}, "image_lang": [], "bad_auth": 0}
LOCK = threading.Lock()


def result(c, lang="ru-RU"):
    en = lang == "en-US"
    r = {"id": c["id"], "vote_count": c["votes"], "popularity": c["votes"] / 10.0, "adult": False,
         "backdrop_path": "/%s%d_main.jpg" % (c["kind"][0], c["id"]), "genre_ids": c["genres"], "original_language": c["lang"],
         "overview": c.get("ov", "") if en else "Описание фильма."}
    date = "%d-05-01" % c["y"]
    t = c.get("te") or c["o"] if en else c["t"]
    if c["kind"] == "movie":
        r.update({"title": t, "original_title": c["o"], "release_date": date})
    else:
        r.update({"name": t, "original_name": c["o"], "first_air_date": date})
    return r


def discover(kind, q):
    lang = q.get("with_original_language")
    gte = q.get("primary_release_date.gte") or q.get("first_air_date.gte")
    lte = q.get("primary_release_date.lte") or q.get("first_air_date.lte")
    wg = [int(x) for x in re.split(r"[,|]", q.get("with_genres", "")) if x]
    wog = [int(x) for x in re.split(r"[,|]", q.get("without_genres", "")) if x]
    kw = q.get("with_keywords")
    cert = q.get("certification.lte")
    vmin = float(q.get("vote_count.gte", 0) or 0)
    country = q.get("with_origin_country")
    out = []
    for c in CAT:
        if c["kind"] != kind:
            continue
        if lang and c["lang"] != lang:
            continue
        if gte and c["y"] < int(gte[:4]):
            continue
        if lte and c["y"] > int(lte[:4]):
            continue
        if wg and not all(g in c["genres"] for g in wg):
            continue
        if any(g in c["genres"] for g in wog):
            continue
        if kw and not c["kw"]:
            continue
        if cert and c["cert"] == "R":
            continue
        if c["votes"] < vmin:
            continue
        if country and c.get("country") != country:
            continue
        out.append(c)
    out.sort(key=lambda c: -c["votes"])
    page = int(q.get("page", 1))
    chunk = out[(page - 1) * 20: page * 20]
    return {"page": page, "results": [result(c, q.get("language")) for c in chunk], "total_results": len(out),
            "total_pages": max(1, (len(out) + 19) // 20)}


def norm(s):
    return re.sub(r"[^a-zа-я0-9 ]+", "", (s or "").lower().replace("ё", "е")).strip()


def search(kind, q):
    query = norm(q.get("query", ""))
    hits = [c for c in CAT if c["kind"] == kind and query and (query in norm(c["t"]) or query in norm(c["o"]) or query in norm(c.get("te")))]
    return {"page": 1, "results": [result(c, q.get("language")) for c in hits[:20]], "total_results": len(hits), "total_pages": 1}


def images(kind, cid):
    c = BY_ID.get((kind, cid))
    if not c:
        return None
    k = kind[0]
    b = []
    for i in range(4):
        b.append({"file_path": "/%s%d_%d.jpg" % (k, cid, i), "iso_639_1": None, "width": 1920, "height": 1080,
                  "aspect_ratio": 1.778, "vote_average": 5.0 - i * 0.3, "vote_count": 10 - i})
    b.append({"file_path": "/%s%d_text.jpg" % (k, cid), "iso_639_1": "en", "width": 1920, "height": 1080,
              "aspect_ratio": 1.778, "vote_average": 9.9, "vote_count": 50})          # has a title on it: skipped
    b.append({"file_path": "/%s%d_tall.jpg" % (k, cid), "iso_639_1": None, "width": 1000, "height": 1500,
              "aspect_ratio": 0.667, "vote_average": 9.0, "vote_count": 50})          # not a frame: skipped
    return {"id": cid, "backdrops": b, "posters": [], "logos": []}


def picture(name, size):
    w = {"w300": 300, "w780": 780, "w1280": 1280}.get(size, 780)
    h = int(round(w * 9 / 16.0))
    seed = int(hashlib.md5(name.encode()).hexdigest()[:8], 16)
    rnd = random.Random(seed)
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img)
    top = (rnd.randint(20, 120), rnd.randint(40, 150), rnd.randint(90, 230))
    bot = (rnd.randint(180, 255), rnd.randint(120, 220), rnd.randint(60, 180))
    for y in range(h):
        t = y / float(h)
        d.line([(0, y), (w, y)], fill=tuple(int(top[i] * (1 - t) + bot[i] * t) for i in range(3)))
    sx, sy, sr = rnd.randint(w // 5, 4 * w // 5), rnd.randint(h // 8, h // 3), rnd.randint(h // 14, h // 7)
    d.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(255, rnd.randint(200, 245), rnd.randint(120, 200)))
    for layer in range(3):
        col = tuple(max(0, c - 50 * (layer + 1)) for c in bot)
        base = int(h * (0.55 + 0.12 * layer))
        pts = [(0, h)]
        for x in range(0, w + 40, 40):
            pts.append((x, base + int(30 * rnd.random()) - layer * 10))
        pts.append((w, h))
        d.polygon(pts, fill=col)
    for i in range(rnd.randint(3, 7)):
        bw, bh = rnd.randint(w // 20, w // 9), rnd.randint(h // 8, h // 3)
        bx = rnd.randint(0, w - bw)
        d.rectangle([bx, h - bh, bx + bw, h], fill=(rnd.randint(20, 70), rnd.randint(20, 60), rnd.randint(30, 80)))
        for wy in range(h - bh + 10, h - 10, 22):
            for wx in range(bx + 8, bx + bw - 8, 18):
                if rnd.random() < 0.5:
                    d.rectangle([wx, wy, wx + 7, wy + 9], fill=(255, 220, 130))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=80)
    return buf.getvalue()


PIC_CACHE = {}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, ctype="application/json; charset=utf-8"):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        path = u.path
        with LOCK:
            key = re.sub(r"/\d+", "/N", path) if not path.startswith("/t/p/") else "/t/p/*"
            STATE["requests"][key] = STATE["requests"].get(key, 0) + 1
        if path == "/stats":
            return self.send(200, {"requests": STATE["requests"], "image_lang": STATE["image_lang"][-5:], "bad_auth": STATE["bad_auth"]})
        if path == "/ctl":
            if q.get("reset"):
                STATE["fail"] = set(); STATE["slow"] = 0
            if q.get("fail") is not None:
                STATE["fail"] = set(x for x in q["fail"].split(",") if x)
            if q.get("slow") is not None:
                STATE["slow"] = int(q["slow"])
            return self.send(200, {"ok": True})
        m = re.match(r"^/t/p/(w\d+|original)/([A-Za-z0-9_]+\.jpg)$", path)
        if m:
            if m.group(2) in STATE["fail"] or "*" in STATE["fail"]:
                return self.send(404, b"no", "text/plain")
            if STATE["slow"]:
                time.sleep(STATE["slow"] / 1000.0)
            k = m.group(1) + m.group(2)
            if k not in PIC_CACHE:
                PIC_CACHE[k] = picture(m.group(2), m.group(1))
            return self.send(200, PIC_CACHE[k], "image/jpeg")
        if not path.startswith("/3/"):
            return self.send(404, {"status_code": 34})
        auth = self.headers.get("Authorization") or ""
        if q.get("api_key") != "testkey" and not auth.startswith("Bearer eyJtest"):
            STATE["bad_auth"] += 1
            return self.send(401, {"status_code": 7, "status_message": "Invalid API key: You must be granted a valid key.", "success": False})
        p = path[2:]
        if p == "/configuration":
            return self.send(200, {"images": {"base_url": BASE + "/t/p/", "secure_base_url": BASE + "/t/p/",
                                              "backdrop_sizes": ["w300", "w780", "w1280", "original"]}})
        if p == "/search/keyword":
            names = {"christmas": 207317, "new year's eve": 613, "new year": 162846}
            qq = q.get("query", "").lower()
            res = [{"id": names[qq], "name": qq}] if qq in names else []
            if qq == "christmas":
                res.append({"id": 9999, "name": "christmas party"})
            return self.send(200, {"page": 1, "results": res, "total_pages": 1})
        m = re.match(r"^/discover/(movie|tv)$", p)
        if m:
            return self.send(200, discover(m.group(1), q))
        m = re.match(r"^/search/(movie|tv)$", p)
        if m:
            return self.send(200, search(m.group(1), q))
        m = re.match(r"^/(movie|tv)/(\d+)/images$", p)
        if m:
            STATE["image_lang"].append(q.get("include_image_language"))
            doc = images(m.group(1), int(m.group(2)))
            return self.send(200, doc) if doc else self.send(404, {"status_code": 34})
        return self.send(404, {"status_code": 34})


def serve(port=PORT):
    srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    srv.daemon_threads = True
    return srv


if __name__ == "__main__":
    s = serve()
    print("fake TMDB on %s (%d titles)" % (BASE, len(CAT)), flush=True)
    s.serve_forever()
