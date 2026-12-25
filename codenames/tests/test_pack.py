#!/usr/bin/env python3
"""The hub pack «codenames_words»: builds through the real hub CLI (no network), validate() rejects junk,
and the bundled src/words.js has exactly the pack's data.   python3 tests/test_pack.py"""
import copy, importlib.util, json, os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import check, summary, make_pack, ROOT

spec = importlib.util.spec_from_file_location("cw", os.path.join(ROOT, "packs", "codenames_words.py"))
cw = importlib.util.module_from_spec(spec); spec.loader.exec_module(cw)
tmp = tempfile.mkdtemp(prefix="cn-pack-")
out = make_pack(tmp)
check("validation: no problems" in out, "hub --build-pack builds codenames_words without problems", out[-300:])
data = json.load(open(os.path.join(tmp, "data", "codenames_words.json"), encoding="utf-8"))
check(data["version"] == 1 and len(data["words"]["classic"]) >= 400, "pack: version 1, classic >= 400 words")
js = open(os.path.join(ROOT, "src", "words.js"), encoding="utf-8").read()
bundled = json.loads(js[js.index("{"):js.rindex("}") + 1])
check(bundled == data, "bundled words.js == pack data (same shape and content)")
check(cw.validate(data) == [], "validate(): real data is clean")


def bad(fn, label):
    d = copy.deepcopy(data); fn(d)
    probs = cw.validate(d)
    check(probs, "validate() rejects: " + label, probs[:2])


bad(lambda d: d["words"]["classic"].append("ключ"), "a duplicate")
bad(lambda d: d["words"]["kids"].append("Apple"), "a non-Russian word")
bad(lambda d: d["words"]["kids"].append("водка"), "alcohol")
bad(lambda d: d["words"]["kids"].append("пистолет"), "a weapon")
bad(lambda d: d["words"]["classic"].append("три слова тут"), "three words on one card")
bad(lambda d: d["words"]["classic"].append("сверхдлинноеслово"), "a card text over 16 letters")
bad(lambda d: d["words"].__setitem__("kids", d["words"]["kids"][:20]), "a set that is too small")
bad(lambda d: d.__setitem__("version", 2), "a wrong version")
bad(lambda d: d["sets"][0].__setitem__("name", "Classic"), "a set name that is not Russian")
check("en" in data and cw.validate(data) == [], "the English lists are in the same pack and validate")
bad(lambda d: d["en"]["words"]["classic"].append("ключ"), "en: a Cyrillic word in the English list")
bad(lambda d: d["en"]["words"]["kids"].append("beer"), "en: alcohol")
bad(lambda d: d["en"]["words"]["kids"].append("gun"), "en: a weapon")
bad(lambda d: d["en"]["words"]["classic"].append("bank"), "en: a duplicate")
bad(lambda d: d["en"]["sets"][0].__setitem__("name", "Классика"), "en: a set name that is not English")
sys.exit(summary())
