// Landmarks along the lines, placed on their real OpenStreetMap footprints (position, size, orientation).
// Simplified but recognisable models: fort walls and bastions, palace arcades, stadium bowl, stone heritage blocks
// with towers, the Mandai's octagon, Nagara temple spires.
import * as THREE from 'three';
import { mat, color } from '../core/geom.js';
import { cyl } from './shapes.js';

const STONE = 0x7b6f63, BASALT = 0x5f5a55, CREAM = 0xe9dcc0, WHITE = 0xf1ede4;

// local frame of a footprint: x along w, z along d, y up
const frameOf = (l) => mat(l.x, 0, l.z, l.yaw);
const at = (M, ...a) => mat(...a).premultiply(M);

function spire(B, M, x, y, z, r, h, col, tiers = 6) { // curved Nagara shikhara of stacked, tapering ribbed tiers
  for (let k = 0; k < tiers; k++) {
    const t0 = k / tiers, t1 = (k + 1) / tiers;
    const r0 = r * (1 - Math.pow(t0, 1.6) * 0.82), r1 = r * (1 - Math.pow(t1, 1.6) * 0.82);
    const g = new THREE.CylinderGeometry(r1, r0, h / tiers, 8, 1);
    B.get('concrete').geom(g, at(M, x, y + h * (t0 + t1) / 2, z, Math.PI / 8), color(col));
    B.get('concrete').geom(new THREE.CylinderGeometry(r0 * 1.04, r0 * 1.04, 0.18, 8), at(M, x, y + h * t0, z, Math.PI / 8), color(col).multiplyScalar(0.85));
  }
  B.get('concrete').geom(new THREE.SphereGeometry(r * 0.24, 10, 6), at(M, x, y + h + r * 0.12, z), color(col)); // amalaka
  B.get('metal').geom(new THREE.ConeGeometry(r * 0.08, r * 0.5, 8), at(M, x, y + h + r * 0.5, z), color(0xc9a23a)); // kalash
}

