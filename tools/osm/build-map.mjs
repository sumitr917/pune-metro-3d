// Converts cached OpenStreetMap extracts (tools/osm/cache/*.json, fetched by fetch.sh) into the compact
// map module the game ships with: src/core/mapdata.js (track alignments, rivers, roads, buildings, land use, landmarks).
// Map data © OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright
// Usage: node tools/osm/build-map.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const C = (f) => JSON.parse(fs.readFileSync(path.join(DIR, 'cache', f), 'utf8')).elements;
const OUT = path.join(DIR, '..', '..', 'src', 'core', 'mapdata.js');

// same projection as src/core/util.js geo()
const LAT0 = 18.525, LON0 = 73.855;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180), KZ = 110540;
const xy = (p) => [(p.lon - LON0) * KX, -(p.lat - LAT0) * KZ];
const hyp = Math.hypot;

// ---------------------------------------------------------------- helpers
function dp(pts, tol) { // Douglas-Peucker
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    const [ax, az] = pts[a], [bx, bz] = pts[b];
    const dx = bx - ax, dz = bz - az, l = hyp(dx, dz) || 1;
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dz - (pts[i][1] - az) * dx) / l; if (d > md) { md = d; mi = i; } }
    if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function dpRing(r, tol) { // DP for a closed ring (first == last): split at the farthest vertex
  if (r.length < 5) return r.slice(0, -1);
  let far = 1, fd = 0;
  for (let i = 1; i < r.length - 1; i++) { const d = hyp(r[i][0] - r[0][0], r[i][1] - r[0][1]); if (d > fd) { fd = d; far = i; } }
  return dp(r.slice(0, far + 1), tol).concat(dp(r.slice(far), tol).slice(1, -1));
}
const area = (P) => { let A = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; A += p[0] * q[1] - q[0] * p[1]; } return A / 2; };
function hull(P) {
  const p = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function minRect(P) { // minimum-area oriented rectangle of a polygon
  const H = hull(P);
  let best = null;
  for (let i = 0; i < H.length; i++) {
    const a = H[i], b = H[(i + 1) % H.length];
    const l = hyp(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) continue;
    const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const p of H) { const u = p[0] * ux + p[1] * uz, v = -p[0] * uz + p[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0);
    if (!best || A < best.A) {
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      best = { A, x: cu * ux - cv * uz, z: cu * uz + cv * ux, w: u1 - u0, d: v1 - v0, ang: Math.atan2(uz, ux) };
    }
  }
  return best;
}
const ringOf = (e) => (e.geometry || []).map(xy);
function outerRings(e) { // way -> [ring]; multipolygon relation -> joined outer rings
  if (e.type === 'way') return [ringOf(e)];
  const segs = (e.members || []).filter((m) => m.role !== 'inner' && m.geometry).map((m) => m.geometry.map(xy));
  const rings = [];
  while (segs.length) {
    let r = segs.shift();
    let grown = true;
    while (grown && hyp(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) > 0.5) {
      grown = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i], e0 = r[r.length - 1];
        if (hyp(s[0][0] - e0[0], s[0][1] - e0[1]) < 0.5) { r = r.concat(s.slice(1)); }
        else if (hyp(s[s.length - 1][0] - e0[0], s[s.length - 1][1] - e0[1]) < 0.5) { r = r.concat(s.slice().reverse().slice(1)); }
        else continue;
        segs.splice(i, 1); grown = true; break;
      }
    }
    rings.push(r);
  }
  return rings;
}
const b64 = (ta) => Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength).toString('base64');
const q = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));

