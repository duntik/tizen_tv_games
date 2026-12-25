#!/usr/bin/env python3
"""Photo credits of the hl_facts pack, offline: HTML stripping and formatting of the Commons
extmetadata, title normalisation / redirects, batching, and a Commons outage.   python3 tests/test_credits.py"""
import importlib.util, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("hl_facts", os.path.join(os.path.dirname(HERE), "packs", "hl_facts.py"))
hl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hl)
results = []


def check(cond, label, extra=""):
    results.append(bool(cond))
    print(("  PASS  " if cond else "  FAIL  ") + label + ((" -- " + repr(extra)) if (extra is not None and not cond) else ""), flush=True)


def meta(artist=None, lic=None, terms=None):
    m = {}
    if artist is not None: m["Artist"] = {"value": artist, "source": "commons-desc-page"}
    if lic is not None: m["LicenseShortName"] = {"value": lic, "source": "commons-desc-page", "hidden": ""}
    if terms is not None: m["UsageTerms"] = {"value": terms, "source": "commons-desc-page", "hidden": ""}
    return m


# the answer of commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=extmetadata&formatversion=2 (shape copied from the API)
CANNED = {
    "batchcomplete": True,
    "query": {
        "normalized": [{"fromencoded": False, "from": "File:mount_everest.jpg", "to": "File:Mount everest.jpg"}],
        "redirects": [{"from": "File:Old name.jpg", "to": "File:New name.jpg"}],
        "pages": [
            {"ns": 6, "title": "File:Mount everest.jpg", "imagerepository": "shared", "imageinfo": [{"extmetadata": meta(
                '<a href="//commons.wikimedia.org/wiki/User:Shrimpo1967" title="User:Shrimpo1967">Shrimpo1967</a>', "CC BY-SA 2.0", "Creative Commons Attribution-Share Alike 2.0")}]},
            {"ns": 6, "title": "File:New name.jpg", "imagerepository": "shared", "imageinfo": [{"extmetadata": meta(
                '<bdi><a href="https://www.wikidata.org/wiki/Q5598" class="extiw">Rembrandt</a>\n</bdi>', "Public domain", "Public domain")}]},
            {"ns": 6, "title": "File:Anonymous.jpg", "imagerepository": "shared", "imageinfo": [{"extmetadata": meta(
                '<span class="fn value">Unknown author</span><span style="display: none;">Unknown author</span>', "Public domain")}]},
            {"ns": 6, "title": "File:No artist.jpg", "imagerepository": "shared", "imageinfo": [{"extmetadata": meta(None, "CC0")}]},
            {"ns": 6, "title": "File:Long.jpg", "imagerepository": "shared", "imageinfo": [{"extmetadata": meta(
                '<div class="fn">Photo by <b>Jean-Baptiste&nbsp;de&nbsp;la Montagne-Sainte-Geneviève</b> &amp; friends,\n  <i>Paris</i></div>', "CC BY 3.0")}]},
            {"ns": 6, "title": "File:Terms only.jpg", "imagerepository": "shared", "imageinfo": [{"extmetadata": meta("Ivan  Petrov", None, "Attribution")}]},
            {"ns": 6, "title": "File:Nothing.jpg", "imagerepository": "shared", "imageinfo": [{"extmetadata": {}}]},
            {"ns": 6, "title": "File:Script.jpg", "imagerepository": "shared", "imageinfo": [{"extmetadata": meta(
                '<script>alert(1)</script>&lt;b&gt;Bob&lt;/b&gt; <span>Smith</span> , <a>NASA</a>', "PD-USGov")}]},
            {"ns": 6, "title": "File:Missing.jpg", "missing": True, "imagerepository": ""},
        ],
    },
}

print("== plain_text / format_credit")
check(hl.plain_text("<a href='x'>A</a>  &amp;\n <b>B</b>") == "A & B", "tags stripped, entities decoded, spaces collapsed", hl.plain_text("<a href='x'>A</a>  &amp;\n <b>B</b>"))
check(hl.plain_text("x" * 60, 40) == "x" * 39 + "…" and len(hl.plain_text("x" * 60, 40)) == 40, "long text cut to 40 characters with an ellipsis")
check(hl.plain_text(None) == "" and hl.plain_text(5) == "", "non-strings give an empty string")
check(hl.format_credit(meta("<a>Foo</a>", "CC BY-SA 4.0")) == "Foo · CC BY-SA 4.0", "author · licence")
check(hl.format_credit(meta(None, "Public domain")) == "Public domain", "no author: just the licence")
check(hl.format_credit(meta("Unknown author", "Public domain")) == "Public domain", "«Unknown author» counts as no author")
check(hl.format_credit(meta("Foo", None, None)) == "Foo", "no licence: just the author")
check(hl.format_credit({}) is None and hl.format_credit(None) is None, "nothing usable: no credit")
check(hl.file_of("https://commons.wikimedia.org/wiki/Special:FilePath/Mount_Everest%20from%20%C3%A9.jpg?width=640") == "Mount Everest from é.jpg", "file name from the image URL")

