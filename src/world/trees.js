// Trees built from a trunk + many leaf cards with "volumetric" (outward) normals for soft canopy lighting.
// Species common on Pune roads: rain tree / banyan-like (wide), gulmohar (flame flowers), false ashoka (columnar), coconut palm.
import * as THREE from 'three';
import { mat, color, between } from '../core/geom.js';
import { cone } from './shapes.js';

const CELLS = { rain: [0, 0.5, 0.5, 1], gulmohar: [0.5, 0.5, 1, 1], ashoka: [0, 0, 0.5, 0.5], palm: [0.5, 0, 1, 0.5] };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();

// one leaf card: centre p, size, random orientation, normals pointing away from crown centre c
function card(b, p, size, R, cell, crown, tint, droop = 0) {
  const ang = R() * Math.PI * 2, tilt = (R() - 0.5) * 1.2 + droop;
  const ux = Math.cos(ang), uz = Math.sin(ang);
  const vx = -Math.sin(ang) * Math.sin(tilt), vy = Math.cos(tilt), vz = Math.cos(ang) * Math.sin(tilt);
  const h = size / 2;
  const corners = [[-h, -h], [h, -h], [h, h], [-h, h]];
  const uvs = [[cell[0], cell[1]], [cell[2], cell[1]], [cell[2], cell[3]], [cell[0], cell[3]]];
  const base = b.vc;
  for (let k = 0; k < 4; k++) {
    const [cu, cv] = corners[k];
    const x = p.x + ux * cu + vx * cv, y = p.y + vy * cv, z = p.z + uz * cu + vz * cv;
    _n.set(x - crown.x, (y - crown.y) * 1.3 + 0.6, z - crown.z).normalize();
    b.vert(x, y, z, _n.x, _n.y, _n.z, uvs[k][0], uvs[k][1], tint);
  }
  b.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

export function tree(batch, x, z, kind, scale, R, quality, y0 = 0) {
  const bark = batch.get('bark'), leaves = batch.get('leaves');
  const cell = CELLS[kind];
  const tint = color(0xffffff).multiplyScalar(0.8 + R() * 0.35);
  tint.r *= 0.92 + R() * 0.16;
  const lod = quality === 'low' ? 0.55 : 1;
  if (kind === 'palm') {
    const h = (8 + R() * 6) * scale;
    const lean = (R() - 0.5) * 0.25, la = R() * 6.28;
    const top = new THREE.Vector3(x + Math.cos(la) * lean * h, y0 + h, z + Math.sin(la) * lean * h);
    between(new THREE.Vector3(x, y0, z), top, 0.2 * scale, bark, 7, color(0xbfb3a0));
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2 + R() * 0.3;
      const p = new THREE.Vector3(top.x + Math.cos(a) * 2.2 * scale, top.y - 0.6 * scale, top.z + Math.sin(a) * 2.2 * scale);
      card(leaves, p, 4.5 * scale, () => (a / (Math.PI * 2)) % 1, cell, top, tint, 0.9);
    }
    return;
  }
  if (kind === 'ashoka') {
    const h = (9 + R() * 5) * scale;
    bark.geom(cone(0.18 * scale, 0.08 * scale, h * 0.9, 6), mat(x, y0, z));
    const crown = new THREE.Vector3(x, y0 + h * 0.55, z);
    const n = Math.floor(26 * lod);
    for (let k = 0; k < n; k++) {
      const t = R();
      const yy = y0 + 1.2 * scale + t * (h - 1.2 * scale);
      const rad = (1.0 + Math.sin(t * Math.PI) * 0.9) * scale;
      const a = R() * 6.28;
      card(leaves, new THREE.Vector3(x + Math.cos(a) * rad * 0.6, yy, z + Math.sin(a) * rad * 0.6), 2.4 * scale, R, cell, new THREE.Vector3(x, yy, z), tint, 0);
    }
    void crown;
    return;
  }
  // broad canopy trees (rain tree / gulmohar / neem / banyan-ish)
  const h = (7 + R() * 6) * scale;
  const trunkH = h * (kind === 'gulmohar' ? 0.42 : 0.5);
  const tr = (0.22 + R() * 0.15) * scale;
  bark.geom(cone(tr, tr * 0.7, trunkH, 7), mat(x, y0, z, R() * 6));
  const crown = new THREE.Vector3(x, y0 + trunkH + (h - trunkH) * 0.45, z);
  const rx = (kind === 'gulmohar' ? 5.5 : 4.5) * scale * (0.8 + R() * 0.4), ry = (h - trunkH) * 0.55;
  // main branches
  for (let k = 0; k < 4; k++) {
    const a = R() * 6.28;
    _a.set(x, y0 + trunkH * 0.95, z);
    _b.set(x + Math.cos(a) * rx * 0.6, crown.y + ry * 0.2, z + Math.sin(a) * rx * 0.6);
    between(_a, _b, tr * 0.45, bark, 5);
  }
  const n = Math.floor((kind === 'gulmohar' ? 34 : 40) * lod * Math.min(1.6, scale));
  for (let k = 0; k < n; k++) {
    // points biased to the outer shell of an ellipsoid
    let px, py, pz, d;
    do { px = R() * 2 - 1; py = R() * 2 - 1; pz = R() * 2 - 1; d = px * px + py * py + pz * pz; } while (d > 1 || d < 0.25);
    _c.set(crown.x + px * rx, crown.y + py * ry, crown.z + pz * rx);
    card(leaves, _c, (2.6 + R() * 1.6) * scale, R, cell, crown, tint, 0);
  }
}

export function pickTree(R, district) {
  if (district === 'it' || district === 'highrise') return R.weighted([['rain', 3], ['ashoka', 4], ['palm', 2], ['gulmohar', 2]]);
  if (district === 'park' || district === 'campus') return R.weighted([['rain', 6], ['gulmohar', 3], ['ashoka', 2], ['palm', 1]]);
  return R.weighted([['rain', 5], ['gulmohar', 3], ['ashoka', 3], ['palm', 1]]);
}
