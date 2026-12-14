// The street corridor under and around the metro: road, median, footpaths, junctions, buildings, trees, street furniture.
import * as THREE from 'three';
import { sweep, ribbon } from './sweep.js';
import { mat, color, hsl, between } from '../core/geom.js';
import { NEAR_LAT, osmLook } from './osmcity.js';
import { rng, clamp } from '../core/util.js';
import { tree, pickTree } from './trees.js';
import { cyl, taperBox, atlasPlane, column } from './shapes.js';

export const MED = 1.6, CW = 10.5, CURB = MED + CW, FP = CURB + 3.6; // lateral layout (m)
const _f = {};
const _m = new THREE.Matrix4(), _v = new THREE.Vector3();

const PAINTS = [0xf2ead8, 0xf5e6c4, 0xf0d9c8, 0xdfe7ea, 0xe4ead8, 0xf7f3ea, 0xe9d7b0, 0xd8dde3, 0xf2d4b6, 0xe8e0f0, 0xd5e4d0, 0xf6efe0];
const ROADFRONT = { residential: 1, commercial: 1, peth: 1, highrise: 1, it: 1, railway: 1, campus: 1, cantonment: 1, park: 1, stadium: 1, outskirts: 1 };

export function districtAt(route, s) {
  let best = route.stations[0], bd = 1e9;
  for (const st of route.stations) { const d = Math.abs(st.s - s); if (d < bd) { bd = d; best = st; } }
  return best.district;
}

// where the road exists (not over the river)
function roadPieces(route, s0, s1) {
  const out = [];
  let a = null;
  for (let s = s0; s <= s1 + 0.01; s += 10) {
    const ok = route.roadAt(s);
    if (ok && a === null) a = s;
    if ((!ok || s + 10 > s1) && a !== null) { out.push([a, ok ? s1 : s]); a = null; }
  }
  return out.filter(([p, q]) => q - p > 1);
}

// real junctions (from the map) along [s0, s1)
export function junctionsFor(route, chunkIdx, s0, s1) {
  return route.junctions.filter((j) => j.s >= s0 && j.s < s1);
}

