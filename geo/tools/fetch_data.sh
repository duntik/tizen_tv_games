#!/bin/sh
# Downloads the Natural Earth layers used by build_places.js into tools/cache/ (build time only, not committed).
# Natural Earth is in the public domain: https://www.naturalearthdata.com/about/terms-of-use/
# Source: the official Natural Earth vector repository on GitHub (GeoJSON exports of version 5.1.x).
set -e
cd "$(dirname "$0")"
mkdir -p cache
BASE=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson
for f in ne_10m_populated_places ne_10m_admin_1_states_provinces ne_50m_admin_0_countries; do
  if [ ! -s cache/$f.geojson ]; then echo "fetching $f"; curl -sfL -o cache/$f.geojson "$BASE/$f.geojson"; fi
done
ls -l cache