// ---------------------------------------------------------------- metro alignments (one direction of each line's route relation)
const rel = C('rel.json');
const REL = { purple: 13917123, aqua: 13916710, pink: 21872220 };
const TRACK = {};
for (const [id, rid] of Object.entries(REL)) {
  const r = rel.find((x) => x.id === rid);
  const ways = r.members.filter((m) => m.type === 'way' && m.geometry && !/platform/.test(m.role)).map((m) => m.geometry.map(xy));
  let line = ways[0];
  if (ways.length > 1) { // orient the first way towards the second
    const w1 = ways[1], e = line[line.length - 1], s = line[0];
    const d = (p) => Math.min(hyp(p[0] - w1[0][0], p[1] - w1[0][1]), hyp(p[0] - w1[w1.length - 1][0], p[1] - w1[w1.length - 1][1]));
    if (d(s) < d(e)) line = line.slice().reverse();
  }
  for (const w of ways.slice(1)) {
    const e = line[line.length - 1];
    const g = hyp(e[0] - w[0][0], e[1] - w[0][1]) <= hyp(e[0] - w[w.length - 1][0], e[1] - w[w.length - 1][1]) ? w : w.slice().reverse();
    line = line.concat(g.slice(hyp(e[0] - g[0][0], e[1] - g[0][1]) < 1 ? 1 : 0));
  }
  TRACK[id] = dp(line, 0.4).map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]);
}
// distance from any line (for corridor filtering)
const SEGS = [];
for (const L of Object.values(TRACK)) for (let i = 0; i < L.length - 1; i++) SEGS.push([L[i], L[i + 1]]);
const CELL = 250, grid = new Map();
for (const s of SEGS) {
  const x0 = Math.floor(Math.min(s[0][0], s[1][0]) / CELL) - 1, x1 = Math.floor(Math.max(s[0][0], s[1][0]) / CELL) + 1;
  const z0 = Math.floor(Math.min(s[0][1], s[1][1]) / CELL) - 1, z1 = Math.floor(Math.max(s[0][1], s[1][1]) / CELL) + 1;
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i + ',' + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); }
}
function lineDist(x, z) {
  const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  let b = 1e9;
  for (const [a, c] of grid.get(k) || []) {
    const dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
    b = Math.min(b, hyp(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return b; // 1e9 when farther than ~250 m
}

function lineDist5(x, z) { let b = 1e9; for (const [a, c] of SEGS) { const dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)); b = Math.min(b, hyp(x - a[0] - dx * t, z - a[1] - dz * t)); } return b; }

// ---------------------------------------------------------------- landmarks (modelled specially; their OSM footprint gives size and orientation)
const LMK = [
  { id: 'w1145089204', src: 'land', kind: 'fort', name: 'Shaniwar Wada' },
  { id: 'w215998839', src: 'land', kind: 'palace', name: 'Aga Khan Palace' },
  { id: 'w615974518', src: 'land', kind: 'stadium', name: 'Shree Shiv Chhatrapati Sports Complex Stadium' },
  { id: 'w106617531', src: 'land', kind: 'heritage', name: 'SPPU Main Building', h: 30, tower: 1 },
  { id: 'w215535660', src: 'land', kind: 'temple', name: 'Omkareshwar Mandir' },
  { id: 'w69684427', src: 'bld', kind: 'heritage', name: 'COEP Main Building', h: 16, tower: 1 },
  { id: 'w170934917', src: 'bld', kind: 'heritage', name: 'District Sessions Court', h: 14 },
  { id: 'w108033110', src: 'bld', kind: 'railway', name: 'Pune Junction', h: 11, tower: 1 },
  { id: 'w240596976', src: 'bld', kind: 'civic', name: 'PCMC Bhavan', h: 26 },
  { id: 'w65486228', src: 'bld', kind: 'mandai', name: 'Mahatma Phule Mandai', h: 12, tower: 1 },
  { id: 'w264276391', src: 'bld', kind: 'temple', name: 'Dagdusheth Halwai Ganpati Mandir' },
  { id: 'w121898482', src: 'bld', kind: 'civic', name: 'Balgandharva Rangmandir', h: 12 },
];
const land = C('land.json'), bldAll = C('bld.json');
const byId = (arr, id) => arr.find((e) => e.type[0] + e.id === id);
const LANDMARKS = [], lmkIds = new Set();
for (const L of LMK) {
  const e = byId(L.src === 'land' ? land : bldAll, L.id);
  if (!e) { console.warn('landmark missing', L.name); continue; }
  lmkIds.add(L.id);
  const ring = outerRings(e)[0];
  const r = minRect(ring);
  LANDMARKS.push({ kind: L.kind, name: L.name, x: Math.round(r.x), z: Math.round(r.z), w: +r.w.toFixed(1), d: +r.d.toFixed(1), a: +r.ang.toFixed(3), h: L.h || 0, tower: L.tower || 0 });
}

// ---------------------------------------------------------------- buildings near the lines
const TYPE = (t) => {
  const b = t.building;
  if (/apartments|residential|dormitory/.test(b)) return 1;
  if (/commercial|office|retail|hotel|supermarket/.test(b)) return 2;
  if (/house|detached|bungalow|semidetached_house|terrace|hut/.test(b)) return 3;
  if (/industrial|shed|warehouse|garage|garages|service|roof|carport|kiosk/.test(b)) return 4;
  if (/temple|church|mosque|religious|chapel|shrine/.test(b) || t.amenity === 'place_of_worship') return 5;
  if (/school|college|university|hospital|public|government|civic/.test(b)) return 6;
  if (/construction/.test(b)) return 7;
  return 0;
};
const bl = [];
let skipped = 0;
for (const e of bldAll) {
  const t = e.tags || {};
  if (t.building === 'train_station' || lmkIds.has(e.type[0] + e.id) || t.building === 'roof' || t.location === 'underground') { skipped++; continue; }
  for (const ring of outerRings(e)) {
    if (ring.length < 4) continue;
    const A = Math.abs(area(ring));
    if (A < 18) continue;
    const r = minRect(ring);
    if (lineDist(r.x, r.z) > 330) continue;
    let { w, d } = r;
    const fill = A / (w * d);
    if (fill < 0.62) { const k = Math.sqrt(Math.max(0.35, fill / 0.85)); w *= k; d *= k; }
    let lv = parseFloat(t['building:levels']) || 0;
    if (!lv && t.height) lv = Math.round(parseFloat(t.height) / 3.1);
    lv = Math.max(0, Math.min(60, lv | 0));
    const ang = ((r.ang % Math.PI) + Math.PI) % Math.PI;
    bl.push([q(r.x), q(r.z), q(w * 4), q(d * 4), q((ang / Math.PI) * 32000), lv * 16 + TYPE(t)]);
  }
}
const BLD = new Int16Array(bl.flat());

// ---------------------------------------------------------------- roads
const CLS = { trunk: 1, primary: 1, secondary: 2, tertiary: 3, unclassified: 4, residential: 4, trunk_link: 5, primary_link: 5, secondary_link: 5, tertiary_link: 5 };
const WID = { 1: 13, 2: 10, 3: 8, 4: 6, 5: 6.5 };
const rd = [];
let nRoads = 0;
for (const e of C('roads.json')) {
  const t = e.tags || {};
  const cls = CLS[t.highway];
  if (!cls || t.tunnel === 'yes' || t.area === 'yes' || /service|track|path/.test(t.highway)) continue;
  let w = WID[cls];
  const lanes = parseInt(t.lanes);
  if (lanes) w = Math.max(5, Math.min(24, lanes * 3.3 + 1));
  else if (t.oneway === 'yes' && cls <= 2) w *= 0.62;
  const pts = dp(e.geometry.map(xy), 1.2);
  if (pts.length < 2) continue;
  const bridge = t.bridge && t.bridge !== 'no' ? 1 : 0;
  const layer = Math.max(0, Math.min(3, parseInt(t.layer) || bridge));
  // keep only what is within ~420 m of a line
  if (!pts.some(([x, z]) => lineDist(x, z) < 420)) continue;
  rd.push(pts.length, cls | (bridge << 4) | (layer << 5), q(w * 4));
  for (const [x, z] of pts) rd.push(q(x), q(z));
  nRoads++;
}
const ROADS = new Int16Array(rd);

// ---------------------------------------------------------------- land use (open ground the city generator must keep clear, drawn as lawn/field/dirt)
const LU = (t) => {
  if (/^(park|garden|recreation_ground|golf_course|playground|village_green)$/.test(t.leisure) || /^(grass|recreation_ground|village_green|meadow|flowerbed|greenfield)$/.test(t.landuse) || t.natural === 'grassland') return 1; // lawn
  if (t.natural === 'wood' || t.landuse === 'forest' || t.natural === 'scrub' || t.landuse === 'cemetery') return 2; // trees
  if (t.landuse === 'farmland' || t.landuse === 'orchard') return 3; // fields
  if (/^(pitch|stadium|sports_centre)$/.test(t.leisure)) return 4; // sports ground
  if (t.landuse === 'railway') return 5; // railway yard
  if (t.landuse === 'construction' || t.landuse === 'brownfield') return 6; // bare earth
  if (t.landuse === 'military') return 7; // cantonment land: low density, many trees
  if (/^(university|college|school|hospital)$/.test(t.amenity) || t.landuse === 'education' || t.landuse === 'religious') return 8; // campus: some lawn
  return 0;
};
const lu = [];
let nLU = 0;
for (const e of C('landuse.json')) {
  const k = LU(e.tags || {});
  if (!k) continue;
  for (const ring of outerRings(e)) {
    const pts = dpRing(ring, 2);
    if (pts.length < 3 || Math.abs(area(pts)) < 150) continue;
    lu.push(pts.length, k);
    for (const [x, z] of pts) lu.push(q(x), q(z));
    nLU++;
  }
}
const LANDUSE = new Int16Array(lu);

// ---------------------------------------------------------------- water: river centre lines with widths measured on the OSM river area polygons; lakes as polygons
const water = C('water.json');
const riverAreas = [];
for (const e of water) { const t = e.tags || {}; if (t.water === 'river' || t.waterway === 'riverbank') for (const r of outerRings(e)) riverAreas.push(r); }
const areaSegs = [];
for (const r of riverAreas) for (let i = 0; i < r.length - 1; i++) areaSegs.push([r[i], r[i + 1]]);
function rayHit(px, pz, dx, dz, max) { // nearest crossing of a river-area edge along a ray
  let best = max;
  for (const [a, b] of areaSegs) {
    if (Math.min(a[0], b[0]) > px + max || Math.max(a[0], b[0]) < px - max || Math.min(a[1], b[1]) > pz + max || Math.max(a[1], b[1]) < pz - max) continue;
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
    const t = ((a[0] - px) * ez - (a[1] - pz) * ex) / den, u = ((a[0] - px) * dz - (a[1] - pz) * dx) / den;
    if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
  }
  return best;
}
const RIVER_NAMES = { Mula: 70, Mutha: 70, 'Mula-Mutha': 110, Pavana: 50, 'Pavana River': 50, Ramnadi: 14, Indrayani: 60 };
const parts = {};
for (const e of water) {
  const t = e.tags || {};
  if (t.waterway !== 'river' && t.waterway !== 'canal') continue;
  const name = t.name || (t.waterway === 'canal' ? 'canal' : 'river');
  const def = RIVER_NAMES[name] || (t.waterway === 'canal' ? 10 : 22);
  const pts = e.geometry.map(xy);
  (parts[name] = parts[name] || []).push({ pts, def, canal: t.waterway === 'canal' });
}
const RIVERS = [];
for (const [name, list] of Object.entries(parts)) {
  for (const { pts, def, canal } of list) {
    let a0 = pts.findIndex(([x, z]) => lineDist5(x, z) < 5000), a1 = pts.length - 1 - pts.slice().reverse().findIndex(([x, z]) => lineDist5(x, z) < 5000);
    if (a0 < 0) continue;
    const P = dp(pts.slice(Math.max(0, a0 - 1), a1 + 2), 4);
    // resample ~40 m and measure width across
    const out = [];
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], l = hyp(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 40));
      for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    out.push(P[P.length - 1]);
    const W = out.map((p, i) => {
      const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = hyp(tx, tz) || 1; tx /= l; tz /= l;
      if (canal) return def;
      const m = def * 2.5;
      const L = rayHit(p[0], p[1], -tz, tx, m), R = rayHit(p[0], p[1], tz, -tx, m);
      const w = L < m && R < m ? L + R : def;
      return Math.max(def * 0.45, Math.min(def * 2.2, w));
    });
    // smooth widths
    const Ws = W.map((_, i) => { let s = 0, n = 0; for (let k = -2; k <= 2; k++) { const v = W[i + k]; if (v !== undefined) { s += v; n++; } } return s / n; });
    RIVERS.push({ name, canal: canal ? 1 : 0, pts: out.map((p, i) => [Math.round(p[0]), Math.round(p[1]), Math.round(Ws[i])]) });
  }
}
const lakes = [];
for (const e of water) {
  const t = e.tags || {};
  if (t.natural !== 'water' || t.water === 'river' || t.water === 'wastewater') continue;
  for (const r of outerRings(e)) {
    const pts = dpRing(r, 2);
    if (pts.length < 3 || Math.abs(area(pts)) < 400) continue;
    if (!pts.some(([x, z]) => lineDist5(x, z) < 1500)) continue;
    lakes.push(pts.length); for (const [x, z] of pts) lakes.push(q(x), q(z));
  }
}
const LAKES = new Int16Array(lakes);