export function buildCity(batch, route, s0, s1, chunkIdx, opts) {
  const q = opts.quality;
  const R = rng(chunkIdx * 4099 + 71);
  const ds = 4;
  const ground = () => 0;
  const pieces = roadPieces(route, s0, s1);
  const juncs = junctionsFor(route, chunkIdx, s0, s1);
  const inJ = (s, side, pad = 0) => juncs.some((j) => j.sides.includes(side) && Math.abs(s - j.s) < j.w / 2 + pad);

  for (const [p0, p1] of pieces) {
    // ---- carriageways (u across 0..10.5 with markings), median, kerbs
    sweep(batch.get('road'), route, p0, p1, ds, [[MED, 0.0], [CURB, 0.0]], { base: ground, u: [0, CW] });
    sweep(batch.get('road'), route, p0, p1, ds, [[-CURB, 0.0], [-MED, 0.0]], { base: ground, u: [CW, 0] });
    // raised median with kerbs
    const curb = batch.get('curb');
    sweep(batch.get('median'), route, p0, p1, ds, [[-MED + 0.2, 0.2], [MED - 0.2, 0.2]], { base: ground });
    sweep(curb, route, p0, p1, ds, [[-MED, 0], [-MED, 0.2], [-MED + 0.2, 0.2]], { base: ground, u: [0, 0.2, 0.4] });
    sweep(curb, route, p0, p1, ds, [[MED - 0.2, 0.2], [MED, 0.2], [MED, 0]], { base: ground, u: [0.4, 0.2, 0] });
    // footpaths both sides (with gaps at junction mouths)
    for (const side of [-1, 1]) {
      let a = p0;
      const cuts = juncs.filter((j) => j.sides.includes(side)).map((j) => [j.s - j.w / 2 - 2, j.s + j.w / 2 + 2]);
      const segs = [];
      for (const [ca, cb] of cuts) { if (ca > a) segs.push([a, Math.min(ca, p1)]); a = Math.max(a, cb); }
      if (a < p1) segs.push([a, p1]);
      for (const [f0, f1] of segs) {
        if (f1 - f0 < 0.5) continue;
        if (side > 0) {
          sweep(curb, route, f0, f1, ds, [[CURB, 0], [CURB, 0.18], [CURB + 0.25, 0.18]], { base: ground, u: [0, 0.18, 0.43] });
          ribbon(batch.get('paver'), route, f0, f1, ds, CURB + 0.25, FP, 0.18, { base: ground });
          sweep(batch.get('concrete'), route, f0, f1, ds, [[FP, 0.18], [FP, 0.0]], { base: ground });
        } else {
          sweep(curb, route, f0, f1, ds, [[-CURB - 0.25, 0.18], [-CURB, 0.18], [-CURB, 0]], { base: ground, u: [0.43, 0.18, 0] });
          ribbon(batch.get('paver'), route, f0, f1, ds, -FP, -CURB - 0.25, 0.18, { base: ground });
          sweep(batch.get('concrete'), route, f0, f1, ds, [[-FP, 0.0], [-FP, 0.18]], { base: ground });
        }
      }
      // paved strip in front of buildings (open at side roads)
      const r0 = side > 0 ? FP : -FP - 12, r1 = side > 0 ? FP + 12 : -FP;
      for (const [f0, f1] of segs) if (f1 - f0 > 0.5) ribbon(batch.get('compound'), route, f0, f1, 6, r0, r1, 0.01, { base: ground });
    }
  }
  const hasRoad = (s) => pieces.some(([a, b]) => s >= a && s <= b);

  // ---- junction side streets, zebra crossings and signals
  for (const j of juncs) {
    if (!hasRoad(j.s)) continue;
    const f = route.frame(j.s, _f);
    const yaw = Math.atan2(-f.tx, -f.tz);
    for (const side of j.sides) {
      // asphalt mouth joining the side road (drawn with the terrain) to the kerb line
      batch.get('asphalt').box(mat(f.x + f.rx * side * (CURB + 3.5), -0.035, f.z + f.rz * side * (CURB + 3.5), yaw), 7.4, 0.06, j.w, color(0xffffff));
      // signal pole at the corner (main roads only)
      if (j.cls > 3) continue;
      const px = f.x + f.rx * side * (CURB + 0.8) + f.tx * (j.w / 2 + 2.5), pz = f.z + f.rz * side * (CURB + 0.8) + f.tz * (j.w / 2 + 2.5);
      signal(batch, px, pz, yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2), R);
    }
    if (j.cls > 3) continue;
    // zebra crossing across the main road just before the junction
    const zs = j.s - j.w / 2 - 4;
    const paint = batch.get('paint');
    const zf = route.frame(zs, _f);
    const zyaw = Math.atan2(-zf.tx, -zf.tz);
    for (let lat = -CURB + 0.6; lat < CURB - 0.4; lat += 1.0) {
      if (Math.abs(lat) < MED + 0.3) continue;
      paint.box(mat(zf.x + zf.rx * lat, 0.012, zf.z + zf.rz * lat, zyaw), 0.5, 0.02, 3.2, color(0xd8d6ce, 0.92));
    }
    // stop lines
    for (const side of [-1, 1]) paint.box(mat(zf.x + zf.rx * side * (MED + CW / 2) - zf.tx * 2.2, 0.012, zf.z + zf.rz * side * (MED + CW / 2) - zf.tz * 2.2, zyaw), CW, 0.02, 0.3, color(0xd8d6ce, 0.9));
  }

  // ---- street lights on the median under the viaduct is impossible (piers) -> twin-arm poles on footpath edges
  const lightStep = 34;
  for (let k = Math.ceil(s0 / lightStep); k * lightStep < s1; k++) {
    const s = k * lightStep;
    if (!hasRoad(s)) continue;
    for (const side of [-1, 1]) {
      const ss = s + (side > 0 ? 0 : lightStep / 2);
      if (ss >= s1 || inJ(ss, side, 4)) continue;
      streetLight(batch, route, ss, side, R);
    }
  }
  // ---- utility poles + sagging cables (the classic Pune tangle)
  const poleStep = 38;
  for (const side of [-1, 1]) {
    let prev = null;
    for (let s = Math.ceil(s0 / poleStep) * poleStep + 11; s < s1; s += poleStep) {
      if (!hasRoad(s) || inJ(s, side, 6) || route.stationAt(s, 30)) { prev = null; continue; }
      const f = route.frame(s, _f);
      const lat = side * (FP - 0.5);
      const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
      batch.get('concrete').geom(taperBox(0.26, 0.14, 0.22, 0.12, 8.5), mat(x, 0.18, z, Math.atan2(-f.tx, -f.tz)), color(0xc8c3b8));
      batch.get('metal').box(mat(x, 8.1, z, Math.atan2(-f.tx, -f.tz)), 1.4, 0.08, 0.08, color(0x55575a));
      if (R() < 0.3) batch.get('metal').box(mat(x + f.rx * side * 0.4, 6.2, z + f.rz * side * 0.4, 0), 0.6, 0.8, 0.5, color(0x6c7a6c)); // transformer box
      if (prev) {
        for (let c = 0; c < 3; c++) {
          const o = (c - 1) * 0.6;
          catenary(batch.get('wire'), new THREE.Vector3(prev.x + prev.tx * 0 + prev.rx * o * 0, 8.1 - c * 0.15, prev.z), new THREE.Vector3(x, 8.1 - c * 0.15, z), 0.5 + c * 0.2, o, prev, f);
        }
        // extra drooping TV/fibre cables
        if (R() < 0.7) catenary(batch.get('wire'), new THREE.Vector3(prev.x, 6.6, prev.z), new THREE.Vector3(x, 6.4, z), 1.4, 0, prev, f, 0.012);
      }
      prev = { x, z, tx: f.tx, tz: f.tz, rx: f.rx, rz: f.rz };
    }
  }
  // ---- mapped (real) buildings near the line
  const osm = route.osm;
  if (osm) for (const b of osm.between(s0, s1)) {
    if (b.near >= NEAR_LAT) continue;
    const f = route.frame(b.s, _f);
    const side = b.lat >= 0 ? 1 : -1;
    // local x (depth, towards the line) = whichever footprint axis is closest to the line's right vector
    const e1 = b.ca * f.rx + b.sa * f.rz, e2 = -b.sa * f.rx + b.ca * f.rz;
    let ex, ez, dep, w;
    if (Math.abs(e1) >= Math.abs(e2)) { const sg = Math.sign(e1) || 1; ex = b.ca * sg; ez = b.sa * sg; dep = b.w; w = b.d; }
    else { const sg = Math.sign(e2) || 1; ex = -b.sa * sg; ez = b.ca * sg; dep = b.d; w = b.w; }
    const M = mat(b.x, 0, b.z, Math.atan2(-ez, ex));
    const d = districtAt(route, b.s);
    const { floors, style, R: BR } = osmLook(b, d);
    const onRoad = hasRoad(b.s) && b.near < FP + 7;
    const gap = b.near - FP;
    building(batch, M, side, w, dep, floors, style, d, BR, q, onRoad, b.near > 60, gap > 1.5 && gap < 9 ? -side * (dep / 2 + gap - 0.6) : null);
  }
  // ---- generated buildings fill what the map leaves empty, plus roadside life, both sides
  for (const side of [-1, 1]) buildSide(batch, route, side, s0, s1, R, juncs, q, hasRoad);
}