print("== parse_credits on a canned API answer")
got = hl.parse_credits(CANNED)
want = {
    "File:Mount everest.jpg": "Shrimpo1967 · CC BY-SA 2.0",
    "File:mount_everest.jpg": "Shrimpo1967 · CC BY-SA 2.0",
    "File:New name.jpg": "Rembrandt · Public domain",
    "File:Old name.jpg": "Rembrandt · Public domain",
    "File:Anonymous.jpg": "Public domain",
    "File:No artist.jpg": "CC0",
    "File:Long.jpg": "Photo by Jean-Baptiste de la Montagne-S… · CC BY 3.0",
    "File:Terms only.jpg": "Ivan Petrov · Attribution",
    "File:Script.jpg": "Bob Smith, NASA · PD-USGov",
}
for k, v in want.items():
    check(got.get(k) == v, "%s -> %s" % (k, v), got.get(k))
check("File:Nothing.jpg" not in got and "File:Missing.jpg" not in got, "files without metadata or missing files get no credit")
check(all(len(v) <= hl.CREDIT_MAX and "<" not in v and ">" not in v for v in got.values()), "no credit is long or has HTML left in it")
check(hl.parse_credits({"error": {"code": "maxlag"}}) == {} and hl.parse_credits(None) == {}, "an error answer gives no credits")
v1 = {"query": {"pages": {"-1": CANNED["query"]["pages"][-1], "12": CANNED["query"]["pages"][0]}}}
check(hl.parse_credits(v1) == {"File:Mount everest.jpg": "Shrimpo1967 · CC BY-SA 2.0"}, "formatversion 1 (pages as a dict) works too")


class Ctx(object):
    def __init__(self, fail_from=None, previous=None):
        self.calls, self.logs, self.fail_from, self.previous = [], [], fail_from, previous

    def log(self, m): self.logs.append(m)

    def commons_api(self, params):
        self.calls.append(params)
        if self.fail_from is not None and len(self.calls) > self.fail_from:
            raise RuntimeError("HTTP 503 from commons.wikimedia.org (gave up after 4 attempts)")
        titles = params["titles"].split("|")
        return {"query": {"pages": [{"title": t, "imageinfo": [{"extmetadata": meta("<a>Author %s</a>" % t[5:], "CC BY-SA 4.0")}]} for t in titles]}}


print("== Commons boilerplate in Artist (seen in the first real build)")
for raw, want in [("See File history below for details.", "CC BY-SA 4.0"), ("See File history, below, for details.", "CC BY-SA 4.0"),
                  ("See below.", "CC BY-SA 4.0"), ("File:Ferris Wheel - Port of Nagoya.JPG: derivative work", "CC BY-SA 4.0"),
                  ("No machine-readable author provided. SKopp assumed (based on copyright claims).", "SKopp · CC BY-SA 4.0"),
                  ("Original uploader was Dav5nyc at en.wikipedia", "Dav5nyc · CC BY-SA 4.0"),
                  ("Aconcagua (talk) 17:55, 1 June 2009 (UTC)", "Aconcagua · CC BY-SA 4.0"),
                  ("David C. Thomas (en:User:DavidThomas71)", "David C. Thomas · CC BY-SA 4.0"),
                  ("Drawn by User:SKopp", "Drawn by SKopp · CC BY-SA 4.0"),
                  ("Nightstallion et al., see File history for details", "Nightstallion et al. · CC BY-SA 4.0"),
                  ('<a href="//commons.wikimedia.org/wiki/User:A.Savin" title="User:A.Savin">A.Savin</a>', "A.Savin · CC BY-SA 4.0"),
                  ("see upload history", "CC BY-SA 4.0"), ("See above.", "CC BY-SA 4.0"),
                  ("SKopp & others (see upload log)", "SKopp & others · CC BY-SA 4.0"),
                  ("The original uploader was Vizu at Russian Wikipedia.", "Vizu · CC BY-SA 4.0"),
                  ("Original upload by Nightstallion", "Nightstallion · CC BY-SA 4.0"),
                  ("Sorens at English Wikipedia", "Sorens · CC BY-SA 4.0"), ("Fred Hsu on en.wikipedia", "Fred Hsu · CC BY-SA 4.0"),
                  ("Tonio94 (talk · contribs)", "Tonio94 · CC BY-SA 4.0"), ("SVG by Vzb83~commonswiki et al.", "SVG by Vzb83 et al. · CC BY-SA 4.0"),
                  ("Samuel Wiki", "Samuel Wiki · CC BY-SA 4.0"), ("Petrus Potgieter, Petrus at en.wikipedia", "Petrus Potgieter, Petrus · CC BY-SA 4.0")]:
    got = hl.format_credit(meta(raw, "CC BY-SA 4.0"))
    check(got == want, "%r -> %r" % (raw[:44], want), got)

