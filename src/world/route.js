// Route alignment: the real metro alignment from OpenStreetMap, smoothed and sampled every metre.
// Provides frames (position, tangent, right) used by every piece of track-side geometry, plus map lookups
// (rivers, lakes, real roads, junctions, nearest chainage of any point).
import * as THREE from 'three';
import { geo, clamp, smoothstep } from '../core/util.js';
import { TRACK, RIVERS, ROADS, LAKES } from '../core/mapdata.js';

// road classes from the map data: 1 trunk/primary, 2 secondary, 3 tertiary, 4 residential, 5 link
export function decodeRoads() {
  const out = [];
  for (let i = 0; i < ROADS.length;) {
    const n = ROADS[i], f = ROADS[i + 1], w = ROADS[i + 2] / 4;
    const pts = [];
    for (let k = 0; k < n; k++) pts.push({ x: ROADS[i + 3 + k * 2], z: ROADS[i + 4 + k * 2] });
    out.push({ cls: f & 15, bridge: (f >> 4) & 1, layer: (f >> 5) & 3, w, pts });
    i += 3 + n * 2;
  }
  return out;
}
export function decodePolys(A, hasKind) {
  const out = [];
  for (let i = 0; i < A.length;) {
    const n = A[i], kind = hasKind ? A[i + 1] : 0, o = i + (hasKind ? 2 : 1);
    const pts = [];
    for (let k = 0; k < n; k++) pts.push({ x: A[o + k * 2], z: A[o + k * 2 + 1] });
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    out.push({ kind, pts, box: [x0, z0, x1, z1] });
    i = o + n * 2;
  }
  return out;
}
export function inPoly(pts, x, z) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) c = !c;
  }
  return c;
}
// segment grid: cell -> list of items, items registered in every cell their (padded) bbox touches
export class SegGrid {
  constructor(cell) { this.c = cell; this.m = new Map(); }
  add(x0, z0, x1, z1, item) {
    const c = this.c;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
      const k = i * 100003 + j; let l = this.m.get(k); if (!l) this.m.set(k, (l = [])); l.push(item);
    }
  }
  at(x, z) { return this.m.get(Math.floor(x / this.c) * 100003 + Math.floor(z / this.c)) || EMPTY; }
}
const EMPTY = [];

export const TRACK_GAUGE = 1.435;
export const TRACK_OFFSET = 2.1;   // centre of each track from the viaduct centre line (left-hand running)
export const TRAIN_LEN = 66.2;     // 3 cars
export const PLATFORM_LEN = 140;

