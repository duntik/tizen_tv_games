# -*- coding: utf-8 -*-
"""Bundled picture questions of «Квиз» (0.3.0): only free or own assets.

* flags      — flag-icons 7.9.0 SVGs (MIT, © Panayiotis Lipiridis), copied from geo/src/flags by build_questions.py
               into src/img/flags/ together with the licence;
* shapes     — country silhouettes: pre-projected paths of geo/src/data-geo.js (Natural Earth, public domain;
               world-atlas ISC © Mike Bostock) embedded as inline SVG;
* drawings   — clocks, counting, polygons, dice and road-sign-like pictograms drawn here, in code (own work).

Every item: {"id", "type": "image", "text", "options": [4], "correct", "category", "difficulty",
             "image": {"kind": "flag"|"svg", "src"|"svg", "w", "h"}, "fx": [allowed reveal effects]}
"""
import math
import random

# (iso, difficulty) — well-known flags; heavy SVGs (Spain, Mexico, Croatia, Serbia: 30–180 KB) are left out
FLAGS = [
    ("RU", 1), ("FR", 1), ("DE", 1), ("IT", 1), ("GB", 1), ("US", 1), ("CA", 1), ("JP", 1), ("CN", 1), ("BR", 1),
    ("AU", 2), ("IN", 2), ("GR", 2), ("TR", 1), ("SE", 2), ("NO", 2), ("FI", 2), ("DK", 2), ("IS", 3), ("IE", 2),
    ("NL", 2), ("BE", 2), ("CH", 1), ("AT", 2), ("PL", 2), ("CZ", 2), ("UA", 2), ("KZ", 2), ("KR", 2), ("VN", 2),
    ("TH", 2), ("ID", 3), ("AR", 2), ("CL", 3), ("PE", 3), ("CO", 3), ("CU", 2), ("JM", 2), ("ZA", 2), ("EG", 3),
    ("KE", 3), ("NG", 3), ("MA", 3), ("DZ", 3), ("GH", 3), ("SN", 3), ("LV", 2), ("LT", 2), ("EE", 2), ("BY", 2),
    ("HU", 3), ("RO", 3), ("BG", 3), ("SK", 3), ("MN", 3), ("NP", 2), ("SG", 3), ("MY", 3), ("BD", 3), ("PT", 2),
    ("NZ", 3), ("IL", 3), ("SA", 3), ("PK", 3),
]
# flags that are easy to mix up are offered together on purpose (the wrong options come from this first)
LOOKALIKE = [
    ["RU", "NL", "SK", "SI"], ["FR", "NL", "RU", "LU"], ["IT", "IE", "MX", "HU"], ["IE", "IT", "CI", "IN"],
    ["RO", "TD", "BE", "MD"], ["BE", "DE", "RO", "TD"], ["DE", "BE", "LT", "AM"], ["ID", "MC", "PL", "SG"],
    ["PL", "ID", "MC", "AT"], ["AU", "NZ", "GB", "FJ"], ["NZ", "AU", "GB", "FJ"], ["SE", "FI", "NO", "DK"],
    ["NO", "IS", "DK", "SE"], ["FI", "SE", "IS", "EE"], ["DK", "NO", "CH", "SE"], ["IS", "NO", "FI", "DK"],
    ["CO", "EC", "VE", "RO"], ["LV", "AT", "PE", "CA"], ["AT", "LV", "PE", "PL"], ["PE", "AT", "LV", "CA"],
    ["EE", "LT", "FI", "LV"], ["LT", "BO", "EE", "GH"], ["SN", "ML", "GN", "CM"], ["GH", "LT", "BO", "SN"],
    ["HU", "IT", "BG", "IR"], ["BG", "HU", "IT", "LT"], ["TR", "TN", "PK", "DZ"], ["CU", "PR", "GR", "US"],
    ["CZ", "SK", "PH", "SI"], ["SK", "SI", "CZ", "RU"], ["VN", "CN", "MA", "TR"], ["CN", "VN", "TW", "KR"],
    ["KR", "JP", "TW", "MN"], ["JP", "BD", "KR", "PW"], ["BD", "JP", "PW", "LA"],
]
# (iso, difficulty) — silhouettes. Left out on purpose: countries whose outline itself is disputed
# (Russia/Ukraine, China, India/Pakistan, Israel…), see NOTES.md.
SHAPES = [
    ("IT", 1), ("JP", 2), ("CL", 2), ("GB", 2), ("AU", 1), ("BR", 2), ("US", 2), ("FR", 2), ("GR", 2), ("NO", 2),
    ("ES", 2), ("PT", 3), ("EG", 3), ("ZA", 3), ("MX", 2), ("AR", 2), ("IS", 3), ("IE", 3), ("NZ", 2), ("MG", 2),
    ("CU", 2), ("KR", 3), ("TR", 2), ("CA", 2), ("FI", 3), ("SE", 3), ("DE", 3), ("PL", 3), ("VN", 3), ("TH", 3),
    ("PH", 3), ("PE", 3), ("MN", 3), ("CO", 3),
]