function fort(B, l) { // Shaniwar Wada: tall stone walls with round bastions, the Delhi Gate on the north face
  const M = frameOf(l);
  const W = l.w * 0.9, D = l.d * 0.9, H = 11, T = 3;
  const wall = B.get('fac_old');
  for (const [cx, cz, len, rot] of [[0, -D / 2, W, 0], [0, D / 2, W, 0], [-W / 2, 0, D, 1], [W / 2, 0, D, 1]]) {
    wall.box(at(M, cx, H / 2, cz, rot ? Math.PI / 2 : 0), len, H, T, color(STONE));
    // crenellations
    for (let u = -len / 2 + 1; u < len / 2; u += 2.2) B.get('concrete').box(at(M, cx + (rot ? 0 : u), H + 0.5, cz + (rot ? u : 0)), rot ? T : 1.1, 1, rot ? 1.1 : T, color(STONE));
  }
  // bastions: corners + every ~35 m
  const bast = (x, z) => {
    B.get('fac_old').geom(cyl(4.6, H + 2.5, 16), at(M, x, 0, z), color(STONE));
    B.get('concrete').geom(cyl(4.9, 0.6, 16), at(M, x, H + 2.5, z), color(STONE).multiplyScalar(0.9));
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bast(sx * W / 2, sz * D / 2);
  for (let u = -W / 2 + 35; u < W / 2 - 20; u += 35) { bast(u, -D / 2); bast(u, D / 2); }
  for (let u = -D / 2 + 35; u < D / 2 - 20; u += 35) { bast(-W / 2, u); bast(W / 2, u); }
  // Delhi Gate: tall gateway block with a dark arched opening and a timber door
  const gx = W * 0.1, gz = -D / 2 - 1;
  B.get('fac_old').box(at(M, gx, 9, gz), 16, 18, 6, color(STONE));
  B.get('concrete').box(at(M, gx, 4.5, gz - 3.02), 5, 9, 0.1, color(0x3a2a1c));
  for (const s of [-1, 1]) bast(gx + s * 10, gz);
  // inside: lawn, plinths of the lost palace
  B.get('median').box(at(M, 0, 0.02, 0), W - 2 * T, 0.04, D - 2 * T, color(0xa9bd84));
  for (let k = 0; k < 6; k++) B.get('fac_old').box(at(M, -W / 4 + (k % 3) * W / 4, 0.5, -D / 5 + Math.floor(k / 3) * D / 3), 18, 1, 12, color(STONE));
}

function palace(B, l) { // Aga Khan Palace: two-storey arcaded palace, central block with a dome, lawns
  const M = frameOf(l);
  const W = l.w, D = Math.max(16, l.d), H = 11;
  B.get('fac_old').box(at(M, 0, H / 2, 0), W - 4, H, D - 6, color(CREAM));
  // arcades on both long faces, two storeys
  for (const sz of [-1, 1]) for (let fl = 0; fl < 2; fl++) {
    const y0 = fl * 5.5;
    B.get('concrete').box(at(M, 0, y0 + 5.2, sz * (D / 2 - 0.4)), W, 0.6, 0.8, color(WHITE));
    for (let u = -W / 2 + 1; u <= W / 2 - 1; u += 3.4) B.get('concrete').box(at(M, u, y0 + 2.5, sz * (D / 2 - 0.5)), 0.7, 5, 0.7, color(WHITE));
    B.get('concrete').box(at(M, 0, y0 + 2.4, sz * (D / 2 - 3.1)), W - 4.2, 4.8, 0.1, color(0x6d655a));
  }
  B.get('concrete').box(at(M, 0, H + 0.6, 0), W, 1.2, D, color(WHITE)); // parapet band
  // central block + dome
  B.get('fac_old').box(at(M, 0, 8, 0), 16, 16, D + 1, color(CREAM));
  B.get('concrete').geom(new THREE.SphereGeometry(5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), at(M, 0, 16, 0), color(WHITE));
  B.get('metal').geom(new THREE.ConeGeometry(0.4, 2.2, 8), at(M, 0, 21.6, 0), color(0xc9a23a));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { // corner chhatris
    B.get('concrete').geom(cyl(1.4, 2.2, 10), at(M, sx * (W / 2 - 2), H + 1.2, sz * (D / 2 - 2)), color(WHITE));
    B.get('concrete').geom(new THREE.SphereGeometry(1.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), at(M, sx * (W / 2 - 2), H + 3.4, sz * (D / 2 - 2)), color(WHITE));
  }
  B.get('median').box(at(M, 0, 0.02, D / 2 + 40), W + 60, 0.04, 70, color(0xa3c07a)); // front lawn
}

function stadium(B, l) { // Balewadi athletics stadium: oval bowl, terraces, main-stand roof, floodlight masts
  const M = frameOf(l);
  const A = l.w / 2, Bz = l.d / 2, N = 48;
  const ring = (k, s) => { const t = (k / N) * Math.PI * 2; return [Math.cos(t) * A * s, Math.sin(t) * Bz * s]; };
  // outer wall
  for (let k = 0; k < N; k++) {
    const [x0, z0] = ring(k, 1), [x1, z1] = ring(k + 1, 1);
    const len = Math.hypot(x1 - x0, z1 - z0);
    B.get('concrete').box(at(M, (x0 + x1) / 2, 8, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0)), len + 0.3, 16, 1, color(0xe4e0d8));
    if (k % 2 === 0) B.get('concrete').box(at(M, x0 * 1.01, 8, z0 * 1.01, -Math.atan2(z1 - z0, x1 - x0)), 1.2, 16.4, 1.6, color(0xc9c4ba)); // pilasters
    // terraces stepping down inside
    for (let r = 0; r < 6; r++) {
      const s0 = 0.97 - r * 0.045;
      const [a0, b0] = ring(k, s0), [a1, b1] = ring(k + 1, s0);
      B.get('concrete').box(at(M, (a0 + a1) / 2, 14 - r * 2.3, (b0 + b1) / 2, -Math.atan2(b1 - b0, a1 - a0)), Math.hypot(a1 - a0, b1 - b0) + 0.4, 0.5, A * 0.045 * 1.1, color(r % 2 ? 0xb9b4aa : 0xc7c2b8));
    }
  }
  // field: grass + red athletics track
  B.get('median').geom(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(A * 0.7, 1, Bz * 0.66), at(M, 0, 0.05, 0), color(0x7fae55));
  B.get('ground').geom(new THREE.RingGeometry(1, 1.17, 48).rotateX(-Math.PI / 2).scale(A * 0.7, 1, Bz * 0.66), at(M, 0, 0.06, 0), color(0xb85a3c));
  // main stand roof (cantilever) on the -z side
  B.get('metalroof').box(at(M, 0, 21, -Bz * 0.88, 0, 1, 1, 1, 0.12), A * 0.9, 0.5, Bz * 0.3, color(0xe8e8e8));
  for (let u = -A * 0.4; u <= A * 0.4; u += A * 0.2) B.get('metal').box(at(M, u, 18, -Bz * 0.98), 0.8, 36, 0.8, color(0xd0d0d0));
  // floodlight masts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    B.get('metal').geom(cyl(0.6, 42, 8), at(M, sx * A * 0.82, 0, sz * Bz * 0.82), color(0xbfc3c7));
    B.get('metal').box(at(M, sx * A * 0.82, 43, sz * Bz * 0.82), 6, 3.5, 1, color(0x5a5e62));
  }
}