export class Route {
  constructor(line, reversed) {
    this.line = line;
    this.reversed = !!reversed;
    const st = line.stations.map((s, i) => Object.assign({}, s, { idx: i }));
    if (reversed) st.reverse();
    this.allStations = st;                       // everything that is built (incl. stations not yet in service)
    this.stations = st.filter((x) => !x.uc);     // stations the train serves
    const P = st.map((s) => geo(s.lat, s.lon));
    const n = P.length;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    // real alignment: OSM centre line, resampled every 5 m, lightly smoothed, straight run-outs beyond the terminals
    let T = TRACK[line.id].map(([x, z]) => ({ x, z }));
    if (dist(P[0], T[0]) > dist(P[0], T[T.length - 1])) T.reverse();
    const rs = [];
    for (let i = 0; i < T.length - 1; i++) {
      const a = T[i], b = T[i + 1], k = Math.max(1, Math.round(dist(a, b) / 5));
      for (let j = 0; j < k; j++) rs.push({ x: a.x + (b.x - a.x) * j / k, z: a.z + (b.z - a.z) * j / k });
    }
    rs.push(T[T.length - 1]);
    for (let it = 0; it < 24; it++) {
      const c = rs.map((p) => ({ x: p.x, z: p.z }));
      for (let i = 1; i < rs.length - 1; i++) { rs[i].x = c[i].x * 0.5 + (c[i - 1].x + c[i + 1].x) * 0.25; rs[i].z = c[i].z * 0.5 + (c[i - 1].z + c[i + 1].z) * 0.25; }
    }
    const runOut = (p, q) => { const l = dist(p, q) || 1; return Array.from({ length: 140 }, (_, k) => ({ x: p.x + (p.x - q.x) / l * 5 * (140 - k), z: p.z + (p.z - q.z) / l * 5 * (140 - k) })); };
    const pts = [...runOut(rs[0], rs[12]), ...rs, ...runOut(rs[rs.length - 1], rs[rs.length - 13]).reverse()];
    const dense = pts.map((p) => new THREE.Vector3(p.x, 0, p.z));
    const cum = new Float64Array(dense.length);
    for (let i = 1; i < dense.length; i++) cum[i] = cum[i - 1] + dense[i].distanceTo(dense[i - 1]);
    const L = Math.floor(cum[dense.length - 1]);
    const N = (this.N = L + 1);
    this.length = L;
    const X = (this.X = new Float64Array(N)), Z = (this.Z = new Float64Array(N));
    let j = 0;
    for (let s = 0; s < N; s++) {
      while (j < dense.length - 2 && cum[j + 1] < s) j++;
      const t = clamp((s - cum[j]) / (cum[j + 1] - cum[j] || 1), 0, 1);
      X[s] = dense[j].x + (dense[j + 1].x - dense[j].x) * t;
      Z[s] = dense[j].z + (dense[j + 1].z - dense[j].z) * t;
    }
    const TX = (this.TX = new Float32Array(N)), TZ = (this.TZ = new Float32Array(N));
    for (let s = 0; s < N; s++) {
      const a = Math.max(0, s - 3), b = Math.min(N - 1, s + 3);
      const dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz) || 1;
      TX[s] = dx / l; TZ[s] = dz / l;
    }
    // station chainage
    for (let i = 0; i < n; i++) {
      let best = 0, bd = 1e18;
      for (let s = 0; s < N; s++) {
        const d = (X[s] - P[i].x) ** 2 + (Z[s] - P[i].z) ** 2;
        if (d < bd) { bd = d; best = s; }
      }
      st[i].s = best;
    }
    for (let i = 1; i < n; i++) if (st[i].s < st[i - 1].s + 300) st[i].s = st[i - 1].s + 300;
    for (const s of st) {
      s.s = Math.min(s.s, N - 200);
      s.stopS = s.s + TRAIN_LEN / 2; // front of the train stops here (train centred on platform)
      s.p0 = s.s - PLATFORM_LEN / 2; s.p1 = s.s + PLATFORM_LEN / 2;
    }
    this.startS = this.stations[0].stopS;
    this.endS = this.stations[this.stations.length - 1].stopS;

    // vertical profile: rail top height, rises & falls gently, higher at interchange; underground stations deep below
    const base = line.railHeight;
    const keys = [];
    st.forEach((s, i) => {
      s.h = s.ug ? line.ugDepth || -15 : base + (s.hAdd || 0) + ((i * 7) % 3) * 0.6;
      keys.push([s.p0 - 40, s.h], [s.p1 + 40, s.h]);
    });
    // ramp between an elevated and an underground station: descend next to the underground station at <= ~3.5 %
    for (let i = 0; i < n - 1; i++) {
      const A = st[i], B = st[i + 1];
      if (!!A.ug === !!B.ug) continue;
      const len = 1.5 * Math.abs(A.h - B.h) / 0.035;
      if (B.ug) keys.push([B.p0 - 60 - len, A.h], [B.p0 - 60, B.h]);
      else keys.push([A.p1 + 60, A.h], [A.p1 + 60 + len, B.h]);
    }
    keys.sort((a, b) => a[0] - b[0]);
    const H = (this.H = new Float32Array(N));
    let k = 0;
    for (let s = 0; s < N; s++) {
      while (k < keys.length - 1 && keys[k + 1][0] < s) k++;
      if (s <= keys[0][0]) H[s] = keys[0][1];
      else if (s >= keys[keys.length - 1][0]) H[s] = keys[keys.length - 1][1];
      else { const a = keys[k], b = keys[k + 1]; H[s] = a[1] + (b[1] - a[1]) * smoothstep(a[0], b[0], s); }
    }
    this.G = new Float32Array(N);
    for (let s = 1; s < N - 1; s++) this.G[s] = (H[s + 1] - H[s - 1]) / 2;

