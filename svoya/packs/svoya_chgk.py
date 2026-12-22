# -*- coding: utf-8 -*-
"""
Content pack for «Своя игра»: «Своя игра» themes from the question database of the Internet club
«Что? Где? Когда?» — https://db.chgk.info/ (type «Я» = «Своя игра»).

FOR HOME USE ONLY. The database licence (https://db.chgk.info/copyright) lets users use its questions
«для тренировок и проведения турниров местного характера» with the source named by its full URL, forbids any
change to the content of the questions and any commercial use. This pack therefore:
  * runs only on the owner's home server, for games in the family — nothing is bundled into the TV app;
  * keeps question, answer and comment texts exactly as published (it only splits a theme into its five
    numbered questions and normalises whitespace);
  * stores the full URL of the tour and the authors with every theme; the TV shows them under each question;
  * skips themes with pictures/handouts that cannot be played from text.
Do not publish or redistribute the built JSON (data/svoya_chgk.json). Remove this file from the hub's packs/
folder if you do not want it.

Source: the public XML endpoint of db.chgk.info, e.g.
    https://db.chgk.info/xml/random/from_2012-01-01/types5/limit100
(types5 = «Своя игра»; used the same way by open-source projects such as github.com/Hypnosphi/svojak).
Every build fetches two random batches and adds new themes to the ones collected before (up to MAX_THEMES),
so the set grows a little every few days. The hub has no helper for XML, so this pack does its own HTTP with
the hub's User-Agent, a timeout and a few retries (see NOTES.md, «hub limitations»).

NOTE: the endpoint was NOT reachable from the development machine; the parser is tested against canned XML in
the same format (tests/fake_chgk.py). Check once on the home server:
    python3 server.py --packs-dir <this folder> --build-pack svoya_chgk --out /tmp/chgk.json
"""

import os
import re
import time
import urllib.request
import xml.etree.ElementTree as ET

NAME = "svoya_chgk"
TTL_HOURS = 24 * 3
DESCRIPTION = "Своя игра: темы из базы вопросов ЧГК (db.chgk.info) — только для домашней игры"
MAX_PROBLEMS = 0
VERSION = 1
BASE = os.environ.get("SVOYA_CHGK_URL", "https://db.chgk.info").rstrip("/")
BATCHES = 2
BATCH_URL = "/xml/random/from_2012-01-01/types5/limit100"
MAX_THEMES = 400
MIN_THEMES = int(os.environ.get("SVOYA_CHGK_MIN_THEMES", "8"))
MAX_Q = 300                    # longer questions do not fit the TV screen

_CYR = re.compile(r"[А-Яа-яЁё]")
_MEDIA = re.compile(r"\(pic:|\(aud:|\(video:|раздат|<img|\[Раздаточный", re.I)


def _fetch_text(ctx, url):
    fetcher = getattr(ctx, "_fetcher", None)
    ua = getattr(fetcher, "user_agent", "tvgames-hub/0.1 (home LAN party hub)")
    timeout = getattr(fetcher, "timeout", 60)
    last = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": "application/xml, text/xml"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                ctx.requests = getattr(ctx, "requests", 0) + 1
                return r.read().decode("utf-8", "replace")
        except Exception as e:      # network error, 5xx …
            last = e
            time.sleep(2 * (2 ** attempt) if not os.environ.get("SVOYA_FAST") else 0)
    raise RuntimeError("cannot fetch %s: %s" % (url, last))


def _ws(s):
    return re.sub(r"\s+", " ", s or "").strip()


def split_numbered(text, with_title):
    """«Тема. 1. q 2. q … 5. q» (or 10. 20. …) -> (title, {1: q, …}). Numbers must come in order."""
    text = (text or "").replace("\r", "")
    pos, marks = 0, []
    for n in range(1, 6):
        m = re.compile(r"(?:^|\s)(%d0?)\.\s" % n).search(text, pos)
        if not m:
            break
        marks.append((n, m.start(1), m.end()))
        pos = m.end()
    if not marks:
        return (_ws(text) if with_title else ""), {}
    title = _ws(text[:marks[0][1]]) if with_title else ""
    parts = {}
    for i, (n, start, end) in enumerate(marks):
        stop = marks[i + 1][1] if i + 1 < len(marks) else len(text)
        parts[n] = _ws(text[end:stop])
    return title, parts


