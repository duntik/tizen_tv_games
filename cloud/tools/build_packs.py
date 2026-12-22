#!/usr/bin/env python3
"""Build every content pack of the game family for the cloud hub (used by GitHub Actions).

    python3 cloud/tools/build_packs.py --out DIR [--previous DIR] [--force] [--only a,b] [--skip a,b]

* Finds every <game>/packs/*.py of the family (the same files the home hub loads from its
  packs/ folder) and builds each one with the hub's own machinery (party/server.py:
  PackContext, Fetcher, run_build), so a pack behaves exactly as on the home server:
  same ctx helpers, retries, politeness, validate(), MAX_PROBLEMS, size limit.
* Respects TTL_HOURS: a pack whose previous copy (--previous DIR, normally the last
  deployed set) is younger than its TTL is reused, not rebuilt — unless --force.
* A failed build never replaces a good copy: the previous one is kept and marked "stale".
* Writes DIR/<name>.json and DIR/index.json (the shape of the hub's GET /packs).
* Packs listed in cloud/packs.json "skip" are never built in the cloud (e.g. private data).
* Exit code is 0 even when some packs failed (the deploy goes on with what is good);
  failures are printed as GitHub ::warning:: lines. Exit 2 only for a usage error.

Secrets for packs come from the environment (e.g. TMDB_API_KEY for kadr_films).
"""
import argparse
import importlib.util
import json
import os
import shutil
import sys
import time
import traceback

sys.dont_write_bytecode = True       # do not leave __pycache__ in the game folders
HERE = os.path.dirname(os.path.abspath(__file__))
CLOUD = os.path.dirname(HERE)
FAMILY = os.path.dirname(CLOUD)


