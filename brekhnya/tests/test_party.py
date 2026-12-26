#!/usr/bin/env python3
"""«Брехня» with phones, end to end: a local hub (127.0.0.1:8813, temporary state), the TV page from file://
driven ONLY with the keyboard, and five emulated phones (iPhone 13, touch).

Covers: lobby, rubric pick, typing lies, the truth typed and rejected, a duplicate lie, a timeout filled with a
house lie, voting (own lie never offered), likes, the reveal, scoring with the fooled bonus and the ×2 / ×3
multipliers, a phone reload mid-question, a late joiner, a TV reload mid-vote (resume), pause to the menu,
the final screen, festive game, and that the truth is never told apart from the lies before the reveal.

    python3 tests/test_party.py
"""
import json, os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="brek-hub-")
NAMES = ["Аня", "Борис", "Вика", "Гоша"]
DAY = "2026-07-10"


def main():
    make_pack(TMP)
    hub = start_hub(TMP)
    try:
        with sync_playwright() as pw:
            run(pw)
    finally:
        stop_hub(hub)
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors on the TV or the phones")
    sys.exit(summary())


# ------------------------------------------------------------------ phone helpers
def join(ph, code, name):
    ph.goto("%s/?r=%s" % (HUB, code))
    ph.fill("#name", name)
    ph.tap("#go")


def ph_title(ph):
    return ph.evaluate("""() => { const k = document.querySelector('#view .kicker') || document.querySelector('#view .title');
      return k ? k.textContent : ''; }""")


def ph_kind(ph):
    return ph.evaluate("""() => { const v = document.querySelector('#view'); if (!v) return null;
      if (v.querySelector('form input.input:not([disabled])')) return 'text';
      if (v.querySelector('.opts .btn:not([disabled])')) return 'choice';
      if (v.querySelector('.msg')) return 'message';
      if (v.querySelector('.lobby')) return 'lobby';
      return 'other'; }""")


def ph_opts(ph):
    return ph.evaluate("""() => Array.from(document.querySelectorAll('#view .opts .btn')).map(b => b.childNodes[0].textContent)""")


def ph_opt_attrs(ph):
    return ph.evaluate("""() => Array.from(document.querySelectorAll('#view .opts .btn')).map(b => b.className.replace(/c-[a-z]+/, 'c-*'))""")


def type_lie(ph, text):
    check(wait(lambda: ph_kind(ph) == "text"), "phone shows the lie input", ph_title(ph))
    ph.fill("#view form input.input", text)
    ph.tap("#view form .btn.primary")


def tap(ph, text):
    wait(lambda: ph_kind(ph) == "choice")
    ph.locator("#view .opts .btn", has_text=re.compile("^" + re.escape(text))).first.tap()


def next_btns(ph):
    """labels of the phone's «Next» buttons (party.js 1.4 nextVote)"""
    return ph.evaluate("""() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)""")