// ---------------------------------------------------------------- write module
const js = `// GENERATED by tools/osm/build-map.mjs from OpenStreetMap data — do not edit by hand.
// Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL 1.0): https://www.openstreetmap.org/copyright
// Coordinates are local metres (x east, z south) around ${LAT0}N ${LON0}E, the projection of util.js geo().
export const OSM_DATE = ${JSON.stringify(rel[0] ? '2026-12-08' : '')};
// metro alignments (centre line, one direction of each line's OSM route relation), [x, z]
export const TRACK = ${JSON.stringify(TRACK)};
// rivers & canals: [x, z, width]
export const RIVERS = ${JSON.stringify(RIVERS)};
// landmarks: kind, footprint centre/size/angle (a = angle of the w side from +x towards +z)
export const LANDMARKS = ${JSON.stringify(LANDMARKS)};
const dec = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Int16Array(u.buffer); };
// buildings, 6 x int16 each: x, z, w*4, d*4, angle (0..32000 = 0..pi), levels*16 + type
export const BUILDINGS = dec('${b64(BLD)}');
// roads: [n, class | bridge<<4 | layer<<5, width*4, x0, z0, ...]
export const ROADS = dec('${b64(ROADS)}');
// land use polygons: [n, kind, x0, z0, ...]  kinds 1 lawn 2 trees 3 fields 4 sports 5 railway 6 bare 7 military 8 campus
export const LANDUSE = dec('${b64(LANDUSE)}');
// lakes and ponds: [n, x0, z0, ...]
export const LAKES = dec('${b64(LAKES)}');
`;
fs.writeFileSync(OUT, js);
console.log(`tracks ${Object.entries(TRACK).map(([k, v]) => k + ':' + v.length).join(' ')} | buildings ${bl.length} (skipped ${skipped}) | roads ${nRoads} | landuse ${nLU} | rivers ${RIVERS.length} | lakes ${LAKES.length} | landmarks ${LANDMARKS.length}`);
console.log(`wrote ${OUT} ${(js.length / 1024).toFixed(0)} KB`);
