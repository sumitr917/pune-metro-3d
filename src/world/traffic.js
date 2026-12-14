// Road traffic under the viaduct: instanced vehicles with lane car-following and junction signals.
import * as THREE from 'three';
import { Builder, mat, color } from '../core/geom.js';
import { rng, clamp } from '../core/util.js';
import { MED } from './city.js';
import { junctionsFor } from './city.js';
import { CHUNK } from './world.js';

const BLACK = color(0x111111), GLASS = color(0x1c262e), CHROME = color(0xb9bcbf), TYRE = color(0x161616), HEAD = color(0xfff6e0), TAIL = color(0xa01010), PLATE = color(0xf2f2f2);

function wheel(b, x, y, z, r, w) {
  const g = new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2);
  b.geom(g, mat(x, y, z), TYRE);
  b.geom(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.01, 10).rotateZ(Math.PI / 2), mat(x, y, z), color(0x8a8d90));
}
// beveled box (chamfered top edges) for car bodies
function bevelBox(sx, sy, sz, bev) {
  const shape = new THREE.Shape();
  const hx = sx / 2;
  shape.moveTo(-hx, 0); shape.lineTo(hx, 0); shape.lineTo(hx, sy - bev); shape.quadraticCurveTo(hx, sy, hx - bev, sy);
  shape.lineTo(-hx + bev, sy); shape.quadraticCurveTo(-hx, sy, -hx, sy - bev); shape.lineTo(-hx, 0);
  const g = new THREE.ExtrudeGeometry(shape, { depth: sz, bevelEnabled: true, bevelThickness: bev * 0.6, bevelSize: bev * 0.6, bevelSegments: 2, curveSegments: 3 });
  g.translate(0, 0, -sz / 2);
  return g;
}
function cabin(wb, wt, db, dt, h, rake = 0) {
  // tapered greenhouse; front (-z) raked
  const g = new THREE.BoxGeometry(1, 1, 1);
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const top = p.getY(k) > 0;
    let z = p.getZ(k) * (top ? dt : db);
    if (top) z += rake;
    p.setXYZ(k, p.getX(k) * (top ? wt : wb), top ? h : 0, z);
  }
  g.computeVertexNormals();
  return g;
}

function carModel(kind) {
  const body = new Builder(), det = new Builder();
  const L = kind === 'suv' ? 4.5 : kind === 'sedan' ? 4.4 : 3.8, W = kind === 'suv' ? 1.82 : 1.7;
  const H0 = kind === 'suv' ? 0.42 : 0.3, bodyH = kind === 'suv' ? 0.62 : 0.55;
  body.geom(bevelBox(W, bodyH, L - 0.3, 0.12), mat(0, H0, 0));
  const ch = kind === 'suv' ? 0.72 : 0.6;
  const cl = kind === 'sedan' ? 2.1 : kind === 'suv' ? 2.7 : 2.2;
  const cz = kind === 'sedan' ? 0.1 : 0.25;
  body.geom(cabin(W - 0.12, W - 0.34, cl, cl - 0.9, ch, 0.2), mat(0, H0 + bodyH + 0.02, cz));
  // glass panels slightly outside the greenhouse
  det.geom(cabin(W - 0.1, W - 0.32, cl - 0.08, cl - 0.98, ch - 0.12, 0.2), mat(0, H0 + bodyH + 0.06, cz), GLASS);
  // pillars hint: black strip at belt line
  det.box(mat(0, H0 + bodyH + 0.03, cz), W - 0.08, 0.04, cl + 0.02, BLACK);
  for (const s of [-1, 1]) {
    for (const z of [-L / 2 + 0.75, L / 2 - 0.7]) wheel(det, s * (W / 2 - 0.12), 0.31, z, 0.31, 0.2);
    det.box(mat(s * (W / 2 - 0.28), H0 + bodyH - 0.12, -L / 2 + 0.12), 0.38, 0.12, 0.08, HEAD);
    det.box(mat(s * (W / 2 - 0.22), H0 + bodyH - 0.1, L / 2 - 0.12), 0.3, 0.12, 0.08, TAIL);
    det.box(mat(s * (W / 2 + 0.05), H0 + bodyH + 0.12, -0.5 + cz), 0.1, 0.08, 0.16, BLACK); // mirrors
  }
  det.box(mat(0, H0 + 0.08, -L / 2 + 0.05), W - 0.1, 0.22, 0.12, color(0x2a2a2a)); // bumpers
  det.box(mat(0, H0 + 0.08, L / 2 - 0.05), W - 0.1, 0.22, 0.12, color(0x2a2a2a));
  det.box(mat(0, H0 + 0.22, L / 2 - 0.02), 0.5, 0.13, 0.02, PLATE);
  det.box(mat(0, H0 + 0.22, -L / 2 + 0.02), 0.5, 0.13, 0.02, PLATE);
  det.box(mat(0, H0 + bodyH - 0.15, -L / 2 + 0.06), 0.6, 0.12, 0.04, CHROME); // grille
  return { body: body.build(), det: det.build(), len: L };
}

