#!/usr/bin/env python3
"""Render a 512x512 PNG app icon from an SVG file with the preinstalled Playwright Chromium.

    python3 icon.py in.svg out.png [size]

The SVG is stretched to the full square (give it viewBox="0 0 512 512"). Use only system
fonts inside the SVG (font-family="Arial, sans-serif"), or convert text to paths.
"""
import sys
from pathlib import Path


def main(argv):
    if len(argv) not in (2, 3):
        sys.stderr.write(__doc__)
        sys.exit(2)
    src, out = Path(argv[0]), Path(argv[1])
    size = int(argv[2]) if len(argv) == 3 else 512
    if not src.is_file():
        sys.stderr.write("icon.py: нет файла %s\n" % src)
        sys.exit(1)
    svg = src.read_text(encoding="utf-8")
    start = svg.find("<svg")
    if start < 0:
        sys.stderr.write("icon.py: %s — не SVG\n" % src)
        sys.exit(1)
    html = ("<!doctype html><html><head><meta charset='utf-8'><style>"
            "html,body{margin:0;padding:0;background:transparent;overflow:hidden}"
            "svg{display:block;width:%dpx;height:%dpx}"
            "</style></head><body>%s</body></html>") % (size, size, svg[start:])

    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": size, "height": size}, device_scale_factor=1)
        page.set_content(html)
        out.parent.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(out), omit_background=True,
                        clip={"x": 0, "y": 0, "width": size, "height": size})
        browser.close()
    print("OK  %s  (%dx%d)" % (out, size, size))


if __name__ == "__main__":
    main(sys.argv[1:])
