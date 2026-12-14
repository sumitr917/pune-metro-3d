#!/bin/sh
# Re-fetches the OpenStreetMap extracts used by build-map.mjs from the public Overpass API into tools/osm/cache/.
# Map data © OpenStreetMap contributors, ODbL 1.0. Please be gentle with the public server (it may answer 429/504 - retry later).
set -e
cd "$(dirname "$0")/cache"
API=https://overpass-api.de/api/interpreter
LINES='relation(id:13917123,13916710,21872220)->.r;way(r.r)->.w;'   # Purple, Aqua, Pink route relations
q() { curl -s -m 300 -A "pune-metro-3d-map/1.0" "$API" --data-urlencode "data=[out:json][timeout:240];$1" -o "$2"; head -c 1 "$2" | grep -q '{' || { echo "failed: $2"; exit 1; }; echo "ok $2"; }
q 'relation(id:13917123,13916710,21872220);out geom;' rel.json
q "${LINES}(way[\"building\"](around.w:320);relation[\"building\"](around.w:320););out geom tags;" bld.json
q "${LINES}(way[\"highway\"~\"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential)(_link)?\$\"](around.w:400););out geom tags;" roads.json
q '(way["waterway"~"river|canal|stream"](18.45,73.66,18.66,73.95);way["natural"="water"](18.45,73.66,18.66,73.95);relation["natural"="water"](18.45,73.66,18.66,73.95);way["water"="river"](18.45,73.66,18.66,73.95);relation["water"="river"](18.45,73.66,18.66,73.95););out geom tags;' water.json
q "${LINES}(way[\"landuse\"](around.w:400);relation[\"landuse\"](around.w:400);way[\"leisure\"~\"park|garden|stadium|pitch|sports_centre|golf_course|playground\"](around.w:400);way[\"amenity\"~\"university|college|school|hospital\"](around.w:400);way[\"natural\"~\"wood|scrub|grassland|bare_rock\"](around.w:400);relation[\"leisure\"~\"park|stadium\"](around.w:400);relation[\"amenity\"~\"university|college\"](around.w:400););out geom tags;" landuse.json
q 'nwr["name"~"Shaniwar|Aga Khan|Shiv Chhatrapati|Omkareshwar|Main Building"](18.45,73.66,18.66,73.95);out geom tags;' land.json
