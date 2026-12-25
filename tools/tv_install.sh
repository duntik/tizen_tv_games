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
  # TVI_REPLACE=1: an app with the same package id is already there (updating a .tpk)
  if [ -n "$TVI_REPLACE" ]; then R="--replace"; else R=""; fi
  ./apps2samsung-cli install "$f" --tv "$TV" --no-browser --yes --plain $R 2>&1 | tail -3 >> "$LOG"
done
echo "ALLDONE" >> "$LOG"