function catenary(b, a, c, sag, off, fa, fc, r = 0.016) {
  const n = 7;
  let p = a.clone();
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const q = new THREE.Vector3().lerpVectors(a, c, t);
    q.y -= sag * 4 * t * (1 - t);
    between(p, q, r, b, 3);
    p = q;
  }
}

function signal(batch, x, z, yaw, R) {
  const m = batch.get('metal');
  m.geom(cyl(0.09, 5.2, 8), mat(x, 0.18, z), color(0x2e3134));
  // arm + heads
  const ax = Math.sin(yaw), az = Math.cos(yaw);
  m.box(mat(x - ax * 1.6, 5.2, z - az * 1.6, yaw), 0.1, 0.1, 3.2, color(0x2e3134));
  for (const d of [0.2, 2.8]) {
    m.box(mat(x - ax * d, 4.1, z - az * d, yaw), 0.36, 1.0, 0.28, color(0x1d1f21));
    const g = R() < 0.5;
    batch.get('signal').box(mat(x - ax * d + Math.cos(yaw) * 0.15, 4.42, z - az * d - Math.sin(yaw) * 0.15, yaw), 0.18, 0.18, 0.05, g ? color(0x330000) : color(0xff2a1a));
    batch.get('signal').box(mat(x - ax * d + Math.cos(yaw) * 0.15, 3.8, z - az * d - Math.sin(yaw) * 0.15, yaw), 0.18, 0.18, 0.05, g ? color(0x22ff66) : color(0x002208));
  }
}