function autoRickshaw() {
  const body = new Builder(), det = new Builder();
  // yellow canopy (body paint) + black lower body (detail)
  body.geom(cabin(1.3, 1.22, 2.0, 1.75, 0.08, 0.1), mat(0, 1.68, 0.15));
  for (const s of [-1, 1]) body.box(mat(s * 0.62, 1.32, 0.75), 0.04, 0.72, 0.9);
  body.box(mat(0, 1.32, 1.2), 1.24, 0.72, 0.04);
  det.geom(bevelBox(1.25, 0.55, 2.2, 0.12), mat(0, 0.3, 0.2), color(0x141414));
  det.geom(bevelBox(0.7, 0.75, 0.8, 0.2), mat(0, 0.3, -1.05), color(0x141414)); // front cowl
  det.box(mat(0, 1.25, -0.82, 0, 1, 1, 1, -0.2, 0), 1.0, 0.65, 0.03, GLASS); // windscreen
  det.box(mat(0, 0.85, 0.45), 1.1, 0.12, 0.55, color(0x3a2a20)); // rear seat
  det.box(mat(0, 0.95, 0.72), 1.1, 0.5, 0.1, color(0x3a2a20));
  det.box(mat(0, 0.98, -0.45), 0.35, 0.1, 0.35, color(0x2a2a2a)); // driver seat
  wheel(det, 0, 0.22, -1.25, 0.22, 0.12);
  for (const s of [-1, 1]) wheel(det, s * 0.58, 0.22, 0.75, 0.22, 0.13);
  det.box(mat(0, 0.98, -1.4), 0.18, 0.12, 0.08, HEAD);
  // driver
  det.box(mat(0, 1.25, -0.45), 0.36, 0.5, 0.24, color(0xe8e2d0)); // khaki/white uniform shirt
  det.geom(new THREE.SphereGeometry(0.1, 8, 6), mat(0, 1.6, -0.47), color(0x7b4a2e));
  return { body: body.build(), det: det.build(), len: 2.7 };
}
function twoWheeler(variant) {
  const body = new Builder(), det = new Builder();
  const R = rng(variant * 31 + 5);
  // scooter (Activa-like) or motorcycle
  if (variant % 2 === 0) {
    body.geom(bevelBox(0.5, 0.55, 1.1, 0.15), mat(0, 0.28, 0.2));
    body.box(mat(0, 0.65, -0.55, 0, 1, 1, 1, -0.3, 0), 0.42, 0.75, 0.12);
    det.box(mat(0, 0.86, 0.25), 0.36, 0.1, 0.7, BLACK);
  } else {
    body.geom(bevelBox(0.35, 0.3, 0.55, 0.1), mat(0, 0.72, -0.15)); // tank
    det.box(mat(0, 0.5, 0.0), 0.25, 0.3, 0.9, color(0x2b2b2b)); // engine
    det.box(mat(0, 0.86, 0.35), 0.3, 0.1, 0.6, BLACK);
  }
  wheel(det, 0, 0.28, -0.68, 0.28, 0.1); wheel(det, 0, 0.28, 0.66, 0.28, 0.12);
  det.box(mat(0, 1.08, -0.7), 0.62, 0.04, 0.04, CHROME); // handlebar
  det.box(mat(0, 0.9, -0.82), 0.15, 0.12, 0.06, HEAD);
  // rider (+ pillion sometimes) with helmet / dupatta-scarf
  const shirt = color([0xffffff, 0x2c3e50, 0x1f6fb2, 0xc0392b, 0x16a085, 0xe84393, 0x7f8c8d][variant % 7]);
  const riders = variant >= 3 ? 2 : 1;
  for (let k = 0; k < riders; k++) {
    const z = 0.1 + k * 0.42;
    det.box(mat(0, 1.25, z, 0, 1, 1, 1, 0.15, 0), 0.38, 0.55, 0.24, k ? color(0xc2185b) : shirt);
    det.geom(new THREE.SphereGeometry(0.12, 8, 6), mat(0, 1.66, z - 0.03), k ? color(0x111111) : R() < 0.7 ? color([0x1a1a1a, 0xd9d9d9, 0xb71c1c, 0x0d47a1][variant % 4]) : color(0x7b4a2e));
    for (const s of [-1, 1]) {
      det.box(mat(s * 0.15, 0.85, z - 0.2, 0, 1, 1, 1, -0.9, 0), 0.12, 0.5, 0.13, color(0x1c2833));
      det.box(mat(s * 0.22, 1.25, z - 0.32, 0, 1, 1, 1, -1.0, 0), 0.08, 0.45, 0.08, shirt);
    }
  }
  return { body: body.build(), det: det.build(), len: 1.9 };
}
function bus() {
  const body = new Builder(), det = new Builder();
  const L = 11.8, W = 2.55;
  body.geom(bevelBox(W, 2.6, L - 0.2, 0.12), mat(0, 0.45, 0));
  // window band + windscreen + destination board
  for (const s of [-1, 1]) det.box(mat(s * (W / 2 + 0.01), 2.15, 0.3), 0.02, 0.95, L - 2.2, GLASS);
  det.box(mat(0, 2.0, -L / 2 - 0.03), W - 0.2, 1.25, 0.03, GLASS);
  det.box(mat(0, 2.85, -L / 2 - 0.04), W - 0.5, 0.26, 0.03, color(0xff9f1a));
  det.box(mat(0, 1.0, -L / 2 - 0.04), W - 0.2, 0.06, 0.03, color(0xf0e6c8));
  for (const s of [-1, 1]) {
    for (const z of [-L / 2 + 2.3, L / 2 - 2.8]) wheel(det, s * (W / 2 - 0.2), 0.5, z, 0.5, 0.32);
    det.box(mat(s * 0.9, 0.85, -L / 2 - 0.03), 0.3, 0.15, 0.04, HEAD);
    det.box(mat(s * 0.95, 0.85, L / 2 + 0.03), 0.2, 0.25, 0.04, TAIL);
    det.box(mat(s * (W / 2 + 0.01), 1.35, 0.0), 0.02, 0.18, L - 0.6, color(0xf0e6c8)); // cream band
  }
  det.box(mat(W / 2 + 0.015, 1.65, -L / 2 + 1.8), 0.02, 2.0, 1.0, color(0x222222)); // door (left-hand traffic -> door on left... placed on +x, mirrored by heading)
  return { body: body.build(), det: det.build(), len: L };
}
function tempo() {
  const body = new Builder(), det = new Builder();
  body.box(mat(0, 1.5, 0.9), 2.0, 1.6, 3.4); // cargo box (painted)
  det.geom(bevelBox(1.85, 1.3, 1.6, 0.2), mat(0, 0.55, -1.75), color(0xe8e4dc)); // cab
  det.box(mat(0, 1.4, -2.56), 1.6, 0.6, 0.03, GLASS);
  det.box(mat(0, 0.55, 0.3), 1.7, 0.15, 5.4, color(0x222222));
  for (const s of [-1, 1]) { wheel(det, s * 0.8, 0.38, -1.75, 0.38, 0.25); wheel(det, s * 0.8, 0.38, 1.6, 0.38, 0.3); }
  return { body: body.build(), det: det.build(), len: 5.6 };
}