print("== fetch_credits / add_credits")
files = ["Pic %d.jpg" % i for i in range(120)]
ctx = Ctx()
got, n, failed = hl.fetch_credits(ctx, files + files[:10])
check(n == 3 and len(ctx.calls) == 3 and all(len(c["titles"].split("|")) <= 50 for c in ctx.calls), "120 distinct files -> 3 requests of at most 50", [len(c["titles"].split("|")) for c in ctx.calls])
check(all(c["iiprop"] == "extmetadata" and c["iiextmetadatafilter"] == "Artist|LicenseShortName|UsageTerms" and c["prop"] == "imageinfo" for c in ctx.calls), "the request asks only for Artist, LicenseShortName, UsageTerms")
check(len(got) == 120 and got["Pic 7.jpg"] == "Author Pic 7.jpg · CC BY-SA 4.0", "every file got its credit", len(got))
longnames = ["Файл с очень длинным русским названием номер %d.jpg" % i for i in range(50)]
ctx = Ctx(); hl.fetch_credits(ctx, longnames)
check(len(ctx.calls) >= 2, "long non-Latin names are split into more batches (query string kept short)", len(ctx.calls))

def pack():
    return [{"id": "mountains", "items": [{"id": "Q%d" % i, "name": "Гора %d" % i, "v": 1000 + i,
                                            "img": "https://commons.wikimedia.org/wiki/Special:FilePath/Pic%%20%d.jpg?width=640" % i} for i in range(120)]
                                          + [{"id": "Q999", "name": "Без фото", "v": 5}]}]
cats = pack(); ctx = Ctx(); hl.add_credits(ctx, cats)
check(sum(1 for it in cats[0]["items"] if "credit" in it) == 120 and "credit" not in cats[0]["items"][-1], "add_credits: every photo credited, an item without a photo gets none")
check(any("photo credits: 120 of 120" in m for m in ctx.logs), "the build log counts the credits", ctx.logs)
cats = pack(); ctx = Ctx(fail_from=1); hl.add_credits(ctx, cats)
check(sum(1 for it in cats[0]["items"] if "credit" in it) == 50, "Commons fails after the first batch: the first 50 keep their credit, the rest have none")
cats = pack(); ctx = Ctx(fail_from=0); hl.add_credits(ctx, cats)
check(not any("credit" in it for it in cats[0]["items"]) and len(ctx.calls) == 3, "Commons down: no credits, no exception, it stops after 3 failures", len(ctx.calls))
prev = {"categories": [{"items": [{"img": cats[0]["items"][3]["img"], "credit": "Old Author · CC BY 2.0"}]}]}
cats = pack(); ctx = Ctx(fail_from=0, previous=prev); hl.add_credits(ctx, cats)
check(cats[0]["items"][3].get("credit") == "Old Author · CC BY 2.0", "Commons down: the credit of the previous pack is kept for the same photo")

# build() credits each category as soon as it is collected, with one book for the whole build
class Late(Ctx):                                 # the build's time budget runs out after the 2nd request
    def commons_api(self, params):
        if len(self.calls) >= 2:
            self.calls.append(params)
            raise RuntimeError("build time budget exhausted (no attempt made)")
        return Ctx.commons_api(self, params)
c1 = pack()[0]; c2 = pack()[0]; c3 = pack()[0]
for it in [i for i in c2["items"] if "img" in i]:
    it["img"] = it["img"].replace("Pic%20", "Other%20")
ctx = Ctx(); book = hl.CreditBook(ctx)
hl.add_credits(ctx, [c1], book); hl.add_credits(ctx, [c3], book); book.report([c1, c3])
check(len(ctx.calls) == 3 and all("credit" in it for it in c3["items"] if "img" in it),
      "one book per build: a photo already asked about (same file in a later category) is not asked again", len(ctx.calls))
check(any("photo credits: 240 of 240" in m for m in ctx.logs), "the book's report counts every category", ctx.logs[-1:])
c1 = pack()[0]; ctx = Late(); book = hl.CreditBook(ctx)
c1["items"] = c1["items"][:100]
hl.add_credits(ctx, [c1], book); hl.add_credits(ctx, [c2], book)
check(all("credit" in it for it in c1["items"] if "img" in it) and not any("credit" in it for it in c2["items"]),
      "time budget gone late in the build: the categories credited before keep their credits")

class Broken(Ctx):
    def commons_api(self, params): return {"query": {"pages": "junk"}}
cats = pack(); hl.add_credits(Broken(), cats)
check(not any("credit" in it for it in cats[0]["items"]), "a junk answer gives no credits and no exception")

print("\n%d checks, %d failed" % (len(results), results.count(False)))
sys.exit(1 if False in results else 0)