function streetLight(batch, route, s, side, R) {
  const f = route.frame(s, _f);
  const lat = side * (CURB + 0.55);
  const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
  const m = batch.get('metal');
  m.geom(taperBox(0.2, 0.1, 0.2, 0.1, 9.5), mat(x, 0.18, z), color(0x8e9399));
  const armEnd = new THREE.Vector3(x - f.rx * side * 2.2, 9.4, z - f.rz * side * 2.2);
  between(new THREE.Vector3(x, 9.0, z), armEnd, 0.05, m, 6, color(0x8e9399));
  const yaw = Math.atan2(-f.tx, -f.tz);
  const led = R() < 0.65;
  m.box(mat(armEnd.x, armEnd.y - 0.05, armEnd.z, yaw), 0.7, 0.12, 0.32, color(0x5d6166));
  batch.get('lamp').box(mat(armEnd.x, armEnd.y - 0.13, armEnd.z, yaw), 0.6, 0.03, 0.26, led ? color(0xeef4ff) : color(0xffb060));
  // light pool on the road (additive, visible at night)
  const lp = batch.get('lightpool');
  const sz = 16;
  const cx = armEnd.x, cz = armEnd.z;
  const col = led ? color(0x9fb4d0) : color(0xd08a3a);
  lp.quad(new THREE.Vector3(cx - sz / 2, 0.05, cz + sz / 2), new THREE.Vector3(cx + sz / 2, 0.05, cz + sz / 2), new THREE.Vector3(cx + sz / 2, 0.05, cz - sz / 2), new THREE.Vector3(cx - sz / 2, 0.05, cz - sz / 2), [0, 0, 1, 1], col);
}

// ------------------------------------------------------------------ buildings
function styleFor(d, R) {
  switch (d) {
    case 'peth': return R.weighted([['fac_peth', 6], ['fac_old', 3], ['fac_apt', 1]]);
    case 'commercial': return R.weighted([['fac_apt', 3], ['fac_apt2', 2], ['fac_glass', 3], ['fac_old', 2]]);
    case 'highrise': return R.weighted([['fac_tower', 6], ['fac_glass', 2], ['fac_apt2', 2]]);
    case 'it': return R.weighted([['fac_glass', 6], ['fac_tower', 2]]);
    case 'railway': case 'cantonment': case 'campus': return R.weighted([['fac_old', 5], ['fac_apt', 2]]);
    default: return R.weighted([['fac_apt', 4], ['fac_apt2', 4], ['fac_old', 2], ['fac_tower', 1]]);
  }
}
function floorsFor(d, style, R) {
  if (style === 'fac_tower') return R.int(d === 'highrise' ? 11 : 8, d === 'highrise' ? 24 : 14);
  if (style === 'fac_glass') return R.int(d === 'it' ? 5 : 3, d === 'it' ? 13 : 9);
  if (style === 'fac_peth') return R.int(2, 4);
  if (d === 'cantonment' || d === 'campus' || d === 'railway') return R.int(1, 3);
  return R.int(3, d === 'commercial' ? 8 : 7);
}

