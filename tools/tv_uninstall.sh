#!/bin/sh
# Remove apps from the TV by app id. Usage (inside the a2s container):
#   sh /a2s/tvg/tools/tv_uninstall.sh <tv-ip> <log> <appId>...
TV="$1"; LOG="$2"; shift 2
cd /a2s/cli || exit 1
: > "$LOG"
for a in "$@"; do
  echo "=== $a" >> "$LOG"
  ./apps2samsung-cli uninstall "$a" --tv "$TV" --yes --plain 2>&1 | tail -3 >> "$LOG"
done
echo "ALLDONE" >> "$LOG"