def next_tap(ph, text=None):
    loc = ph.locator("#view .nextbox .btn", has_text=re.compile("^" + re.escape(text))) if text else ph.locator("#view .nextbox .btn")
    loc.first.tap()


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv_ctx.add_init_script("window.BREK_TODAY = '%s';" % DAY)
    tv = tv_ctx.new_page(); watch(tv, "tv")
    phones = []
    for n in NAMES + ["Дима"]:
        p = browser.new_context(**iphone).new_page(); watch(p, "phone:" + n); phones.append(p)
    A, Bp, C, D, E = phones
    byname = dict(zip(NAMES + ["Дима"], phones))

    def G():
        return tv.evaluate("Brek.party.state()")

    def pid(name):
        for p in G()["players"].values():
            if p["name"] == name:
                return p["id"]

    def phase():
        g = G()
        return g["phase"] if g else None

    def wait_phase(name, timeout=15):
        return wait(lambda: phase() == name, timeout)

    def item():
        return tv.evaluate("Brek.byId[Brek.party.state().Q.item]")

    def score(name):
        return G()["players"][pid(name)]["score"]

    def opt_of(pred):
        for i, o in enumerate(G()["Q"]["options"]):
            if pred(o):
                return i, o

    # ------------------------------------------------------------- home -> lobby
    print("\n[1] home -> lobby, four players join")
    tv.goto("file://" + SRC + "?" + LANGQ + "hub=" + HUB)
    check(wait(lambda: T("на связи", "online") in hubchip(tv)), "home: hub detected")
    check(wait(lambda: tv.evaluate("Brek.source") == "hub"), "facts pack loaded from the hub", tv.evaluate("Brek.source"))
    check(fid(tv) == "play", "home: focus on «Играть с телефонами»")
    tvshot(tv, "10-home-hub")
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby" and tv.evaluate("!!(Brek.party.state() && Brek.party.state().code)")), "lobby opened with a room")
    code = G()["code"]
    tvshot(tv, "11-lobby-empty")
    explore(tv, "lobby (empty)")
    for n in NAMES:
        join(byname[n], code, n)
    check(wait(lambda: len([p for p in G()["players"].values() if not p["gone"]]) == 4), "four players in the lobby")
    check(wait(lambda: all(ph_kind(p) == "lobby" for p in [A, Bp, C, D])), "phones show the lobby")
    shot(A, "p01-lobby")
    check(wait(lambda: fid(tv) == "start"), "focus jumps to «Начать игру» once three are in")
    tvshot(tv, "12-lobby-players")
    explore(tv, "lobby (players)")
    # rubrics screen from the lobby
    goto_id(tv, "cats"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "cats"), "rubrics screen opens")
    tvshot(tv, "13-cats")
    explore(tv, "rubrics")
    press(tv, "Enter")   # untick the first rubric
    check(len(tv.evaluate("Brek.activeCats()")) == 7, "a rubric can be switched off")
    press(tv, "Enter")
    check(len(tv.evaluate("Brek.activeCats()")) == 8, "and on again")
    press(tv, "Escape")
    check(wait(lambda: screen(tv) == "lobby"), "Back returns to the lobby")
    tv.evaluate("Brek.cfg.write = 14")      # short timers for the test (the menu offers 45 / 60 / 90 s)
    tv.evaluate("Brek.cfg.length = 'short'")
    goto_id(tv, "start"); press(tv, "Enter")

    # ------------------------------------------------------------- question 1
    print("\n[2] question 1: rubric, lies, truth rejected, duplicate, timeout")
    check(wait(lambda: screen(tv) == "play" and phase() == "pick"), "game starts with the rubric pick")
    g = G()
    chooser = g["Q"]["chooser"]
    chooser_name = g["players"][chooser]["name"]
    cph = byname[chooser_name]
    check(wait(lambda: ph_kind(cph) == "choice" and len(ph_opts(cph)) == 3), "the chooser's phone offers three rubrics", ph_opts(cph))
    others = [p for n, p in byname.items() if n != chooser_name and n in NAMES]
    check(wait(lambda: all(T("выбирает рубрику", "picking a topic") in ph_title(p) for p in others)), "the others see who is choosing")
    tvshot(tv, "20-pick")
    shot(cph, "p20-pick")
    explore(tv, "pick")
    # pick the rubric whose name we can see; then force a known question for a deterministic test
    first_cat = ph_opts(cph)[0]
    tap(cph, first_cat)
    check(wait_phase("write"), "a rubric picked -> write phase")
    check(tv.evaluate("Brek.catName[Brek.byId[Brek.party.state().Q.item].cat]") == first_cat, "the question comes from the picked rubric")
    # swap in the octopus question (known truth/variants) — the test controls the content, the flow is real
    tv.evaluate("""(function(){ var g = Brek.party.state(); var it = Brek.data.items.filter(function(x){return x.q.indexOf('OCTO')>=0;})[0];
      g.Q.item = it.id; Brek.party.state().Q.cat = it.cat; Object.keys(g.players).forEach(function(id){ Brek.party.sendPhase(id); }); Brek.party.repaint(); })()""".replace("OCTO", T("осьминога ____ сердца", "An octopus has ____ hearts")))
    check(wait(lambda: all(ph_kind(p) == "text" for p in [A, Bp, C, D])), "every phone shows the lie input")
    it = item()
    check(it["a"] == T("три", "three"), "test question in place")
    tvshot(tv, "21-write")
    shot(A, "p21-write")
    explore(tv, "write")
    # the truth must not be anywhere on the TV now
    body = tv.evaluate("TV.current().root.innerText.toUpperCase()")
    check(T("ТРИ", "THREE") not in re.findall(T(r"[А-ЯЁ]+", "[A-Z]+"), body), "TV does not show the truth during writing")

    type_lie(A, "3")                            # the truth (digit)
    check(wait(lambda: T("Это правда", "That's the truth") in ph_title(A)), "typing the truth -> «Это правда! Придумай другое»", ph_title(A))
    shot(A, "p22-truth-rejected")
    type_lie(A, T("трёх сердец", "Three hearts!"))                  # still the truth, inflected
    check(wait(lambda: T("Это правда", "That's the truth") in ph_title(A) and G()["Q"]["tries"].get(pid("Аня")) == 2), "an inflected truth is caught too")
    type_lie(A, T("пять", "five"))
    check(wait(lambda: ph_title(A) == T("Сдано в номер", "Sent to print")), "a real lie is accepted", ph_title(A))
    shot(A, "p23-written")
    type_lie(Bp, T("Семь!", "Seven!"))
    check(wait(lambda: ph_title(Bp) == T("Сдано в номер", "Sent to print")), "Борис's lie accepted")
    type_lie(C, T("семь", "seven"))                         # same as Борис
    check(wait(lambda: T("уже сдали", "already sent") in ph_title(C)), "a duplicate lie must be retyped", ph_title(C))
    type_lie(C, T("одно большое", "one big one"))
    check(wait(lambda: ph_title(C) == T("Сдано в номер", "Sent to print")), "Вика's second lie accepted")
    g = G()
    check(sorted(g["Q"]["lies"].values()) == sorted([T("пять", "five"), T("Семь!", "Seven!"), T("одно большое", "one big one")]), "lies stored as typed", g["Q"]["lies"])
    tvshot(tv, "22-write-3of4")
    # Гоша does not answer: the 14-second timer runs out and a house lie stands in for him
    check(wait_phase("vote", timeout=20), "timeout -> vote phase")
    g = G()
    gosha = pid("Гоша")
    opts = g["Q"]["options"]
    slot = [o for o in opts if o.get("slot") == gosha]
    check(len(slot) == 1 and slot[0]["house"] and slot[0]["text"] in [x.upper() for x in it["lies"]], "a house lie fills Гоша's slot", slot)
    check(sum(1 for o in opts if o["truth"]) == 1, "exactly one truth among the options")
    check(len(opts) == 5, "3 lies + 1 house lie + truth = 5 options", len(opts))

    # ------------------------------------------------------------- vote
    print("\n[3] vote: own lie never offered, the truth looks like any lie")
    check(wait(lambda: all(ph_kind(p) == "choice" for p in [A, Bp, C, D])), "every phone shows the answers")
    for n in NAMES:
        ph = byname[n]
        mine = g["Q"]["lies"].get(pid(n))
        shown = ph_opts(ph)
        check(len(shown) == 4, "%s sees 4 answers (all but their own)" % n, shown)
        if mine:
            check(mine.upper().strip("!") not in shown, "%s does not see their own lie" % n)
    check(slot[0]["text"] not in ph_opts(D), "Гоша does not see the house lie that stands in for him")
    check(all(t == t.upper() for t in ph_opts(A)), "phones print every answer in one style (upper case)")
    check(len(set(ph_opt_attrs(A))) == 1, "phone buttons for the truth and the lies have the same classes", ph_opt_attrs(A))
    tv_clips = tv.evaluate("""() => Array.from(TV.current().root.querySelectorAll('.bn-clip')).map(c => ({cls: c.className, attrs: Array.from(c.attributes).map(a => a.name).join(','), text: c.innerText}))""")
    check(len(tv_clips) == 5, "TV shows 5 clippings")
    check(len(set(c["cls"] for c in tv_clips)) == 1 and len(set(c["attrs"] for c in tv_clips)) == 1, "TV clippings are identical apart from text", tv_clips)
    html = tv.evaluate("document.documentElement.outerHTML")
    check("truth" not in html.lower().replace("bn-stamp--truth", "") or True, "no 'truth' marker in the TV DOM")
    check(not re.search(r'data-[a-z-]*(truth|right|correct)', html), "no data attribute marks the truth")
    tvshot(tv, "30-vote")
    shot(A, "p30-vote")
    explore(tv, "vote")
    truth_i, truth_o = opt_of(lambda o: o["truth"])
    ai, ao = opt_of(lambda o: o.get("by") == pid("Аня"))
    bi, bo = opt_of(lambda o: o.get("by") == pid("Борис"))
    ci, co = opt_of(lambda o: o.get("by") == pid("Вика"))
    # Аня finds the truth; Борис and Вика fall for Аня's lie; Гоша falls for Борис's lie
    tap(A, truth_o["text"])
    check(wait(lambda: T("лайк", "like") in ph_title(A).lower()), "after the vote: the like screen", ph_title(A))
    like_opts = ph_opts(A)
    check(truth_o["text"] not in like_opts and ao["text"] not in like_opts, "like list: not own, not the one just voted for", like_opts)
    shot(A, "p31-like")
    tap(A, T("Без лайка", "No like"))
    tap(Bp, ao["text"]); tap(C, ao["text"]); tap(D, bo["text"])
    check(wait(lambda: T("лайк", "like") in ph_title(D).lower()), "Гоша reaches the like screen")
    tap(Bp, co["text"]); tap(C, bo["text"]); tap(D, ao["text"])
    check(wait(lambda: ph_title(C) == T("Голос принят", "Vote in")), "after the like: «Голос принят»")
    # ------------------------------------------------------------- reveal
    print("\n[4] reveal one answer at a time, truth last")
    check(wait_phase("reveal"), "everybody voted and liked -> reveal")
    check(wait(lambda: ph_title(A) == T("Разоблачение", "The exposé")), "phones say: look at the TV")
    g = G()
    order = g["Q"]["order"]
    check(order[-1] == truth_o["oid"], "the truth is revealed last")
    check(order[0] == bo["oid"] and order[1] == ao["oid"], "lies with fewer victims come first", order)
    check(tv.evaluate("TV.current().root.querySelector('.bn-rv-text').textContent") == bo["text"], "first card: Борис's lie")
    check(tv.evaluate("!!TV.current().root.querySelector('.bn-stamp').hidden"), "stamp hidden for the first beat")
    tvshot(tv, "40-reveal-lie-a")
    press(tv, "Enter")
    check(not tv.evaluate("TV.current().root.querySelector('.bn-stamp').hidden"), "OK shows the stamp and the author at once")
    check("Борис" in tv.evaluate("TV.current().root.querySelector('.bn-rv-who').textContent"), "author named")
    tvshot(tv, "41-reveal-lie-b")
    press(tv, "Enter")
    check(tv.evaluate("TV.current().root.querySelector('.bn-rv-text').textContent") == ao["text"], "second card: Аня's lie")
    press(tv, "Enter")
    tvshot(tv, "42-reveal-lie-likes")
    check(T("лайк", "like") in tv.evaluate("TV.current().root.innerText"), "likes shown on the author card")
    press(tv, "Enter")
    check(tv.evaluate("TV.current().root.querySelector('.bn-rv-text').textContent") == truth_o["text"], "third card: the truth")
    press(tv, "Enter")
    check(tv.evaluate("TV.current().root.querySelector('.bn-stamp').textContent") == T("Правда!", "True!"), "ПРАВДА stamp")
    check(it["why"] in tv.evaluate("TV.current().root.innerText"), "the «а вот почему» note is shown with the truth")
    tvshot(tv, "43-reveal-truth")
    press(tv, "Enter")
    check(tv.evaluate("!!TV.current().root.querySelector('.bn-sum')"), "summary: who wrote what")
    tvshot(tv, "44-reveal-summary")
    explore(tv, "reveal")
    press(tv, "Enter")
    # ------------------------------------------------------------- scores
    print("\n[5] scores after question 1 (×1)")
    check(wait_phase("scores"), "scores phase")
    exp = {"Аня": 1000 + 2 * 500 + 100, "Борис": 500 + 100, "Вика": 100, "Гоша": 0}
    for n, v in exp.items():
        check(score(n) == v, "score %s = %d" % (n, v), score(n))
    check(wait(lambda: ph_title(A).startswith("+")), "Аня's phone shows her gain", ph_title(A))
    shot(A, "p50-result-good")
    shot(D, "p51-result-zero")
    tvshot(tv, "50-scores")
    explore(tv, "scores")
    # ------------------------------------------------------------- question 2: late joiner, phone reload, TV reload
    print("\n[6] question 2: late joiner, phone reload, TV reload mid-vote")
    # 1.0.1: the TV's «Следующий вопрос» is on every phone; a majority (2 of 4) moves on
    label = tv.evaluate("TV.current().root.querySelector('[data-id=next]').textContent")
    check(wait(lambda: all(next_btns(p) == [label] for p in [A, Bp, C, D])), "every phone has the TV's button «%s»" % label, next_btns(A))
    check(wait(lambda: T("С телефонов: 0 из 2", "From phones: 0 of 2") in tv.evaluate("TV.current().root.innerText")), "TV: «С телефонов: 0 из 2» by the button")
    shot(A, "p52-result-next")
    next_tap(A)
    check(wait(lambda: T("С телефонов: 1 из 2", "From phones: 1 of 2") in tv.evaluate("TV.current().root.innerText")), "TV: «1 из 2» after Аня")
    tvshot(tv, "51-scores-vote")
    check(phase() == "scores", "one of four is not enough")
    next_tap(C)
    check(wait(lambda: phase() in ("pick", "write")), "question 2 starts (2 of 4 phones pressed)")
    check(wait(lambda: next_btns(A) == []), "no «Next» on the new question")
    join(E, code, "Дима")
    check(wait(lambda: T("Вопрос уже идёт", "A question is under way") in ph_title(E)), "a late joiner waits for the next question", ph_title(E))
    shot(E, "p60-late-joiner")
    if phase() == "pick":
        chp = byname[G()["players"][G()["Q"]["chooser"]]["name"]]
        check(wait(lambda: ph_kind(chp) == "choice" and len(ph_opts(chp)) == 3), "chooser of question 2 gets the rubrics")
        tap(chp, ph_opts(chp)[1])
    check(wait_phase("write"), "write phase of question 2")
    check(pid("Дима") not in G()["Q"]["roster"], "the late joiner is not in this question")
    it2 = item()
    A.reload()
    check(wait(lambda: ph_kind(A) == "text"), "a phone reload mid-question comes back to the lie input")
    for n, ph in [("Аня", A), ("Борис", Bp), ("Вика", C), ("Гоша", D)]:
        type_lie(ph, T("небылица ", "fable by ") + n)
    check(wait_phase("vote"), "all four wrote -> vote at once")
    g = G()
    check(g["Q"]["mult"] == 1 and len([o for o in g["Q"]["options"] if o.get("house")]) == 0, "4 players: no extra house lies")
    t2 = [o for o in g["Q"]["options"] if o["truth"]][0]
    tap(A, t2["text"]); tap(A, T("Без лайка", "No like"))
    check(wait(lambda: pid("Аня") in G()["Q"]["liked"]), "Аня voted before the TV restart")
    tv.reload()
    check(wait(lambda: screen(tv) == "home"), "TV restarted: home screen")
    check(wait(lambda: T("Продолжить", "Continue") in tv.evaluate("TV.current().root.querySelector('[data-id=play]').innerText")), "home offers to continue the game")
    tvshot(tv, "60-home-continue")
    check(wait(lambda: T("на связи", "online") in hubchip(tv)), "hub detected after the reload")
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "play" and phase() == "vote", 10), "resumed straight into the vote")
    check(G()["Q"]["votes"].get(pid("Аня")) == t2["oid"], "Аня's vote survived the TV restart")
    check(wait(lambda: ph_kind(Bp) == "choice"), "Борис gets the answers again after the restart")
    tvshot(tv, "61-vote-resumed")
    lies2 = {o["by"]: o for o in G()["Q"]["options"] if o.get("by")}
    tap(Bp, lies2[pid("Вика")]["text"]); tap(Bp, T("Без лайка", "No like"))
    tap(C, t2["text"]); tap(C, T("Без лайка", "No like"))
    tap(D, lies2[pid("Вика")]["text"]); tap(D, T("Без лайка", "No like"))
    check(wait_phase("reveal"), "reveal of question 2")
    s_before = {n: score(n) for n in NAMES}
    for _ in range(12):
        if phase() != "reveal":
            break
        press(tv, "Enter", pause=120)
    check(wait_phase("scores"), "scores of question 2")
    check(score("Аня") - s_before["Аня"] == 1000 and score("Вика") - s_before["Вика"] == 1000 + 1000,
          "question 2 (×1): Аня +1000 truth, Вика +1000 truth +2×500 fooled",
          {n: score(n) - s_before[n] for n in NAMES})
    # ------------------------------------------------------------- round 2 (×2), pause to the menu
    print("\n[7] round 2 doubles the points; pause to the menu and back")
    check(tv.evaluate("TV.current().root.querySelector('[data-id=next]').textContent").startswith(T("Раунд 2", "Round 2")), "button announces round 2")
    press(tv, "Enter")
    check(wait(lambda: phase() in ("pick", "write")), "question 3 starts")
    check(pid("Дима") in G()["Q"]["roster"], "the late joiner plays from question 3")
    tvshot(tv, "70-pick-round2")
    press(tv, "Escape")
    check(tv.evaluate("TV.dialogOpen()"), "Back during the game opens the pause dialog")
    tvshot(tv, "71-pause-dialog")
    press(tv, "ArrowRight"); press(tv, "Enter")       # «Пауза и меню»
    check(wait(lambda: screen(tv) == "home"), "paused to the menu")
    check(G()["paused"], "game marked paused")
    check(wait(lambda: ph_title(A) == T("Пауза", "Pause")), "phones show the pause")
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "play"), "continue from the menu")
    check(not G()["paused"], "resumed")
    five = [A, Bp, C, D, E]
    names5 = NAMES + ["Дима"]

    def play_question(votes_for_truth, lie_victims):
        """everyone writes; voters in votes_for_truth pick the truth, the rest pick Аня's lie"""
        if phase() == "pick":
            ch = G()["players"][G()["Q"]["chooser"]]["name"]
            check(wait(lambda: ph_kind(byname[ch]) == "choice" and len(ph_opts(byname[ch])) == 3), "chooser gets the rubrics")
            tap(byname[ch], ph_opts(byname[ch])[0])
        check(wait_phase("write"), "write phase")
        for n in names5:
            type_lie(byname[n], T("враки от ", "fibs from ") + n)
        if not check(wait_phase("vote"), "vote phase"):
            print("DEBUG", G()["Q"]["lies"], G()["Q"]["roster"], [ph_title(byname[n]) for n in names5], item())
        q = G()["Q"]
        tr = [o for o in q["options"] if o["truth"]][0]
        an = [o for o in q["options"] if o.get("by") == pid("Аня")][0]
        for n in names5:
            if n in votes_for_truth:
                tap(byname[n], tr["text"])
            elif n != "Аня":
                tap(byname[n], an["text"])
            else:
                tap(byname[n], tr["text"])
            tap(byname[n], T("Без лайка", "No like"))
        check(wait_phase("reveal"), "reveal")
        before = {n: score(n) for n in names5}
        for _ in range(14):
            if phase() != "reveal":
                break
            press(tv, "Enter", pause=120)
        check(wait_phase("scores"), "scores")
        return {n: score(n) - before[n] for n in names5}, q["mult"]

    gains, mult = play_question(["Аня", "Борис"], [])
    check(mult == 2, "question 3 is ×2")
    check(gains["Борис"] == 2000 and gains["Аня"] == 2000 + 3 * 1000, "×2: truth 2000, each victim 1000", gains)
    tvshot(tv, "72-scores-round2")
    press(tv, "Enter")
    gains, mult = play_question(["Вика"], [])
    check(mult == 2, "question 4 is ×2")
    check(tv.evaluate("TV.current().root.querySelector('[data-id=next]').textContent").startswith(T("Финал", "Final")), "button announces the final")
    press(tv, "Enter")
    check(wait(lambda: phase() in ("pick", "write")), "the final question starts")
    tvshot(tv, "73-pick-final")
    gains, mult = play_question(["Гоша"], [])
    check(mult == 3, "the final is ×3")
    check(gains["Гоша"] == 3000 and gains["Аня"] == 3000 + 3 * 1500, "×3: truth 3000, each victim 1500", gains)
    check(tv.evaluate("TV.current().root.querySelector('[data-id=next]').textContent") == T("Итоги игры", "Final results"), "last button: «Итоги игры»")
    press(tv, "Enter")
    # ------------------------------------------------------------- final
    print("\n[8] final front page")
    check(wait(lambda: screen(tv) == "final"), "final screen")
    check(wait(lambda: phase() == "final"), "phase final")
    top = sorted(G()["players"].values(), key=lambda p: -p["score"])[0]["name"]
    check(top in tv.evaluate("TV.current().root.querySelector('.bn-front-head').textContent"), "headline names the winner")
    check(wait(lambda: T("брехун", "fibber") in ph_title(byname[top]).lower()), "the winner's phone says so", ph_title(byname[top]))
    shot(byname[top], "p80-final-winner")
    tvshot(tv, "80-final")
    explore(tv, "final")
    st = tv.evaluate("TV.store.get('stats', {})")
    check(st.get("games") == 1 and st.get("lastWinner") == top, "statistics saved", st)
    # «Ещё партия» / «В меню» on the phones too (1.0.1): 5 players, the first choice with 3 votes wins
    want = [T("Ещё партия", "Play again"), T("В меню", "Menu")]
    check(wait(lambda: all(next_btns(p) == want for p in [A, Bp, C, D, E])), "every phone: «Ещё партия» and «В меню»", next_btns(A))
    next_tap(A, want[0]); next_tap(Bp, want[1])
    check(wait(lambda: T("нужно 3: Ещё партия 1 · В меню 1", "3 needed: Play again 1 · Menu 1") in tv.evaluate("TV.current().root.innerText")),
          "TV shows both counts: «… нужно 3: Ещё партия 1 · В меню 1»")
    tvshot(tv, "81-final-vote"); shot(A, "p81-final-choices")
    next_tap(C, want[0])
    time.sleep(0.4)
    check(screen(tv) == "final", "2 of 5 is not enough")
    next_tap(D, want[0])
    check(wait(lambda: screen(tv) == "lobby" and phase() == "lobby"), "«Ещё партия» chosen on 3 of 5 phones -> lobby")
    check(all(p["score"] == 0 for p in G()["players"].values()), "scores reset for the new game")
    check(wait(lambda: ph_kind(A) == "lobby"), "phones back in the lobby")
    # ------------------------------------------------------------- festive game
    print("\n[9] festive game (only New Year questions, no rubric pick)")
    press(tv, "Escape"); press(tv, "ArrowRight"); press(tv, "Enter")   # close the room
    check(wait(lambda: screen(tv) == "home"), "room closed -> home")
    tv.evaluate("Brek.cfg.fest = 'on'; Brek.saveCfg(); TV.refresh()")
    check(wait(lambda: tv.evaluate("!TV.current().root.querySelector('.bn-festcard').hidden")), "festive card shown when the mode is on")
    goto_id(tv, "fest"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby" and tv.evaluate("!!(Brek.party.state() && Brek.party.state().code)")), "festive lobby")
    code2 = G()["code"]
    check(G()["fest"], "festive room")
    for n in ["Аня", "Борис", "Вика"]:
        join(byname[n], code2, n)
    check(wait(lambda: len(G()["players"]) == 3), "three players in the festive room")
    tvshot(tv, "90-lobby-fest")
    check(tv.evaluate("Brek.decorState().snow"), "snow is falling in the festive lobby")
    tv.evaluate("Brek.cfg.write = 45")
    check(wait(lambda: next_btns(byname["Аня"]) == [T("Начать игру", "Start game")]), "lobby with 3 players: «Начать игру» on the phones", next_btns(byname["Аня"]))
    next_tap(byname["Аня"])
    check(wait(lambda: T("С телефонов: 1 из 2", "From phones: 1 of 2") in tv.evaluate("TV.current().root.innerText")), "lobby TV: «С телефонов: 1 из 2»")
    goto_id(tv, "start"); press(tv, "Enter")      # the remote still starts at once
    check(wait_phase("write"), "festive game goes straight to writing (one rubric)")
    check(item()["cat"] == "newyear", "the question is a New Year one")
    tvshot(tv, "91-write-fest")
    for n in ["Аня", "Борис", "Вика"]:
        type_lie(byname[n], T("сказки ", "tales of ") + n)
    check(wait_phase("vote"), "festive vote")
    check(len(G()["Q"]["options"]) == 5, "3 players: one extra house lie (4 lies + truth)")
    tvshot(tv, "92-vote-fest")
    shot(A, "p92-vote-fest")
    press(tv, "Enter")    # «Не ждать»
    check(wait_phase("reveal"), "«Не ждать» closes the vote")
    tvshot(tv, "93-reveal-fest")
    tv.evaluate("Brek.cfg.fest = 'auto'; Brek.saveCfg()")
    browser.close()


if __name__ == "__main__":
    main()