    // curvature -> speed limits (km/h). 80 km/h max line speed, lower on tight curves.
    const LIM = (this.LIM = new Float32Array(N));
    for (let s = 0; s < N; s++) {
      const a = Math.max(0, s - 25), b = Math.min(N - 1, s + 25);
      const ang = Math.abs(Math.atan2(TX[a] * TZ[b] - TZ[a] * TX[b], TX[a] * TX[b] + TZ[a] * TZ[b]));
      const R = ang > 1e-4 ? (b - a) / ang : 1e9;
      this.LIM[s] = clamp(Math.floor(Math.sqrt(1.0 * R) * 3.6 / 5) * 5, 30, 80);
    }
    for (let s = 1; s < N; s++) LIM[s] = Math.min(LIM[s], LIM[s - 1] + 0.5);
    for (let s = N - 2; s >= 0; s--) LIM[s] = Math.min(LIM[s], LIM[s + 1] + 0.5);
    // tail ends: slow in depot/overrun
    for (let s = 0; s < N; s++) if (s < this.startS - 80 || s > this.endS + 40) LIM[s] = 25;

    // where the line leaves the viaduct: no road under it (ramp walls / open cut), and a hole in the ground for the cut
    this.roadless = []; this.cuts = [];
    let ra = null, ca = null;
    for (let s = 0; s < N; s += 4) {
      const h = H[s];
      const r = h < 7 && h > -7, c = h < 1.2 && h > -6.5;
      if (r && ra === null) ra = s;
      if (!r && ra !== null) { this.roadless.push([ra - 70, s + 70]); ra = null; }
      if (c && ca === null) ca = s;
      if (!c && ca !== null) { this.cuts.push([ca, s]); ca = null; }
    }
    if (ra !== null) this.roadless.push([ra - 70, N + 70]);
    if (ca !== null) this.cuts.push([ca, N]);

