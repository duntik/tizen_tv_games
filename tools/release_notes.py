#!/usr/bin/env python3
"""Release notes of one version, taken from the game's CHANGELOG.md (the whole section: English, then the
«По-русски» part when the section has one).

    python3 tools/release_notes.py quiz 1.1.0          # or v1.1.0; prints Markdown
    python3 tools/release_notes.py quiz v1.1.0 > notes.md && gh release create v1.1.0 --notes-file notes.md

Works in this monorepo and in an exported game repo (both keep the game in <slug>/CHANGELOG.md). The game
repos' build workflow (tools/export_game.py) runs it when a release is published and fills an empty
release description with it. Exit code 1 if the CHANGELOG has no section for that version.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def notes(changelog_text, version):
    version = version.strip().lstrip("vV")
    head = re.compile(r"^## \[?%s\]?(\s|$).*$" % re.escape(version), re.M)
    m = head.search(changelog_text)
    if not m:
        return None
    rest = changelog_text[m.end():]
    end = re.search(r"^## |^\[[^\]]+\]:\s", rest, re.M)   # the next version or the link references
    body = (rest[:end.start()] if end else rest).strip("\n")
    return body.rstrip() + "\n"


def main(argv):
    if len(argv) != 2:
        sys.stderr.write(__doc__)
        return 2
    slug, version = argv
    path = ROOT / slug / "CHANGELOG.md"
    if not path.is_file():
        sys.stderr.write("no %s\n" % path)
        return 1
    text = notes(path.read_text(encoding="utf-8"), version)
    if text is None:
        sys.stderr.write("%s: no section for %s\n" % (path, version))
        return 1
    sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