# ------------------------------------------------------------------ own drawings (inline SVG, 800 x 600)
W, H = 800, 600


def svg(body, w=W, h=H, bg="#f4f1ea"):
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d">'
            '<rect width="%d" height="%d" fill="%s"/>%s</svg>') % (w, h, w, h, w, h, bg, body)


def clock(h, m):
    cx, cy, r = 400, 300, 250
    out = ['<circle cx="%d" cy="%d" r="%d" fill="#fff" stroke="#1d1b26" stroke-width="16"/>' % (cx, cy, r)]
    for i in range(60):
        a = math.radians(i * 6)
        r1 = r - (44 if i % 5 == 0 else 22)
        out.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#1d1b26" stroke-width="%d" stroke-linecap="round"/>' % (
            cx + math.sin(a) * r1, cy - math.cos(a) * r1, cx + math.sin(a) * (r - 18), cy - math.cos(a) * (r - 18), 10 if i % 5 == 0 else 4))
    ha = math.radians((h % 12) * 30 + m * 0.5)
    ma = math.radians(m * 6)
    out.append('<line x1="%d" y1="%d" x2="%.1f" y2="%.1f" stroke="#1d1b26" stroke-width="22" stroke-linecap="round"/>' % (
        cx, cy, cx + math.sin(ha) * 130, cy - math.cos(ha) * 130))
    out.append('<line x1="%d" y1="%d" x2="%.1f" y2="%.1f" stroke="#c2253b" stroke-width="12" stroke-linecap="round"/>' % (
        cx, cy, cx + math.sin(ma) * 200, cy - math.cos(ma) * 200))
    out.append('<circle cx="%d" cy="%d" r="18" fill="#1d1b26"/>' % (cx, cy))
    return svg("".join(out))


def star(x, y, r, fill):
    pts = []
    for i in range(10):
        a = math.radians(i * 36 - 90)
        rr = r if i % 2 == 0 else r * 0.45
        pts.append("%.1f,%.1f" % (x + math.cos(a) * rr, y + math.sin(a) * rr))
    return '<polygon points="%s" fill="%s"/>' % (" ".join(pts), fill)


def tri(x, y, r, fill, rot=0):
    pts = []
    for i in range(3):
        a = math.radians(i * 120 - 90 + rot)
        pts.append("%.1f,%.1f" % (x + math.cos(a) * r, y + math.sin(a) * r))
    return '<polygon points="%s" fill="%s"/>' % (" ".join(pts), fill)


def scatter(seed, n, extra):
    """n target shapes + `extra` distractors on a jittered grid (no overlaps). Returns [(x, y, is_target)]."""
    rng = random.Random(seed)
    cells = [(c, r) for c in range(7) for r in range(5)]
    rng.shuffle(cells)
    out = []
    for i, (c, r) in enumerate(cells[:n + extra]):
        out.append((70 + c * 110 + rng.randint(-14, 14), 70 + r * 115 + rng.randint(-12, 12), i < n, rng))
    return out


