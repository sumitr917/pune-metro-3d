// Real city from the OpenStreetMap extract: building footprints, land use and landmarks along the current line,
// with lookups the procedural generator uses to fill only the gaps the map leaves.
import { BUILDINGS, LANDUSE, LANDMARKS } from '../core/mapdata.js';
import { decodePolys, inPoly, SegGrid } from './route.js';
import { rng } from '../core/util.js';
import { FP } from './city.js';

export const NEAR_LAT = 115;  // buildings closer than this to the line are built in detail with the corridor chunks
// land-use kinds that must stay free of filler buildings
export const OPEN = new Set([1, 2, 3, 4, 5, 6]);

export function prepareOSM(route) {
  const _f = {};
  // landmarks: footprint rectangles (yaw for mat(): local +x along the footprint's w side)
  const landmarks = LANDMARKS.map((l) => Object.assign({}, l, { yaw: -l.a, ca: Math.cos(l.a), sa: Math.sin(l.a) }));
  const inRect = (r, x, z, pad) => { const dx = x - r.x, dz = z - r.z; const u = dx * r.ca + dz * r.sa, v = -dx * r.sa + dz * r.ca; return Math.abs(u) < r.w / 2 + pad && Math.abs(v) < r.d / 2 + pad; };
  const inLandmark = (x, z, pad = 0) => landmarks.some((l) => inRect(l, x, z, pad));

  // land use
  const land = decodePolys(LANDUSE, true);
  const luGrid = new SegGrid(150);
  for (const p of land) luGrid.add(p.box[0], p.box[1], p.box[2], p.box[3], p);
  const landAt = (x, z) => {
    let k = 0;
    for (const p of luGrid.at(x, z)) {
      if (x < p.box[0] || x > p.box[2] || z < p.box[1] || z > p.box[3]) continue;
      if (inPoly(p.pts, x, z) && (!k || OPEN.has(p.kind))) k = p.kind;
    }
    return k;
  };

  // buildings
  const blds = [];
  const bGrid = new SegGrid(40);
  const n = BUILDINGS.length / 6;
  for (let i = 0; i < n; i++) {
    const o = i * 6;
    const x = BUILDINGS[o], z = BUILDINGS[o + 1], w = BUILDINGS[o + 2] / 4, d = BUILDINGS[o + 3] / 4;
    const a = (BUILDINGS[o + 4] / 32000) * Math.PI, lv = BUILDINGS[o + 5] >> 4, type = BUILDINGS[o + 5] & 15;
    const L = route.locate(x, z);
    if (!L || L.s < 2 || L.s > route.N - 3) continue;
    if (inLandmark(x, z, 2)) continue;
    const f = route.frame(L.s, _f);
    const ca = Math.cos(a), sa = Math.sin(a);
    const across = Math.abs(ca * f.rx + sa * f.rz) * w / 2 + Math.abs(-sa * f.rx + ca * f.rz) * d / 2;
    const near = Math.abs(L.lat) - across;
    if (near > 330) continue;
    if (route.roadAt(L.s) ? near < FP + 0.4 : near < 8) continue;          // the main road / viaduct right of way
    if (route.stationAt(L.s, 30) && near < 24) continue;                     // station entrances and stairs
    if (route.cuts.some(([c0, c1]) => L.s > c0 - 50 && L.s < c1 + 50) && near < 16) continue; // ramp walls
    if (route.riverDist(x, z) < 0) continue;
    const b = { i, x, z, w, d, a, ca, sa, lv, type, s: L.s, lat: L.lat, near };
    blds.push(b);
    const r = Math.hypot(w, d) / 2;
    bGrid.add(x - r, z - r, x + r, z + r, b);
  }
  // does a mapped building overlap a disc at (x, z)?
  const occupied = (x, z, rad) => {
    for (const b of bGrid.at(x, z)) {
      const dx = x - b.x, dz = z - b.z;
      const u = dx * b.ca + dz * b.sa, v = -dx * b.sa + dz * b.ca;
      if (Math.abs(u) < b.w / 2 + rad && Math.abs(v) < b.d / 2 + rad) return true;
    }
    for (const b of bGrid.at(x + rad, z + rad)) { const dx = x - b.x, dz = z - b.z; if (Math.abs(dx * b.ca + dz * b.sa) < b.w / 2 + rad && Math.abs(-dx * b.sa + dz * b.ca) < b.d / 2 + rad) return true; }
    for (const b of bGrid.at(x - rad, z - rad)) { const dx = x - b.x, dz = z - b.z; if (Math.abs(dx * b.ca + dz * b.sa) < b.w / 2 + rad && Math.abs(-dx * b.sa + dz * b.ca) < b.d / 2 + rad) return true; }
    return inLandmark(x, z, rad);
  };
  // number of mapped buildings around a point (the map is complete where it is dense)
  const mapped = (x, z, r) => {
    let c = 0;
    for (const dx of [-r, 0, r]) for (const dz of [-r, 0, r]) for (const b of bGrid.at(x + dx, z + dz)) if (Math.hypot(b.x - x, b.z - z) < r) c++;
    return c / 2; // buildings can be listed in several cells: rough count
  };
  // can a generated (filler) building of radius rad stand at (x, z)?
  const freeFor = (x, z, rad, R) => {
    if (occupied(x, z, rad) || route.inLake(x, z, rad)) return false;
    if (route.roadDist(x, z) < rad) return false;
    const k = landAt(x, z);
    if (OPEN.has(k)) return false;
    if ((k === 7 || k === 8) && R() < 0.6) return false;
    // OSM is far from complete in Pune: fill between mapped buildings, keeping a little clearance
    return !occupied(x, z, rad + 3);
  };
  blds.sort((p, q) => p.s - q.s);
  // mapped buildings whose centre chainage is in [s0, s1)
  const between = (s0, s1) => {
    let lo = 0, hi = blds.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (blds[m].s < s0) lo = m + 1; else hi = m; }
    const out = [];
    for (let k = lo; k < blds.length && blds[k].s < s1; k++) out.push(blds[k]);
    return out;
  };
  return { blds, landmarks, land, landAt, occupied, mapped, freeFor, inLandmark, between };
}