    // rivers & lakes (map data), with a segment grid for fast distance queries
    this.rivers = RIVERS.map((r) => ({ name: r.name, canal: r.canal, pts: r.pts.map(([x, z, w]) => ({ x, z, w })) }));
    this.lakes = decodePolys(LAKES, false);
    this.rGrid = new SegGrid(200);
    for (const r of this.rivers) for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1], pad = Math.max(a.w, b.w) / 2 + 200;
      this.rGrid.add(Math.min(a.x, b.x) - pad, Math.min(a.z, b.z) - pad, Math.max(a.x, b.x) + pad, Math.max(a.z, b.z) + pad, [a, b]);
    }
    this.lGrid = new SegGrid(200);
    for (const l of this.lakes) this.lGrid.add(l.box[0], l.box[1], l.box[2], l.box[3], l);
    // chainage lookup grid (samples every 4 m)
    this.cGrid = new SegGrid(150);
    for (let s2 = 0; s2 < N; s2 += 4) this.cGrid.add(X[s2] - 450, Z[s2] - 450, X[s2] + 450, Z[s2] + 450, s2);
    // distance from the centre line to the nearest river edge (negative = over water)
    const RD = (this.RD = new Float32Array(Math.ceil(N / 10) + 1));
    for (let i = 0; i < RD.length; i++) { const s = Math.min(N - 1, i * 10); RD[i] = this.riverDist(X[s], Z[s]); }

    // real roads near this line
    this.roads = decodeRoads().filter((r) => r.pts.some((p) => this.cGrid.at(p.x, p.z).length));
    this.roadGrid = new SegGrid(100);
    for (const r of this.roads) for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1], pad = r.w / 2 + 30;
      this.roadGrid.add(Math.min(a.x, b.x) - pad, Math.min(a.z, b.z) - pad, Math.max(a.x, b.x) + pad, Math.max(a.z, b.z) + pad, [a, b, r]);
    }
    // is there a real road running under the line? (the viaduct mostly stands in the median of a main road)
    const U = (this.UR = new Uint8Array(RD.length));
    for (let i = 0; i < U.length; i++) {
      const s2 = Math.min(N - 1, i * 10), x = X[s2], z = Z[s2];
      for (const [a, b, r] of this.roadGrid.at(x, z)) {
        if (r.cls === 4 && r.w < 8) continue;
        const abx = b.x - a.x, abz = b.z - a.z, l = Math.hypot(abx, abz) || 1;
        if (Math.abs((abx * TX[s2] + abz * TZ[s2]) / l) < 0.88) continue;
        const t = clamp(((x - a.x) * abx + (z - a.z) * abz) / (l * l), 0, 1);
        if (Math.hypot(x - a.x - abx * t, z - a.z - abz * t) < 17) { U[i] = 1; break; }
      }
    }
    const runs = (v) => { const o = []; let a = -1; for (let i = 0; i <= U.length; i++) { const on = i < U.length && U[i] === v; if (on && a < 0) a = i; if (!on && a >= 0) { o.push([a, i]); a = -1; } } return o; };
    for (const [a, b] of runs(0)) if (a > 0 && b < U.length && b - a <= 9) U.fill(1, a, b); // bridge short gaps (junctions)
    for (const [a, b] of runs(1)) if (b - a < 10) U.fill(0, a, b); // drop short runs
    // junctions: real roads that meet the main road under the line
    const mouths = [];
    const inBand = (l) => Math.abs(l) < 12.6, out = (l) => Math.abs(l) > 18;
    for (const r of this.roads) {
      const dp = [];
      for (let i = 0; i < r.pts.length - 1; i++) {
        const a = r.pts[i], b = r.pts[i + 1], k = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 4));
        for (let j = 0; j < k; j++) dp.push([a.x + (b.x - a.x) * j / k, a.z + (b.z - a.z) * j / k]);
      }
      dp.push([r.pts[r.pts.length - 1].x, r.pts[r.pts.length - 1].z]);
      // locate every point, then find where the road crosses the kerb line (|lat| ~ 16 m) into the main road
      const Ls = dp.map(([x, z]) => this.locate(x, z));
      let lastOut = -1, lastIn = -1;
      const mouth = (iOut, iIn) => {
        let best = iIn, bd = 1e9;
        for (let k = Math.min(iOut, iIn); k <= Math.max(iOut, iIn); k++) { const d = Math.abs(Math.abs(Ls[k].lat) - 16); if (d < bd) { bd = d; best = k; } }
        mouths.push({ s: Ls[best].s, side: Math.sign(Ls[iOut].lat), r, a: dp[iOut], b: dp[iIn] });
      };
      for (let i = 0; i < dp.length; i++) {
        const L = Ls[i];
        if (!L) { lastOut = lastIn = -1; continue; }
        if (out(L.lat)) { if (lastIn >= 0 && i - lastIn < 8) mouth(i, lastIn); lastOut = i; lastIn = -1; }
        else if (inBand(L.lat)) { if (lastOut >= 0 && i - lastOut < 8) mouth(lastOut, i); lastIn = i; lastOut = -1; }
      }
    }
    const J = [];
    for (const m of mouths.sort((p, q) => p.s - q.s)) {
      if (m.s < 5 || m.s > N - 5 || !this.roadAt(m.s)) continue;
      const f = this.frame(m.s, _f);
      const dx = m.a[0] - m.b[0], dz = m.a[1] - m.b[1], l = Math.hypot(dx, dz) || 1;
      const c = Math.abs((dx * f.tx + dz * f.tz) / l);
      if (c > 0.82) continue; // nearly parallel: not a crossing
      const w = Math.min(30, (m.r.w + 2) / Math.sqrt(1 - c * c)); // an angled road needs a wider mouth
      const prev = J.findLast((j) => m.s - j.s < 7 && !j.sides.includes(m.side));
      if (prev) { prev.sides.push(m.side); prev.w = Math.max(prev.w, w); prev.cls = Math.min(prev.cls, m.r.cls); continue; }
      if (J.some((j) => Math.abs(m.s - j.s) < 5 && j.sides.includes(m.side))) continue;
      J.push({ s: m.s, sides: [m.side], w, cls: m.r.cls });
    }
    this.junctions = J.filter((j) => !this.stationAt(j.s, 15));
  }
  // nearest real road edge (negative = on the road), within ~30 m, else 1e9
  roadDist(x, z) {
    let best = 1e9;
    for (const [a, b, r] of this.roadGrid.at(x, z)) {
      const abx = b.x - a.x, abz = b.z - a.z, l2 = abx * abx + abz * abz || 1;
      const t = clamp(((x - a.x) * abx + (z - a.z) * abz) / l2, 0, 1);
      const d = Math.hypot(x - a.x - abx * t, z - a.z - abz * t) - r.w / 2;
      if (d < best) best = d;
    }
    return best;
  }
  clampS(s) { return s < 0 ? 0 : s > this.N - 1 ? this.N - 1 : s; }
  // interpolated frame at chainage s
  frame(s, out) {
    s = this.clampS(s);
    const i = Math.min(this.N - 2, Math.floor(s)), f = s - i;
    out = out || {};
    out.x = this.X[i] + (this.X[i + 1] - this.X[i]) * f;
    out.z = this.Z[i] + (this.Z[i + 1] - this.Z[i]) * f;
    out.y = this.H[i] + (this.H[i + 1] - this.H[i]) * f;
    let tx = this.TX[i] + (this.TX[i + 1] - this.TX[i]) * f, tz = this.TZ[i] + (this.TZ[i + 1] - this.TZ[i]) * f;
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    out.tx = tx; out.tz = tz;
    out.rx = -tz; out.rz = tx; // right vector
    out.g = this.G[i];
    return out;
  }
  // world point at chainage s, lateral offset (right +), height y (absolute)
  point(s, lat, y, out) {
    const f = this.frame(s, _f);
    out = out || new THREE.Vector3();
    return out.set(f.x + f.rx * lat, y === undefined ? f.y : y, f.z + f.rz * lat);
  }
  heading(s) { const f = this.frame(s, _f); return Math.atan2(-f.tx, -f.tz); } // yaw so that -Z local points along track
  limAt(s) { return this.LIM[Math.round(this.clampS(s))]; }
  // distance to the nearest river/canal bank (negative = over water); exact within ~200 m, else 1e9
  riverDist(x, z) {
    let best = 1e9;
    for (const [a, b] of this.rGrid.at(x, z)) {
      const abx = b.x - a.x, abz = b.z - a.z, l2 = abx * abx + abz * abz || 1;
      const t = clamp(((x - a.x) * abx + (z - a.z) * abz) / l2, 0, 1);
      const d = Math.hypot(x - a.x - abx * t, z - a.z - abz * t) - (a.w + (b.w - a.w) * t) / 2;
      if (d < best) best = d;
    }
    return best;
  }
  inLake(x, z, pad = 0) {
    for (const l of this.lGrid.at(x, z)) {
      if (x < l.box[0] - pad || x > l.box[2] + pad || z < l.box[1] - pad || z > l.box[3] + pad) continue;
      if (inPoly(l.pts, x, z)) return true;
    }
    return false;
  }
  // nearest chainage and signed lateral offset (right +) of a world point within ~450 m of the line, else null
  locate(x, z) {
    let best = -1, bd = 1e18;
    for (const s of this.cGrid.at(x, z)) { const d = (this.X[s] - x) ** 2 + (this.Z[s] - z) ** 2; if (d < bd) { bd = d; best = s; } }
    if (best < 0) return null;
    for (let s = Math.max(0, best - 4); s <= Math.min(this.N - 1, best + 4); s++) { const d = (this.X[s] - x) ** 2 + (this.Z[s] - z) ** 2; if (d <= bd) { bd = d; best = s; } }
    const f = this.frame(best, _f);
    const dx = x - f.x, dz = z - f.z;
    const ds = dx * f.tx + dz * f.tz;
    return { s: best + ds, lat: dx * f.rx + dz * f.rz };
  }
  riverAt(s) { return this.RD[Math.round(this.clampS(s) / 10)]; }
  // structure type at chainage s: elevated viaduct, open cut (ramp below ground) or tunnel
  mode(s) { const h = this.H[Math.round(this.clampS(s))]; return h >= 1.2 ? 'via' : h >= -6.5 ? 'cut' : 'tunnel'; }
  underground(s) { return this.H[Math.round(this.clampS(s))] < -6.5; }
  roadAt(s) { return (!this.UR || this.UR[Math.round(this.clampS(s) / 10)] === 1) && this.riverAt(s) > 22 && !this.roadless.some(([a, b]) => s > a && s < b); }
  stationAt(s, margin = 0) {
    for (const st of this.allStations) if (s > st.p0 - margin && s < st.p1 + margin) return st;
    return null;
  }
  // nearest chainage to a world point (coarse+fine search around a hint)
  project(x, z, hint) {
    let best = 0, bd = 1e18;
    const a = hint !== undefined ? Math.max(0, hint - 600) : 0, b = hint !== undefined ? Math.min(this.N - 1, hint + 600) : this.N - 1;
    const step = hint !== undefined ? 2 : 10;
    for (let s = a; s <= b; s += step) { const d = (this.X[s] - x) ** 2 + (this.Z[s] - z) ** 2; if (d < bd) { bd = d; best = s; } }
    return best;
  }
}
const _f = {};