def count_picture(seed, n, extra, kind):
    body = []
    for x, y, target, rng in scatter(seed, n, extra):
        if kind == "stars":
            body.append(star(x, y, 40, "#e2a400") if target else '<circle cx="%d" cy="%d" r="30" fill="#3b6fd8"/>' % (x, y))
        elif kind == "triangles":
            body.append(tri(x, y, 42, "#1f9d55", rng.randint(0, 40)) if target else
                        '<rect x="%d" y="%d" width="60" height="60" rx="6" fill="#c2253b"/>' % (x - 30, y - 30))
        else:  # circles among squares and triangles
            if target:
                body.append('<circle cx="%d" cy="%d" r="32" fill="#7b3fe4"/>' % (x, y))
            else:
                body.append(tri(x, y, 40, "#e2a400") if rng.random() < .5 else
                            '<rect x="%d" y="%d" width="58" height="58" rx="4" fill="#3b6fd8"/>' % (x - 29, y - 29))
    return svg("".join(body))


def polygon(n):
    pts = []
    for i in range(n):
        a = math.radians(i * 360.0 / n - 90)
        pts.append("%.1f,%.1f" % (400 + math.cos(a) * 230, 305 + math.sin(a) * 230))
    return svg('<polygon points="%s" fill="#3b6fd8" stroke="#1d1b26" stroke-width="10" stroke-linejoin="round"/>' % " ".join(pts))