function buildSide(batch, route, side, s0, s1, R, juncs, q, hasRoad) {
  let s = s0 + R() * 4;
  while (s < s1) {
    const d = districtAt(route, s);
    const st = route.stationAt(s, 60);
    const nearJ = juncs.find((j) => j.sides.includes(side) && s + 30 > j.s - j.w / 2 - 1 && s < j.s + j.w / 2 + 1);
    if (nearJ) { s = nearJ.s + nearJ.w / 2 + 1.5; continue; }
    const style = styleFor(d, R);
    const w = style === 'fac_peth' ? R.range(6, 11) : style === 'fac_tower' ? R.range(20, 34) : R.range(11, 24);
    const sc = s + w / 2;
    if (sc > s1) break;
    const front = !hasRoad(sc) ? 28 : st ? 25 : (d === 'peth' ? FP + 0.3 : d === 'highrise' || d === 'it' ? FP + R.range(8, 22) : d === 'park' || d === 'campus' ? FP + 14 : FP + R.range(0.3, 5));
    const f = route.frame(sc, _f);
    // river check
    const dep = style === 'fac_tower' ? R.range(18, 26) : R.range(10, 18);
    const cl = side * (front + dep / 2);
    const bx = f.x + f.rx * cl, bz = f.z + f.rz * cl;
    const rv = route.riverDist(bx, bz);
    if (rv < dep * 0.8 + 6) {
      // riverbank: ghats / trees instead of buildings
      if (rv > 4 && R() < 0.6) tree(batch, bx, bz, pickTree(R, 'park'), 0.9 + R() * 0.4, R, q);
      s += w + 2; continue;
    }
    if (route.osm && !route.osm.freeFor(bx, bz, Math.min(w, dep) / 2, R)) {
      // the map has something here (a real building, a road, a park...) - keep the gap, maybe a tree
      if (R() < 0.35 && route.roadDist(bx, bz) > 3 && !route.osm.occupied(bx, bz, 3)) tree(batch, bx, bz, pickTree(R, d), 0.8 + R() * 0.5, R, q);
      s += w + 2; continue;
    }
    if (d === 'park' || d === 'stadium' || (d === 'campus' && R() < 0.5) || (d === 'outskirts' && R() < 0.4)) {
      // greenery: compound wall with railing + trees
      if (hasRoad(sc)) wallSegment(batch, route, s, s + w, side, FP + 0.6, R, d === 'park' ? 0x6f8f5a : 0xd5ccba);
      const lawn = batch.get('median');
      lawn.box(mat(bx, 0.02, bz, Math.atan2(-f.tx, -f.tz)), dep + 8, 0.02, w, color(0xb0c890));
      for (let k = 0; k < Math.ceil(w / 7); k++) tree(batch, f.x + f.rx * side * (front + 3 + R() * dep) + f.tx * (R() - 0.5) * w, f.z + f.rz * side * (front + 3 + R() * dep) + f.tz * (R() - 0.5) * w, pickTree(R, 'park'), 0.9 + R() * 0.5, R, q);
      s += w + 1; continue;
    }
    const floors = floorsFor(d, style, R);
    genBuilding(batch, route, sc, side, front, w, dep, floors, style, d, R, q, hasRoad(sc));
    // trees in the gaps between buildings and behind them (Pune is very green)
    if (q !== 'low' || R() < 0.5) {
      for (let k = 0; k < 2; k++) {
        const ts = s + w + R() * 6, tl = side * (front + R() * (dep + 12));
        const tf = route.frame(Math.min(ts, s1), _f);
        tree(batch, tf.x + tf.rx * tl, tf.z + tf.rz * tl, pickTree(R, d), 0.8 + R() * 0.6, R, q);
      }
    }
    // roadside tree in front (footpath)
    if (hasRoad(sc) && R() < 0.75) {
      const ts = s + R() * w;
      const tf = route.frame(ts, _f);
      tree(batch, tf.x + tf.rx * side * (FP - 1.0), tf.z + tf.rz * side * (FP - 1.0), pickTree(R, d), 0.75 + R() * 0.45, R, q, 0.18);
    }
    // second row behind (depth, no detail)
    if (R() < 0.9) {
      const st2 = styleFor(d, R);
      const fl2 = floorsFor(d, st2, R) + R.int(0, 3);
      const w2 = R.range(12, 26), d2 = R.range(12, 22);
      const fr2 = front + dep + R.range(6, 16), f2 = route.frame(s + w2 / 2, _f), l2 = side * (fr2 + d2 / 2);
      if (!route.osm || route.osm.freeFor(f2.x + f2.rx * l2, f2.z + f2.rz * l2, Math.min(w2, d2) / 2, R)) genBuilding(batch, route, s + w2 / 2, side, fr2, w2, d2, fl2, st2, d, R, q, false, true);
      if (R() < 0.5) tree(batch, f.x + f.rx * side * (front + dep + 3), f.z + f.rz * side * (front + dep + 3), pickTree(R, d), 0.8 + R() * 0.5, R, q);
    }
    s += w + (d === 'peth' ? R.range(0, 0.6) : R.range(2, 8));
  }
}

function wallSegment(batch, route, a, b, side, lat, R, tint) {
  const c = batch.get('concrete');
  const m = batch.get('metal');
  for (let s = a; s < b; s += 3) {
    const f = route.frame(s + 1.5, _f);
    const x = f.x + f.rx * side * lat, z = f.z + f.rz * side * lat;
    const yaw = Math.atan2(-f.tx, -f.tz);
    c.box(mat(x, 0.18 + 0.4, z, yaw), 0.25, 0.8, 3, color(tint));
    for (let k = 0; k < 6; k++) m.box(mat(x - f.tx * (k * 0.5 - 1.25), 1.25, z - f.tz * (k * 0.5 - 1.25), yaw), 0.03, 0.9, 0.03, color(0x2a4a2a));
    m.box(mat(x, 1.7, z, yaw), 0.05, 0.05, 3, color(0x2a4a2a));
    c.box(mat(x - f.tx * 1.5, 0.18 + 0.9, z - f.tz * 1.5, yaw), 0.35, 1.8, 0.35, color(tint));
  }
}