function heritage(B, l, col) { // stone heritage block (COEP, University, Court): pitched roof, gables, an optional tower
  const M = frameOf(l);
  const W = l.w, D = l.d, H = l.h || 14;
  B.get('fac_old').box(at(M, 0, H / 2, 0), W, H, D, color(col));
  B.get('concrete').box(at(M, 0, 1, 0), W + 0.8, 2, D + 0.8, color(col).multiplyScalar(0.8)); // plinth
  // hipped roof (dark tiles)
  const rh = Math.min(W, D) * 0.28;
  const g = new THREE.ConeGeometry(1, 1, 4, 1).rotateY(Math.PI / 4).scale(W * 0.72, rh, D * 0.72);
  B.get('tiles').geom(g, at(M, 0, H + rh / 2, 0), color(0x8a8f96));
  // string courses
  for (let y = 4; y < H; y += 4.5) B.get('concrete').box(at(M, 0, y, 0), W + 0.3, 0.3, D + 0.3, color(col).multiplyScalar(1.15));
  if (l.tower) { // central tower with a pyramidal spire on the long side that faces out
    const long = W >= D;
    const tx = long ? 0 : W / 2, tz = long ? D / 2 : 0;
    B.get('fac_old').box(at(M, tx, (H + 12) / 2, tz), 7, H + 12, 7, color(col));
    B.get('tiles').geom(new THREE.ConeGeometry(5.2, 9, 4).rotateY(Math.PI / 4), at(M, tx, H + 16.5, tz), color(0x7b8088));
    B.get('concrete').geom(new THREE.CylinderGeometry(1.3, 1.3, 0.2, 16).rotateX(Math.PI / 2), at(M, tx, H + 8, tz + (long ? 3.55 : 0)), color(0xf2f0e8)); // clock face
    for (const s of [-1, 1]) B.get('fac_old').box(at(M, long ? s * W / 2 : tx, H / 2 + 2, long ? D / 2 : s * D / 2), 4, H + 4, 4, color(col)); // end turrets
  }
}