def load_hub():
    spec = importlib.util.spec_from_file_location("party_hub_server", os.path.join(FAMILY, "party", "server.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def gh(kind, msg):
    """A GitHub Actions annotation (plain text elsewhere)."""
    if os.environ.get("GITHUB_ACTIONS"):
        print("::%s::%s" % (kind, msg.replace("\n", " ")))
    else:
        print("%s: %s" % (kind.upper(), msg))


def discover(hub, root):
    """{name: (module, path)}; a game's pack wins over party/'s example of the same NAME."""
    found, errors = {}, []
    dirs = sorted(d for d in os.listdir(root)
                  if os.path.isdir(os.path.join(root, d, "packs")) and not d.startswith("."))
    # party/ last, so that a game's pack with the same NAME takes precedence over the example
    dirs.sort(key=lambda d: d == "party")
    for d in dirs:
        pdir = os.path.join(root, d, "packs")
        for fn in sorted(os.listdir(pdir)):
            if not fn.endswith(".py") or fn.startswith(("_", ".")):
                continue
            path = os.path.join(pdir, fn)
            module, err = hub.load_pack_file(path)
            if module is None:
                errors.append("%s/packs/%s: %s" % (d, fn, err))
                continue
            if module.NAME in found:
                print("  %s/packs/%s: NAME %r already provided by %s - skipped"
                      % (d, fn, module.NAME, os.path.relpath(found[module.NAME][1], root)))
                continue
            found[module.NAME] = (module, path)
    return found, errors


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True)
    ap.add_argument("--previous", help="folder with the previously deployed packs (<name>.json + index.json)")
    ap.add_argument("--force", action="store_true", help="rebuild even packs younger than their TTL")
    ap.add_argument("--only", default="", help="comma-separated pack names to (re)build; others are reused")
    ap.add_argument("--skip", default="", help="comma-separated pack names never to build")
    ap.add_argument("--user-agent", default=os.environ.get("PACKS_USER_AGENT") or
                    "tvgames-party-packs/1.0 (family TV party games; GitHub Actions pack builder)")
    ap.add_argument("--sparql-url", default=os.environ.get("PACKS_SPARQL_URL") or "https://query.wikidata.org/sparql")
    ap.add_argument("--wiki-api-url", default="https://{lang}.wikipedia.org/w/api.php")
    ap.add_argument("--commons-api-url", default="https://commons.wikimedia.org/w/api.php")
    ap.add_argument("--fetch-interval", type=float, default=1.0)
    ap.add_argument("--root", default=FAMILY, help="folder whose */packs/*.py are built (default: the game family)")
    ap.add_argument("--config", default=os.path.join(CLOUD, "packs.json"))
    args = ap.parse_args()

    config = read_json(args.config) or {}
    skip = set(config.get("skip") or []) | set(x for x in args.skip.split(",") if x)
    only = set(x for x in args.only.split(",") if x)

    hub = load_hub()
    fetcher = hub.Fetcher(args.user_agent, interval=args.fetch_interval, sparql_url=args.sparql_url,
                          wiki_api_url=args.wiki_api_url, commons_api_url=args.commons_api_url)
    os.makedirs(args.out, exist_ok=True)
    prev_index = {}
    if args.previous:
        idx = read_json(os.path.join(args.previous, "index.json")) or {}
        for p in idx.get("packs") or []:
            if isinstance(p, dict) and p.get("name"):
                prev_index[p["name"]] = p

    packs, load_errors = discover(hub, args.root)
    for e in load_errors:
        gh("warning", "pack file not loaded: " + e)
    now = time.time()
    entries = []
    for name in sorted(packs):
        module, path = packs[name]
        rel = os.path.relpath(path, args.root)
        ttl_h = float(getattr(module, "TTL_HOURS", 24))
        meta = dict(prev_index.get(name) or {})
        prev_path = os.path.join(args.previous, name + ".json") if args.previous else None
        previous_raw = None
        if prev_path and os.path.isfile(prev_path):
            with open(prev_path, "rb") as f:
                previous_raw = f.read()
        entry = {
            "name": name, "description": getattr(module, "DESCRIPTION", ""), "file": rel,
            "url": "/packs/%s.json" % name, "ttl_hours": ttl_h,
        }
        if name in skip:
            print("- %s: skipped (cloud/packs.json or --skip)" % name)
            continue
        built_at = meta.get("built_at")
        fresh = previous_raw is not None and built_at and now < built_at + ttl_h * 3600
        wanted = (name in only) if only else (args.force or not fresh)
        raw, problems, error = None, [], None
        if wanted:
            print("- %s: building (%s, TTL %s h) ..." % (name, rel, ttl_h), flush=True)
            previous = None
            if previous_raw is not None:
                try:
                    previous = json.loads(previous_raw.decode("utf-8"))
                except ValueError:
                    previous = None
            ctx = hub.PackContext(name, fetcher, previous, log=lambda line: print("    " + line, flush=True))
            started = time.time()
            try:
                raw, data, problems = hub.run_build(module, ctx)
                entry.update({"status": "ok", "built_at": int(time.time()), "count": hub.count_items(data),
                              "build_seconds": round(time.time() - started, 1), "requests": ctx.requests,
                              "last_error": None, "problems": problems[:50]})
                print("    OK: %s items, %d bytes, %.1f s" % (entry["count"], len(raw), entry["build_seconds"]))
            except Exception as e:      # PackError or a crash in build(): keep the good copy
                error = str(e) if isinstance(e, hub.PackError) else "%s: %s" % (type(e).__name__, e)
                problems = getattr(e, "problems", [])
                if not isinstance(e, hub.PackError):
                    traceback.print_exc()
                print("    FAILED: %s" % error)
                for p in problems[:10]:
                    print("      problem: %s" % p)
        elif previous_raw is not None:
            print("- %s: previous copy reused (%s)" % (name, "not selected" if only else "younger than its TTL"))
        else:
            print("- %s: not selected and no previous copy" % name)
        if raw is None and previous_raw is not None:
            raw = previous_raw
            keep = {k: meta.get(k) for k in ("built_at", "count", "build_seconds", "problems") if k in meta}
            entry.update(keep)
            entry["status"] = "stale" if error else "ok"
            entry["last_error"] = error
            if error:
                gh("warning", "pack %s failed (%s); the previous copy is kept" % (name, error))
        elif raw is None:
            entry.update({"status": "error", "last_error": error or "never built"})
            gh("warning", "pack %s is not available: %s" % (name, error or "never built"))
        entry["available"] = raw is not None
        if raw is not None:
            entry["bytes"] = len(raw)
            if entry.get("built_at"):
                entry["age_hours"] = round((now - entry["built_at"]) / 3600.0, 2)
                entry["next_build_at"] = int(entry["built_at"] + ttl_h * 3600)
            with open(os.path.join(args.out, name + ".json"), "wb") as f:
                f.write(raw)
        entries.append(entry)

    index = {"generated_at": int(now), "packs": entries,
             "load_errors": {e.split(":")[0]: e.split(":", 1)[1].strip() for e in load_errors}}
    with open(os.path.join(args.out, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, indent=1)
    ok = [e["name"] for e in entries if e.get("available")]
    bad = [e["name"] for e in entries if not e.get("available")]
    print("\npacks available: %d (%s)" % (len(ok), ", ".join(ok) or "none"))
    if bad:
        print("packs NOT available: %s" % ", ".join(bad))
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write("### Content packs\n\n| pack | status | items | bytes | error |\n|---|---|---|---|---|\n")
            for e in entries:
                f.write("| %s | %s | %s | %s | %s |\n" % (e["name"], e.get("status"), e.get("count", ""),
                                                      e.get("bytes", ""), (e.get("last_error") or "")[:120]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