// height and style of a mapped building (levels from the map when tagged, else typical for its type, size and district)
export function osmLook(b, district) {
  const R = rng(b.i * 7919 + 17);
  const A = b.w * b.d;
  const hi = district === 'highrise' || district === 'it';
  let fl = b.lv;
  if (!fl) {
    switch (b.type) {
      case 3: fl = R.int(1, 2); break;
      case 4: fl = 1; break;
      case 5: fl = R.int(1, 2); break;
      case 6: fl = R.int(2, 4); break;
      case 7: fl = R.int(3, 9); break;
      default:
        if (A < 50) fl = R.int(1, 2);
        else if (A < 130) fl = district === 'peth' ? R.int(2, 4) : R.int(1, 3);
        else if (A < 380) fl = district === 'peth' ? R.int(2, 4) : hi ? R.int(4, 8) : b.type === 1 ? R.int(3, 6) : R.int(2, 5);
        else if (A < 950) fl = hi ? R.int(7, 14) : b.type === 1 ? R.int(5, 9) : b.type === 2 ? R.int(3, 7) : R.int(3, 6);
        else fl = hi ? R.int(10, 22) : b.type === 1 ? R.int(7, 14) : b.type === 2 ? R.int(4, 10) : R.int(4, 8);
    }
  }
  let style;
  if (b.type === 2) style = hi || district === 'commercial' ? (R() < 0.6 ? 'fac_glass' : 'fac_apt2') : 'fac_apt';
  else if (b.type === 3 || b.type === 4 || b.type === 5) style = 'fac_old';
  else if (b.type === 6) style = R() < 0.5 ? 'fac_old' : 'fac_apt';
  else if (fl >= 9) style = district === 'it' && R() < 0.5 ? 'fac_glass' : 'fac_tower';
  else if (district === 'peth' && A < 260) style = R() < 0.7 ? 'fac_peth' : 'fac_old';
  else if (district === 'it') style = R() < 0.7 ? 'fac_glass' : 'fac_apt2';
  else style = R() < 0.45 ? 'fac_apt' : R() < 0.8 ? 'fac_apt2' : 'fac_old';
  // thin or very elongated footprints (walls, sheds, stands) stay low
  const mn = Math.min(b.w, b.d), mx = Math.max(b.w, b.d);
  if (mn < 6 || mx / mn > 6) fl = Math.min(fl, mn < 4 ? 1 : 3);
  if (style === 'fac_tower' && fl < 9) style = 'fac_apt2';
  return { floors: Math.max(1, Math.min(40, fl)), style, R };
}