const CAR_COLORS = [0xf5f5f5, 0xf5f5f5, 0xf5f5f5, 0xc0c4c8, 0xc0c4c8, 0x9aa0a6, 0x1a1a1a, 0x8b1a1a, 0x1e3a6e, 0x5a5f66, 0xb0a48a, 0x2e5e3e, 0xd96a1a];

export class Traffic {
  constructor(scene, route, quality) {
    this.route = route;
    this.R = rng(777);
    const types = [
      { k: 'hatch', m: carModel('hatch'), w: 22, v: [9, 14] },
      { k: 'sedan', m: carModel('sedan'), w: 10, v: [9, 15] },
      { k: 'suv', m: carModel('suv'), w: 10, v: [9, 14] },
      { k: 'auto', m: autoRickshaw(), w: 18, v: [7, 11], col: [0xf4c20d] },
      { k: 'bus', m: bus(), w: 4, v: [6, 10], col: [0x8f1d21, 0x1f6a3a] },
      { k: 'tempo', m: tempo(), w: 4, v: [6, 10], col: [0x1f5fa8, 0xe8e2d4, 0x2e7d32] },
    ];
    for (let v = 0; v < 6; v++) types.push({ k: 'bike' + v, m: twoWheeler(v), w: 7, v: [8, 15], bike: true, col: [0xb71c1c, 0x111111, 0xe0e0e0, 0x1565c0, 0x6d6d6d, 0x8e24aa] });
    this.types = types;
    const n = Math.floor(260 * quality.traffic);
    const bodyMat = new THREE.MeshPhysicalMaterial({ roughness: 0.32, metalness: 0.45, clearcoat: 0.7, clearcoatRoughness: 0.15 });
    const detMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 });
    const totW = types.reduce((a, t) => a + t.w, 0);
    for (const t of types) {
      t.cap = Math.max(4, Math.ceil((n * t.w) / totW * 1.3));
      t.body = new THREE.InstancedMesh(t.m.body, bodyMat, t.cap);
      t.det = new THREE.InstancedMesh(t.m.det, detMat, t.cap);
      for (const im of [t.body, t.det]) { im.castShadow = true; im.receiveShadow = true; im.count = 0; im.frustumCulled = false; scene.add(im); }
    }
    // junction signals for the whole line
    this.junctions = [];
    for (let i = 0; i * CHUNK < route.N; i++) for (const j of junctionsFor(route, i, i * CHUNK, Math.min(route.N - 1, (i + 1) * CHUNK))) this.junctions.push(j);
    this.vehicles = [];
    this.n = n;
    this.time = 0;
    this.tmp = new THREE.Object3D();
    this.c = new THREE.Color();
  }
  laneLat(dir, lane) { return (dir > 0 ? -1 : 1) * (MED + 1.75 + lane * 3.5); }
  pickType() { const R = this.R; return R.weighted(this.types.map((t) => [t, t.w])); }
  spawn(s, dir, lane) {
    const R = this.R, t = this.pickType();
    if ((t.k === 'bus' || t.k === 'tempo') && lane === 2) lane = 1;
    const v = {
      t, s, dir, lane, lat: this.laneLat(dir, lane) + (t.bike ? (R() - 0.5) * 2.2 : (R() - 0.5) * 0.4),
      vmax: R.range(t.v[0], t.v[1]), v: 0, color: R.pick(t.col || CAR_COLORS), wob: R() * 6,
    };
    v.v = v.vmax * 0.7;
    this.vehicles.push(v);
    return v;
  }
  signalRed(j, t) { return ((t + j.s * 0.37) % 70) < 28; }
  update(dt, camS) {
    const r = this.route, R = this.R;
    this.time += dt;
    const lo = camS - 650, hi = camS + 900;
    const roadAt = (s) => s > 5 && s < r.N - 5 && r.roadAt(s);
    // initial fill / top-up
    while (this.vehicles.length < this.n) {
      const s = R.range(lo, hi);
      if (!roadAt(s)) { if (R() < 0.02) break; continue; }
      this.spawn(s, R() < 0.5 ? 1 : -1, R.int(0, 2));
    }
    // per lane car following
    const lanes = new Map();
    for (const v of this.vehicles) {
      const key = v.dir * 10 + v.lane;
      if (!lanes.has(key)) lanes.set(key, []);
      lanes.get(key).push(v);
    }
    for (const [, L] of lanes) {
      L.sort((a, b) => (b.s - a.s) * a.dir); // leader first in travel direction
      for (let i = 0; i < L.length; i++) {
        const v = L[i], lead = L[i - 1];
        let target = v.vmax;
        if (lead) {
          const gap = (lead.s - v.s) * v.dir - (lead.t.m.len + v.t.m.len) / 2;
          const safe = 1.8 + v.v * 1.1;
          if (!v.t.bike || gap < 2) target = Math.min(target, Math.max(0, (gap - 1.5) / Math.max(safe, 0.1)) * v.vmax);
        }
        // red signals: stop before the zebra crossing
        for (const j of this.junctions) {
          const stopS = j.s - v.dir * (j.w / 2 + 7);
          const d = (stopS - v.s) * v.dir;
          if (d > 0 && d < 60 && this.signalRed(j, this.time)) target = Math.min(target, Math.max(0, (d - 2) * 0.35));
        }
        const acc = target > v.v ? 1.6 : -4.5;
        v.v = clamp(v.v + clamp(target - v.v, -4.5 * dt, 1.6 * dt) * (acc > 0 ? 1 : 1), 0, v.vmax);
        v.s += v.v * v.dir * dt;
      }
    }
    // recycle vehicles leaving the window or entering a river gap
    for (const v of this.vehicles) {
      if (v.s < lo || v.s > hi || !roadAt(v.s)) {
        const ns = v.dir > 0 ? lo + R() * 60 : hi - R() * 60;
        if (roadAt(ns)) { v.s = ns; v.v = v.vmax * 0.8; }
        else v.s = R.range(lo, hi);
      }
    }
    // write instances
    for (const t of this.types) t.used = 0;
    const tmp = this.tmp, f = {};
    for (const v of this.vehicles) {
      const t = v.t;
      if (t.used >= t.cap || !roadAt(v.s)) continue;
      r.frame(v.s, f);
      const lat = v.lat + (t.bike ? Math.sin(this.time * 0.6 + v.wob) * 0.4 : 0);
      tmp.position.set(f.x + f.rx * lat, 0.0, f.z + f.rz * lat);
      tmp.rotation.set(0, Math.atan2(-f.tx, -f.tz) + (v.dir > 0 ? 0 : Math.PI) + (t.bike ? Math.cos(this.time * 0.6 + v.wob) * 0.04 : 0), t.bike ? Math.sin(this.time * 0.6 + v.wob) * 0.05 : 0);
      tmp.updateMatrix();
      const i = t.used++;
      t.body.setMatrixAt(i, tmp.matrix); t.det.setMatrixAt(i, tmp.matrix);
      t.body.setColorAt(i, this.c.set(v.color));
    }
    for (const t of this.types) {
      t.body.count = t.det.count = t.used;
      t.body.instanceMatrix.needsUpdate = t.det.instanceMatrix.needsUpdate = true;
      if (t.body.instanceColor) t.body.instanceColor.needsUpdate = true;
    }
  }
}