const PEOPLE_COLORS = [0xc0392b, 0x2980b9, 0xf1c40f, 0xecf0f1, 0x8e44ad, 0x16a085, 0xe67e22, 0x2c3e50, 0xd35400, 0xff69b4];

// generated building on the corridor: chainage sc, side, distance of the front face from the centre line
function genBuilding(batch, route, sc, side, front, w, dep, floors, style, district, R, q, onRoad, simple) {
  const f = route.frame(sc, _f);
  const lat = side * (front + dep / 2);
  const M = mat(f.x + f.rx * lat, 0, f.z + f.rz * lat, Math.atan2(-f.tx, -f.tz));
  building(batch, M, side, w, dep, floors, style, district, R, q, onRoad, simple, side * (front - 0.5) - lat);
}
// building volume: matrix M (local x = depth axis, the face at x = -side*dep/2 looks at the line; z = width axis);
// wl: local x of the compound wall in front (null = none)
function building(batch, M, side, w, dep, floors, style, district, R, q, onRoad, simple, wl) {
  const fh = 3;
  const shops = onRoad && !simple && (district === 'commercial' || district === 'residential' || district === 'peth' || district === 'railway') && style !== 'fac_tower' && R() < 0.85;
  const gh = shops ? 4.2 : 0; // ground floor shop height
  const H = gh + floors * fh;
  const tint = hsl(0, 0, 1).set(PAINTS[Math.floor(R() * PAINTS.length)]);
  if (style === 'fac_glass' || style === 'fac_tower') tint.set(0xffffff).multiplyScalar(0.92 + R() * 0.1);
  // main volume (facade box): local x = lateral (across), z = along the route
  const fac = batch.get(style);
  fac.geom(boxUV(dep, H - gh, w), mat(0, gh, 0).premultiply(M), tint);
  // roof slab / parapet
  const roofY = H;
  if (style === 'fac_peth' && R() < 0.6) {
    // pitched clay-tile roof
    const tiles = batch.get('tiles');
    const rh = 2.2;
    for (const sgn of [-1, 1]) {
      const g = new THREE.PlaneGeometry(w + 0.8, Math.hypot(dep / 2 + 0.5, rh));
      const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (w + 0.8), uv.getY(k) * Math.hypot(dep / 2 + 0.5, rh));
      const pm = new THREE.Matrix4().makeRotationY(Math.PI / 2 * sgn);
      const tilt = new THREE.Matrix4().makeRotationX(-(Math.PI / 2 - Math.atan2(rh, dep / 2 + 0.5)));
      const mm = new THREE.Matrix4().makeTranslation(sgn * (dep / 4 + 0.25), roofY + rh / 2, 0).multiply(pm).multiply(tilt);
      tiles.geom(g, mm.premultiply(M), color(0xffffff, 0.85 + R() * 0.2));
    }
    // gable ends
    fac.geom(gable(dep, rh, w), mat(0, roofY, 0).premultiply(M), tint);
  } else {
    batch.get('roof').box(mat(0, roofY + 0.05, 0).premultiply(M), dep, 0.1, w, color(0xffffff));
    if (!simple || q !== 'low') roofClutter(batch, M, dep, w, roofY, R, style, district, simple);
  }
  if (simple) return;
  const front0 = -side * dep / 2; // local x of road-facing facade
  // ground floor
  if (shops) {
    const shopB = batch.get('shops');
    // shop strip on the road face + plain sides
    const g = new THREE.PlaneGeometry(w, gh);
    const uv = g.attributes.uv; const u0 = Math.floor(R() * 4) * 4;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * w, uv.getY(k) * gh * (4 / 4.2));
    shopB.geom(g, mat(front0 - side * 0.01, gh / 2, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2).premultiply(M));
    batch.get('concrete').geom(boxUV(dep - 0.1, gh, w - 0.1), mat(side * 0.05, 0, 0).premultiply(M), tint.clone().multiplyScalar(0.85));
    // sign boards for each ~4 m shop
    const signs = batch.get('signs');
    const n = Math.max(1, Math.round(w / 4.2));
    const sw = w / n;
    for (let k = 0; k < n; k++) {
      const cell = Math.floor(R() * 64), cu = (cell % 8) / 8, cv = 1 - (Math.floor(cell / 8) + 1) / 8;
      const z = -w / 2 + sw * (k + 0.5);
      signs.geom(atlasPlane(sw - 0.3, 1.05, cu, cv, cu + 1 / 8, cv + 1 / 8), mat(front0 - side * 0.28, gh - 0.62, z, side > 0 ? -Math.PI / 2 : Math.PI / 2).premultiply(M));
      batch.get('metal').geom(boxUV(0.22, 1.15, sw - 0.2), mat(front0 - side * 0.16, gh - 1.2, z).premultiply(M), color(0x333333));
      // awning (tarpaulin) over some shops
      if (R() < 0.35) {
        batch.get('plastic').geom(boxUV(1.6, 0.03, sw - 0.3), mat(front0 - side * 0.8, gh - 1.55, z, 0, 1, 1, 1, 0, side * 0.35).premultiply(M), color(R.pick([0x1f5fa8, 0xd0402a, 0x2f8a3a, 0xe8b020])));
      }
    }
    // slab projection above shops
    batch.get('concrete').geom(boxUV(1.2, 0.18, w + 0.2), mat(front0 - side * 0.55, gh - 0.05, 0).premultiply(M), tint);
  } else if (style !== 'fac_tower' && style !== 'fac_glass') {
    // ground floor of a housing society: stilt parking look (darker) is covered by facade; add compound wall + gate
    if (onRoad && wl !== null) {
      const c = batch.get('concrete');
      c.geom(boxUV(0.22, 1.5, w * 0.42), mat(wl, 0, -w * 0.29).premultiply(M), tint);
      c.geom(boxUV(0.22, 1.5, w * 0.42), mat(wl, 0, w * 0.29).premultiply(M), tint);
      batch.get('metal').geom(boxUV(0.08, 1.7, w * 0.16), mat(wl, 0, 0).premultiply(M), color(0x2d3a4a));
      // society name plate
      if (R() < 0.7) {
        const cell = Math.floor(R() * 64), cu = (cell % 8) / 8, cv = 1 - (Math.floor(cell / 8) + 1) / 8;
        batch.get('signs').geom(atlasPlane(2.4, 0.9, cu, cv, cu + 1 / 8, cv + 1 / 8), mat(wl - side * 0.13, 2.0, -w * 0.12, side > 0 ? -Math.PI / 2 : Math.PI / 2).premultiply(M));
      }
    }
  } else if (onRoad && style === 'fac_glass') {
    // glass lobby canopy
    batch.get('metal').geom(boxUV(3.0, 0.25, Math.min(10, w * 0.5)), mat(front0 - side * 1.4, 4.0, 0).premultiply(M), color(0x8a9096));
  }
  // balconies, AC units, clothes lines on the road facade
  if ((style === 'fac_apt' || style === 'fac_apt2' || style === 'fac_old') && q !== 'low') {
    const paint = batch.get('concrete');
    const nb = Math.floor(w / 3);
    for (let fl = 1; fl < floors; fl++) {
      for (let b = 0; b < nb; b++) {
        if (R() > 0.28) continue;
        const z = -w / 2 + 1.5 + b * 3;
        const y = gh + fl * fh;
        paint.geom(boxUV(1.1, 0.15, 2.8), mat(front0 - side * 0.55, y, z).premultiply(M), tint);
        paint.geom(boxUV(0.1, 0.95, 2.8), mat(front0 - side * 1.08, y + 0.15, z).premultiply(M), tint);
        if (R() < 0.4) batch.get('metal').geom(boxUV(0.02, 1.2, 2.8), mat(front0 - side * 1.08, y + 1.1, z).premultiply(M), color(0x2c2c2c)); // grill
      }
      if (R() < 0.45) batch.get('plastic').geom(boxUV(0.32, 0.62, 0.85), mat(front0 - side * 0.17, gh + fl * fh + 0.4, -w / 2 + 0.8 + R() * (w - 1.6)).premultiply(M), color(0xe6e6e2));
    }
  }
}