PIPS = {1: [(0, 0)], 2: [(-1, -1), (1, 1)], 3: [(-1, -1), (0, 0), (1, 1)], 4: [(-1, -1), (1, -1), (-1, 1), (1, 1)],
        5: [(-1, -1), (1, -1), (0, 0), (-1, 1), (1, 1)], 6: [(-1, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (1, 1)]}


def dice(a, b):
    body = []
    for cx, v in ((240, a), (560, b)):
        body.append('<rect x="%d" y="160" width="280" height="280" rx="44" fill="#fff" stroke="#1d1b26" stroke-width="12"/>' % (cx - 140))
        for dx, dy in PIPS[v]:
            body.append('<circle cx="%d" cy="%d" r="26" fill="#1d1b26"/>' % (cx + dx * 80, 300 + dy * 80))
    return svg("".join(body))


# road-sign-like pictograms (drawn here after the shapes of the signs; not copies of any artwork)
def sign(kind):
    c = (400, 300)
    if kind == "no_entry":         # red disc, white bar
        b = '<circle cx="400" cy="300" r="230" fill="#d52b1e"/><rect x="230" y="262" width="340" height="76" fill="#fff"/>'
    elif kind == "no_traffic":     # white disc, red ring
        b = '<circle cx="400" cy="300" r="230" fill="#d52b1e"/><circle cx="400" cy="300" r="180" fill="#fff"/>'
    elif kind == "give_way":       # inverted triangle with red rim
        b = ('<polygon points="130,110 670,110 400,560" fill="#d52b1e" stroke="#d52b1e" stroke-width="20" stroke-linejoin="round"/>'
             '<polygon points="215,160 585,160 400,470" fill="#fff"/>')
    elif kind == "main_road":      # yellow diamond with white rim
        b = ('<polygon points="400,40 660,300 400,560 140,300" fill="#fff" stroke="#1d1b26" stroke-width="6"/>'
             '<polygon points="400,110 590,300 400,490 210,300" fill="#f5c400"/>')
    elif kind == "end_main":       # the same, grey, crossed out
        b = ('<polygon points="400,40 660,300 400,560 140,300" fill="#fff" stroke="#1d1b26" stroke-width="6"/>'
             '<polygon points="400,110 590,300 400,490 210,300" fill="#b8b8b8"/>'
             '<g stroke="#1d1b26" stroke-width="10"><line x1="300" y1="210" x2="490" y2="400"/><line x1="285" y1="235" x2="465" y2="415"/>'
             '<line x1="335" y1="185" x2="515" y2="365"/></g>')
    elif kind == "no_stopping":    # blue disc, red rim, red cross
        b = ('<circle cx="400" cy="300" r="230" fill="#d52b1e"/><circle cx="400" cy="300" r="185" fill="#1f5fbf"/>'
             '<g stroke="#d52b1e" stroke-width="40"><line x1="270" y1="170" x2="530" y2="430"/><line x1="530" y1="170" x2="270" y2="430"/></g>')
    elif kind == "no_parking":     # blue disc, red rim, one diagonal
        b = ('<circle cx="400" cy="300" r="230" fill="#d52b1e"/><circle cx="400" cy="300" r="185" fill="#1f5fbf"/>'
             '<line x1="270" y1="170" x2="530" y2="430" stroke="#d52b1e" stroke-width="40"/>')
    elif kind == "speed60":        # white disc, red ring, 60
        b = ('<circle cx="400" cy="300" r="230" fill="#d52b1e"/><circle cx="400" cy="300" r="180" fill="#fff"/>'
             '<text x="400" y="372" font-family="Arial, sans-serif" font-size="210" font-weight="700" text-anchor="middle" fill="#1d1b26">60</text>')
    elif kind == "stop":           # red octagon
        pts = " ".join("%.1f,%.1f" % (400 + math.cos(math.radians(22.5 + i * 45)) * 250, 300 + math.sin(math.radians(22.5 + i * 45)) * 250) for i in range(8))
        pts2 = " ".join("%.1f,%.1f" % (400 + math.cos(math.radians(22.5 + i * 45)) * 225, 300 + math.sin(math.radians(22.5 + i * 45)) * 225) for i in range(8))
        b = ('<polygon points="%s" fill="#fff"/><polygon points="%s" fill="#d52b1e"/>'
             '<text x="400" y="350" font-family="Arial, sans-serif" font-size="150" font-weight="700" text-anchor="middle" fill="#fff">STOP</text>') % (pts, pts2)
    else:
        raise ValueError(kind)
    return svg(b, bg="#dfe6ec")


SIGN_NAMES = {
    "no_entry": "Въезд запрещён", "no_traffic": "Движение запрещено", "give_way": "Уступите дорогу",
    "main_road": "Главная дорога", "end_main": "Конец главной дороги", "no_stopping": "Остановка запрещена",
    "no_parking": "Стоянка запрещена", "speed60": "Ограничение скорости 60 км/ч", "stop": "Движение без остановки запрещено",
}


def battery(n):
    body = ['<rect x="170" y="190" width="420" height="220" rx="30" fill="none" stroke="#1d1b26" stroke-width="22"/>',
            '<rect x="600" y="250" width="40" height="100" rx="10" fill="#1d1b26"/>']
    for i in range(4):
        body.append('<rect x="%d" y="215" width="80" height="170" rx="10" fill="%s"/>' % (198 + i * 98, "#1f9d55" if i < n else "#d8d4cc"))
    return svg("".join(body))


ICONS = {
    "power": ('<path d="M330 205 A140 140 0 1 0 470 205" fill="none" stroke="#1d1b26" stroke-width="34" stroke-linecap="round"/>'
              '<line x1="400" y1="140" x2="400" y2="300" stroke="#1d1b26" stroke-width="34" stroke-linecap="round"/>', "Включение и выключение"),
    "play": ('<polygon points="310,170 310,430 520,300" fill="#1d1b26"/>', "Воспроизведение"),
    "pause": ('<rect x="300" y="170" width="70" height="260" rx="10" fill="#1d1b26"/><rect x="430" y="170" width="70" height="260" rx="10" fill="#1d1b26"/>', "Пауза"),
    "stop": ('<rect x="290" y="190" width="220" height="220" rx="16" fill="#1d1b26"/>', "Стоп"),
    "mute": ('<polygon points="250,250 320,250 410,170 410,430 320,350 250,350" fill="#1d1b26"/>'
             '<g stroke="#c2253b" stroke-width="28" stroke-linecap="round"><line x1="460" y1="240" x2="570" y2="360"/><line x1="570" y1="240" x2="460" y2="360"/></g>', "Звук выключен"),
    "wifi": ('<g fill="none" stroke="#1d1b26" stroke-width="30" stroke-linecap="round"><path d="M220 270 A250 250 0 0 1 580 270"/>'
             '<path d="M280 330 A165 165 0 0 1 520 330"/><path d="M340 390 A85 85 0 0 1 460 390"/></g><circle cx="400" cy="445" r="26" fill="#1d1b26"/>', "Беспроводная сеть Wi-Fi"),
    "eject": ('<polygon points="400,160 540,340 260,340" fill="#1d1b26"/><rect x="260" y="380" width="280" height="50" rx="10" fill="#1d1b26"/>', "Извлечь диск"),
}


def drawings():
    """[(id, text, svg, right, [wrong×3], category, difficulty, explanation)]"""
    out = []
    for i, (h, m, wrong) in enumerate([(3, 0, ["9:00", "12:15", "4:00"]), (9, 30, ["6:45", "10:30", "9:00"]),
                                      (6, 15, ["3:30", "6:45", "9:30"]), (12, 45, ["9:00", "1:45", "11:45"]),
                                      (4, 20, ["5:20", "4:40", "3:20"]), (10, 10, ["2:50", "11:10", "10:50"])]):
        out.append(("ic%d" % (i + 1), "Который час на этих часах?", clock(h, m), "%d:%02d" % (h, m), wrong, "misc",
                    1 if m in (0, 30) else 2, "Короткая стрелка — часы, длинная — минуты."))
    for i, (n, extra, kind, what) in enumerate([(7, 9, "stars", "звёздочек"), (9, 8, "triangles", "треугольников"),
                                               (11, 9, "circles", "кругов"), (8, 12, "stars", "звёздочек"),
                                               (12, 8, "triangles", "треугольников")]):
        out.append(("in%d" % (i + 1), "Сколько %s на картинке?" % what, count_picture("count%d" % i, n, extra, kind), str(n),
                    [str(n - 1), str(n + 1), str(n + 2)], "misc", 2, None))
    for i, n in enumerate([5, 6, 7, 8]):
        names = {5: "Пять", 6: "Шесть", 7: "Семь", 8: "Восемь"}
        wrong = [names[k] for k in (5, 6, 7, 8) if k != n]
        out.append(("ip%d" % (i + 1), "Сколько сторон у этой фигуры?", polygon(n), names[n], wrong, "misc", 1 if n <= 6 else 2, None))
    for i, (a, b) in enumerate([(3, 5), (6, 4), (2, 6)]):
        s = a + b
        out.append(("id%d" % (i + 1), "Сколько очков выпало на двух кубиках?", dice(a, b), str(s), [str(s - 1), str(s + 1), str(s + 2)], "misc", 1, None))
    keys = list(SIGN_NAMES)
    for i, k in enumerate(keys):
        rng = random.Random("sign" + k)
        others = [SIGN_NAMES[o] for o in keys if o != k]
        # close confusions first
        close = {"no_stopping": ["Стоянка запрещена"], "no_parking": ["Остановка запрещена"], "no_entry": ["Движение запрещено"],
                 "no_traffic": ["Въезд запрещён"], "main_road": ["Конец главной дороги"], "end_main": ["Главная дорога"],
                 "speed60": ["Минимальная скорость 60 км/ч"], "give_way": ["Главная дорога"], "stop": ["Уступите дорогу"]}[k]
        rest = [o for o in others if o not in close]
        rng.shuffle(rest)
        wrong = (close + rest)[:3]
        out.append(("is%d" % (i + 1), "Что означает этот дорожный знак?", sign(k), SIGN_NAMES[k], wrong, "tech", 2,
                    "Знак «STOP» по правилам называется «Движение без остановки запрещено»." if k == "stop" else None))
    for i, n in enumerate([1, 2, 3]):
        pct = {1: "25 %", 2: "50 %", 3: "75 %"}[n]
        wrong = [p for p in ("25 %", "50 %", "75 %", "100 %") if p != pct]
        out.append(("ib%d" % (i + 1), "Сколько примерно заряда осталось?", battery(n), pct, wrong, "tech", 1, None))
    keys = list(ICONS)
    for i, k in enumerate(keys):
        rng = random.Random("icon" + k)
        close = {"play": ["Пауза"], "pause": ["Воспроизведение"], "stop": ["Пауза"], "power": ["Перезагрузка"], "mute": ["Громкость на максимум"],
                 "wifi": ["Мобильная связь"], "eject": ["Воспроизведение"]}[k]
        rest = [ICONS[o][1] for o in keys if o != k and ICONS[o][1] not in close]
        rng.shuffle(rest)
        out.append(("ii%d" % (i + 1), "Что означает этот значок на технике?", svg(ICONS[k][0]), ICONS[k][1], (close + rest)[:3], "tech", 1, None))
    return out


# ------------------------------------------------------------------ English (the English game)
SIGN_NAMES_EN = {
    "no_entry": "No entry", "no_traffic": "No vehicles", "give_way": "Give way",
    "no_stopping": "No stopping", "no_parking": "No waiting", "speed60": "Speed limit 60", "stop": "Stop",
}
ICON_NAMES_EN = {"power": "Power on / off", "play": "Play", "pause": "Pause", "stop": "Stop", "mute": "Sound off",
                 "wifi": "Wi-Fi network", "eject": "Eject"}


def drawings_en():
    """{qid: (text, right, [wrong×3], explanation)} for the drawings that make sense in English (UK road signs only)."""
    out = {}
    for i, (h, m, wrong) in enumerate([(3, 0, ["9:00", "12:15", "4:00"]), (9, 30, ["6:45", "10:30", "9:00"]),
                                      (6, 15, ["3:30", "6:45", "9:30"]), (12, 45, ["9:00", "1:45", "11:45"]),
                                      (4, 20, ["5:20", "4:40", "3:20"]), (10, 10, ["2:50", "11:10", "10:50"])]):
        out["ic%d" % (i + 1)] = ("What time does this clock show?", "%d:%02d" % (h, m), wrong, "The short hand shows the hours, the long one the minutes.")
    for i, (n, what) in enumerate([(7, "stars"), (9, "triangles"), (11, "circles"), (8, "stars"), (12, "triangles")]):
        out["in%d" % (i + 1)] = ("How many %s are in the picture?" % what, str(n), [str(n - 1), str(n + 1), str(n + 2)], None)
    names = {5: "Five", 6: "Six", 7: "Seven", 8: "Eight"}
    for i, n in enumerate([5, 6, 7, 8]):
        out["ip%d" % (i + 1)] = ("How many sides does this shape have?", names[n], [names[k] for k in (5, 6, 7, 8) if k != n], None)
    for i, (a, b) in enumerate([(3, 5), (6, 4), (2, 6)]):
        s = a + b
        out["id%d" % (i + 1)] = ("What is the total on the two dice?", str(s), [str(s - 1), str(s + 1), str(s + 2)], None)
    keys = list(SIGN_NAMES)
    close = {"no_stopping": ["No waiting"], "no_parking": ["No stopping"], "no_entry": ["No vehicles"], "no_traffic": ["No entry"],
             "speed60": ["Minimum speed 60"], "give_way": ["Stop"], "stop": ["Give way"]}
    for i, k in enumerate(keys):
        if k not in SIGN_NAMES_EN:
            continue                       # priority-road signs are not used in the UK
        rng = random.Random("sign-en" + k)
        rest = [SIGN_NAMES_EN[o] for o in SIGN_NAMES_EN if o != k and SIGN_NAMES_EN[o] not in close[k]]
        rng.shuffle(rest)
        out["is%d" % (i + 1)] = ("What does this road sign mean?", SIGN_NAMES_EN[k], (close[k] + rest)[:3], None)
    for i, n in enumerate([1, 2, 3]):
        pct = {1: "25 %", 2: "50 %", 3: "75 %"}[n]
        out["ib%d" % (i + 1)] = ("About how much charge is left?", pct, [p for p in ("25 %", "50 %", "75 %", "100 %") if p != pct], None)
    keys = list(ICONS)
    for i, k in enumerate(keys):
        rng = random.Random("icon-en" + k)
        cl = {"play": ["Pause"], "pause": ["Play"], "stop": ["Pause"], "power": ["Restart"], "mute": ["Maximum volume"],
              "wifi": ["Mobile signal"], "eject": ["Play"]}[k]
        rest = [ICON_NAMES_EN[o] for o in keys if o != k and ICON_NAMES_EN[o] not in cl]
        rng.shuffle(rest)
        out["ii%d" % (i + 1)] = ("What does this symbol on a device mean?", ICON_NAMES_EN[k], (cl + rest)[:3], None)
    return out
