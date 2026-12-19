#!/usr/bin/env python3
"""Quick manual screenshot helper: python3 tests/shot.py name key key ...  (keys: Up Down Left Right Enter Escape, wN = wait N ms)"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent
MAP = {"Up": "ArrowUp", "Down": "ArrowDown", "Left": "ArrowLeft", "Right": "ArrowRight"}
with sync_playwright() as pw:
    b = pw.chromium.launch()
    pg = b.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    pg.add_init_script("try{localStorage.setItem('PARTY_URL','http://127.0.0.1:8809')}catch(e){}")
    pg.on("console", lambda m: print("console:", m.type, m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: print("pageerror:", e))
    pg.goto((ROOT / "src" / "index.html").as_uri())
    pg.wait_for_timeout(500)
    n = 0
    for k in sys.argv[2:]:
        if k.startswith("w"):
            pg.wait_for_timeout(int(k[1:]))
        elif k == "S":
            n += 1
            pg.screenshot(path=str(ROOT / "shots" / ("tmp-%s-%d.png" % (sys.argv[1], n))))
        else:
            pg.keyboard.press(MAP.get(k, k)); pg.wait_for_timeout(120)
    pg.screenshot(path=str(ROOT / "shots" / ("tmp-%s.png" % sys.argv[1])))
    b.close()