// facade box with UVs that start at the bottom (v=0) and wrap around in metres
function boxUV(sx, sy, sz) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  g.translate(0, sy / 2, 0);
  const uv = g.attributes.uv, n = g.attributes.normal, p = g.attributes.position;
  for (let k = 0; k < uv.count; k++) {
    const nx = n.getX(k), ny = n.getY(k), nz = n.getZ(k);
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    if (Math.abs(ny) > 0.5) uv.setXY(k, x, z);
    else if (Math.abs(nx) > 0.5) uv.setXY(k, -z * Math.sign(nx) + sz / 2, y);
    else uv.setXY(k, x * Math.sign(nz) + sx / 2, y);
  }
  return g;
}

function gable(dep, rh, w) {
  const g = new THREE.BufferGeometry();
  const h = dep / 2;
  const P = [];
  for (const z of [-w / 2, w / 2]) {
    const s = z < 0 ? -1 : 1;
    if (s > 0) P.push(-h, 0, z, h, 0, z, 0, rh, z); else P.push(h, 0, z, -h, 0, z, 0, rh, z);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, dep, 0, h, rh, 0, 0, dep, 0, h, rh], 2));
  g.computeVertexNormals();
  return g;
}

function roofClutter(batch, M, dep, w, y, R, style, district, simple) {
  const c = batch.get('concrete');
  // parapet
  c.geom(boxUV(dep, 1.0, 0.18), mat(0, y, w / 2 - 0.09).premultiply(M), color(0xd8d2c6));
  c.geom(boxUV(dep, 1.0, 0.18), mat(0, y, -w / 2 + 0.09).premultiply(M), color(0xd8d2c6));
  c.geom(boxUV(0.18, 1.0, w), mat(dep / 2 - 0.09, y, 0).premultiply(M), color(0xd8d2c6));
  c.geom(boxUV(0.18, 1.0, w), mat(-dep / 2 + 0.09, y, 0).premultiply(M), color(0xd8d2c6));
  if (simple && R() < 0.5) return;
  // staircase / lift machine room
  const sx = (R() - 0.5) * (dep - 5), sz = (R() - 0.5) * (w - 5);
  batch.get(style === 'fac_glass' ? 'fac_glass' : 'fac_old').geom(boxUV(3.2, 3.0, 4.2), mat(sx, y, sz).premultiply(M), color(0xe0dacd));
  // black plastic water tanks (the Pune skyline signature) on a stand
  const nt = style === 'fac_glass' ? 0 : R.int(1, 4);
  for (let k = 0; k < nt; k++) {
    const r = R.range(0.55, 0.8), h = R.range(1.1, 1.6);
    const tx = sx + (k - nt / 2) * 1.7, tz = sz + 2.9;
    batch.get('plastic').geom(cyl(r, h, 12), mat(tx, y + 3.0, tz).premultiply(M), color(R() < 0.85 ? 0x1a1a1a : 0xd8d0b0));
  }
  // solar panels
  if (R() < 0.35 && dep > 9) {
    for (let k = 0; k < 3; k++) batch.get('darkglass').geom(boxUV(1.0, 0.05, 2.0), mat(-dep / 2 + 2 + k * 1.3, y + 0.8, -w / 2 + 2.5, 0, 1, 1, 1, 0, 0.3).premultiply(M), color(0x1b2b55));
  }
  // dish antennas
  if (R() < 0.5) batch.get('plastic').geom(cyl(0.35, 0.05, 10), mat(dep / 2 - 1, y + 1.4, w / 4, 0, 1, 1, 1, 1.0, 0).premultiply(M), color(0xdedede));
  // rooftop hoarding on commercial buildings
  if ((district === 'commercial' || district === 'railway') && R() < 0.18 && !simple) {
    const m = batch.get('metal');
    for (const e of [-1, 1]) m.geom(boxUV(0.15, 5, 0.15), mat(0, y, e * 4).premultiply(M), color(0x3a3a3a));
    const cell = R.int(0, 3), cu = (cell % 2) / 2, cv = cell < 2 ? 0.5 : 0;
    batch.get('hoardings').geom(atlasPlane(9.5, 4.8, cu, cv, cu + 0.5, cv + 0.5), mat(-0.2, y + 3.2, 0, -Math.PI / 2).premultiply(M));
    batch.get('hoardings').geom(atlasPlane(9.5, 4.8, cu, cv, cu + 0.5, cv + 0.5), mat(0.2, y + 3.2, 0, Math.PI / 2).premultiply(M));
  }
}
