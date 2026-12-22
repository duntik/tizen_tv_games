#!/usr/bin/env python3
"""Rebuild every game of the family.

    python3 tools/build_all.py                          # Samsung .wgt for all games
    python3 tools/build_all.py --target webos           # LG .ipk for all games
    python3 tools/build_all.py --target all --hub https://party-hub.NAME.workers.dev
    python3 tools/build_all.py --games quiz,spy --target webos

For each game (a folder with game.json and src/):
  1. copies the current party/party.js into src/ (only games that already use the hub,
     i.e. have src/party.js) — party.js stays backward compatible;
  2. copies the current kit (tvkit.css/js) into src/ (= kit/build.py --dev), so the game's
     own tests run against the same kit that is packed;
  3. builds with kit/build.py for the target (and the hub, if given).
Collects every package into dist/<target>/ at the top of the family (handy for webOS Dev
Manager / Tizen installers: one folder to pick files from) and prints a table.
Exit code 1 if any game failed.
"""
import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "kit" / "build.py"
PARTY = ROOT / "party" / "party.js"
SKIP = {"kit", "party", "cloud", "tools", "dist"}


def games():
    out = []
    for d in sorted(ROOT.iterdir()):
        if d.is_dir() and d.name not in SKIP and (d / "game.json").is_file() and (d / "src").is_dir():
            out.append(d)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--target", default="tizen", choices=["tizen", "webos", "all"])
    ap.add_argument("--hub", default=None, help="default hub baked into the builds (e.g. the cloud hub)")
    ap.add_argument("--games", default=None, help="comma-separated folder names (default: all)")
    ap.add_argument("--no-copy", action="store_true", help="do not refresh src/party.js and the kit copies")
    args = ap.parse_args()

    todo = games()
    if args.games:
        want = set(g.strip() for g in args.games.split(",") if g.strip())
        unknown = want - set(d.name for d in todo)
        if unknown:
            sys.exit("build_all: нет таких игр: %s" % ", ".join(sorted(unknown)))
        todo = [d for d in todo if d.name in want]

    collect = ROOT / "dist"
    rows, failed = [], 0
    for d in todo:
        note = []
        if not args.no_copy:
            if (d / "src" / "party.js").is_file():
                shutil.copyfile(str(PARTY), str(d / "src" / "party.js"))
                note.append("party.js")
            r = subprocess.run([sys.executable, str(BUILD), "--dev", str(d)], capture_output=True, text=True)
            if r.returncode == 0:
                note.append("kit")
        cmd = [sys.executable, str(BUILD), "--target", args.target, str(d)]
        if args.hub:
            cmd[2:2] = ["--hub", args.hub]
        r = subprocess.run(cmd, capture_output=True, text=True)
        pkgs = []
        for line in r.stdout.splitlines():
            if line.startswith("OK  "):
                path = Path(line[4:].split("  ")[0])
                pkgs.append(path)
                sub = collect / ("webos" if path.suffix == ".ipk" else "tizen")
                sub.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(str(path), str(sub / path.name))
        ok = r.returncode == 0 and pkgs
        if not ok:
            failed += 1
        hub_note = " hub" if "хаб по умолчанию" in r.stdout else ""
        rows.append((d.name, "OK" if ok else "FAIL", ", ".join(p.name for p in pkgs) or "-",
                     "+".join(note) + hub_note, (r.stderr or "").strip().splitlines()[-1:] if not ok else []))

    w = max(len(r[0]) for r in rows) if rows else 10
    print("%-*s  %-4s  %-48s  %s" % (w, "game", "", "packages", "refreshed"))
    for name, st, pk, note, err in rows:
        print("%-*s  %-4s  %-48s  %s" % (w, name, st, pk, note))
        for e in err:
            print("%-*s        %s" % (w, "", e))
    print("\n%d games, %d failed. Packages also copied to %s/" % (len(rows), failed, collect))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