def _field(q, *names):
    for n in names:
        el = q.find(n)
        if el is not None and el.text:
            return el.text
    return ""


def parse_batch(xml_text):
    """XML of /xml/random/… -> list of themes in the game's shape (version 1)."""
    if "<!DOCTYPE" in xml_text[:500] or "<!ENTITY" in xml_text:
        raise RuntimeError("unexpected XML (DTD)")
    root = ET.fromstring(xml_text.encode("utf-8"))
    out = []
    for q in root.iter("question"):
        qid = _ws(_field(q, "QuestionId", "questionId", "id"))
        raw_q = _field(q, "Question")
        raw_a = _field(q, "Answer")
        if not qid or not raw_q or not raw_a:
            continue
        if _MEDIA.search(raw_q) or _MEDIA.search(raw_a):
            continue
        title, qs = split_numbered(raw_q, True)
        _, ans = split_numbered(raw_a, False)
        _, com = split_numbered(_field(q, "Comments"), False)
        _, crit = split_numbered(_field(q, "PassCriteria"), False)
        title = title.rstrip(".").strip()
        if not title or len(title) > 80 or not _CYR.search(title):
            continue
        if sorted(qs) != [1, 2, 3, 4, 5] or sorted(ans) != [1, 2, 3, 4, 5]:
            continue
        items, ok = [], True
        for n in range(1, 6):
            if not qs[n] or not ans[n] or len(qs[n]) > MAX_Q or len(ans[n]) > 120:
                ok = False
                break
            it = {"q": qs[n], "a": ans[n]}
            if crit.get(n):
                it["alt"] = [crit[n][:120]]
            if com.get(n):
                it["c"] = com[n][:400]
            items.append(it)
        if not ok:
            continue
        tour = _ws(_field(q, "tourFileName", "tournamentFileName"))
        url = BASE + "/tour/" + tour if tour else BASE + "/"
        authors = _ws(_field(q, "Authors"))
        tname = _ws(_field(q, "tournamentTitle", "tourTitle"))
        src = "База вопросов ЧГК, " + url + (" · " + tname if tname else "") + (" · автор: " + authors if authors else "")
        out.append({"id": "q" + re.sub(r"[^0-9A-Za-z_-]", "", qid), "title": title, "cat": "misc", "src": src[:300], "qs": items})
    return out


def build(ctx):
    themes, seen = [], set()
    prev = ctx.previous if isinstance(ctx.previous, dict) else None
    errors = []
    for b in range(BATCHES):
        try:
            got = parse_batch(_fetch_text(ctx, BASE + BATCH_URL))
            ctx.log("batch %d: %d usable themes" % (b + 1, len(got)))
        except Exception as e:
            errors.append(str(e))
            ctx.log("batch %d failed: %s" % (b + 1, e))
            continue
        for t in got:
            if t["id"] not in seen:
                seen.add(t["id"])
                themes.append(t)
    if prev and isinstance(prev.get("themes"), list):
        for t in prev["themes"]:
            if isinstance(t, dict) and t.get("id") not in seen and len(themes) < MAX_THEMES:
                seen.add(t["id"])
                themes.append(t)
    if len(themes) < MIN_THEMES:
        raise RuntimeError("only %d themes%s" % (len(themes), (" (" + "; ".join(errors) + ")") if errors else ""))
    return {"version": VERSION, "source": "chgk", "title": "База ЧГК: «Своя игра»",
            "licence": "Вопросы базы «Что? Где? Когда?» (https://db.chgk.info/copyright): только для домашней некоммерческой игры, без изменений, с указанием источника.",
            "themes": themes[:MAX_THEMES], "finals": []}


def validate(data):
    p = []
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["wrong version"]
    ids = set()
    for t in data.get("themes", []):
        if t.get("id") in ids:
            p.append("duplicate id %s" % t.get("id"))
        ids.add(t.get("id"))
        if len(t.get("qs", [])) != 5:
            p.append("%s: not 5 questions" % t.get("id"))
        if "db.chgk.info" not in t.get("src", "") and BASE not in t.get("src", ""):
            p.append("%s: no source URL" % t.get("id"))
        for q in t.get("qs", []):
            if not q.get("q") or not q.get("a"):
                p.append("%s: empty question/answer" % t.get("id"))
    return p