function railway(B, l) { // Pune Junction: long two-storey station building, clock tower, platform canopies behind
  heritage(B, Object.assign({}, l, { h: l.h || 11 }), 0xd8c49a);
  const M = frameOf(l);
  const long = l.w >= l.d, L = long ? l.w : l.d;
  for (let k = 1; k <= 4; k++) B.get('metalroof').box(at(M, long ? 0 : -(l.w / 2 + k * 14), 5, long ? -(l.d / 2 + k * 14) : 0), long ? L * 1.6 : 8, 0.3, long ? 8 : L * 1.6, color(0xb9bfc4));
}

function civic(B, l) { // modern civic building: concrete & glass block with a flag mast
  const M = frameOf(l);
  const H = l.h || 20;
  B.get('fac_apt2').box(at(M, 0, H / 2, 0), l.w, H, l.d, color(0xf0ece2));
  B.get('glass').box(at(M, 0, H / 2, l.d / 2 + 0.05), l.w * 0.4, H * 0.85, 0.1, color(0x9fb6c4));
  B.get('metal').geom(cyl(0.12, 12, 6), at(M, 0, H, 0), color(0xd0d0d0));
  B.get('paint').box(at(M, 1.1, H + 11, 0), 2.2, 1.4, 0.05, color(0xff9933));
}

function mandai(B, l) { // Mahatma Phule Mandai: octagonal market hall, central tower with a pointed roof
  const M = frameOf(l);
  const R = Math.min(l.w, l.d) * 0.42, H = 9;
  B.get('fac_old').geom(new THREE.CylinderGeometry(R, R, H, 8).translate(0, H / 2, 0), at(M, 0, 0, 0, Math.PI / 8), color(0x8c7f72));
  B.get('tiles').geom(new THREE.ConeGeometry(R * 1.04, R * 0.35, 8).translate(0, R * 0.175, 0), at(M, 0, H, 0, Math.PI / 8), color(0x9a6a50));
  B.get('fac_old').geom(new THREE.CylinderGeometry(4, 4, 20, 8).translate(0, 10, 0), at(M, 0, H, 0, Math.PI / 8), color(0x8c7f72));
  B.get('tiles').geom(new THREE.ConeGeometry(4.6, 8, 8).translate(0, 4, 0), at(M, 0, H + 20, 0, Math.PI / 8), color(0x7f8288));
}

function temple(B, l) { // Nagara temple: plinth, mandapa hall, curved spire, compound wall
  const M = frameOf(l);
  const s = Math.min(l.w, l.d);
  const dark = l.name.startsWith('Omkareshwar'); // black basalt temple; Dagdusheth is white & gold
  const col = dark ? BASALT : WHITE;
  B.get('concrete').box(at(M, 0, 0.6, 0), s * 0.7, 1.2, s * 0.9, color(col));
  B.get('fac_old').box(at(M, 0, 3.4, s * 0.15), s * 0.45, 4.4, s * 0.4, color(col));
  spire(B, M, 0, 1.2, -s * 0.18, s * 0.2, s * (dark ? 0.75 : 0.6), dark ? BASALT : 0xe9d9a8);
  if (l.w > 30) for (const [cx, cz, len, r] of [[0, -l.d / 2, l.w, 0], [0, l.d / 2, l.w, 0], [-l.w / 2, 0, l.d, 1], [l.w / 2, 0, l.d, 1]]) B.get('fac_old').box(at(M, cx, 1.5, cz, r ? Math.PI / 2 : 0), len, 3, 0.6, color(STONE));
}

export function buildLandmarks(B, list) {
  for (const l of list) {
    switch (l.kind) {
      case 'fort': fort(B, l); break;
      case 'palace': palace(B, l); break;
      case 'stadium': stadium(B, l); break;
      case 'heritage': heritage(B, l, l.name.startsWith('SPPU') ? 0x8d8170 : BASALT + 0x0c0a08); break;
      case 'railway': railway(B, l); break;
      case 'civic': civic(B, l); break;
      case 'mandai': mandai(B, l); break;
      case 'temple': temple(B, l); break;
    }
  }
}
