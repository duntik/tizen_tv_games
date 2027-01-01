#!/bin/sh
# A private LG package of «Кадр» / Frame with your own TMDB key, so the TV builds the films and frames by itself
# (no home server). The key goes into this one package only: it is built in a temporary folder (removed afterwards)
# and written OUTSIDE the repository; lg/dist and git never get it.
#
#   lg/tools/build_kadr_private.sh path/to/kadr_config.json      ({"api_key": "..."}, see kadr/packs/README.md)
#   -> ../lg-private/com.duntik.lg.kadr.ipk  (next to the repository; LG_PRIVATE_OUT=DIR to change)
#   then: ares-install -d tv ../lg-private/com.duntik.lg.kadr.ipk
#
# Needs python3 + Pillow and ares-package (npm install -g @webos-tools/cli; ARES=DIR_OR_BIN to point at it).
set -eu
if [ $# -lt 1 ] || [ ! -f "$1" ]; then
  echo "usage: $0 path/to/kadr_config.json   (a file with {\"api_key\": \"your TMDB key\"})" >&2
  exit 2
fi
CFG=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=${LG_PRIVATE_OUT:-$(dirname "$ROOT")/lg-private}
case "$(cd "$(dirname "$OUT")" 2>/dev/null && pwd)/$(basename "$OUT")/" in
  "$ROOT"/*) echo "LG_PRIVATE_OUT must be outside the repository ($ROOT)" >&2; exit 2 ;;
esac
ARES=${ARES:-}
if [ -z "$ARES" ] && ! command -v ares-package >/dev/null 2>&1; then
  for c in "$HOME/.npm-global/bin/ares-package" /tmp/ares/node_modules/.bin/ares-package; do
    if [ -x "$c" ]; then ARES=$c; break; fi
  done
fi
mkdir -p "$OUT"
chmod 700 "$OUT" 2>/dev/null || true
PYTHONDONTWRITEBYTECODE=1 python3 "$ROOT/lg/build.py" kadr --kadr-config "$CFG" --out "$OUT" ${ARES:+--ares "$ARES"}
chmod 600 "$OUT/com.duntik.lg.kadr.ipk" 2>/dev/null || true
echo
echo "Private package (it holds your TMDB key, do not share or commit it):"
echo "  $OUT/com.duntik.lg.kadr.ipk"
echo "Install: ares-install -d tv \"$OUT/com.duntik.lg.kadr.ipk\""
