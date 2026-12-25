#!/bin/sh
# Install every listed .wgt on the TV, one by one. Usage (inside the a2s container):
#   sh /a2s/tvg/tools/tv_install.sh <tv-ip> <log> <file.wgt>...
TV="$1"; LOG="$2"; shift 2
HERE="$(pwd)"
cd /a2s/cli || exit 1
: > "$LOG"
for f in "$@"; do
  case "$f" in /*) ;; *) f="$HERE/$f" ;; esac
  echo "=== $f" >> "$LOG"
  ./apps2samsung-cli install "$f" --tv "$TV" --no-browser --yes --plain 2>&1 | tail -3 >> "$LOG"
done
echo "ALLDONE" >> "$LOG"
