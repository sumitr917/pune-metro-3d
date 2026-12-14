// Geometry batching: everything static is merged per material into a few big meshes (low draw-call count).
// Convention: UVs are in METRES; textures set .repeat = 1/size so tiling is physically consistent.
import * as THREE from 'three';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();
const _c = new THREE.Color();

export class Builder {
  constructor() {
    this.p = []; this.n = []; this.u = []; this.c = []; this.i = [];
    this.vc = 0;
  }
  get empty() { return this.vc === 0; }
  // generic vertex push
  vert(x, y, z, nx, ny, nz, u, v, col) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v);
    if (col) this.c.push(col.r, col.g, col.b); else this.c.push(1, 1, 1);
    return this.vc++;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  // quad from 4 points (counter-clockwise when seen from front), uv rect in metres
  quad(p0, p1, p2, p3, uv, col) {
    const ax = p1.x - p0.x, ay = p1.y - p0.y, az = p1.z - p0.z;
    const bx = p3.x - p0.x, by = p3.y - p0.y, bz = p3.z - p0.z;
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    uv = uv || [0, 0, 1, 1];
    const a = this.vert(p0.x, p0.y, p0.z, nx, ny, nz, uv[0], uv[1], col);
    const b = this.vert(p1.x, p1.y, p1.z, nx, ny, nz, uv[2], uv[1], col);
    const c = this.vert(p2.x, p2.y, p2.z, nx, ny, nz, uv[2], uv[3], col);
    const d = this.vert(p3.x, p3.y, p3.z, nx, ny, nz, uv[0], uv[3], col);
    this.i.push(a, b, c, a, c, d);
  }
  // append any three.js geometry through a matrix. uvScale multiplies source UVs.
  geom(g, m, col, uvScale = 1, uvOff) {
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, gc = g.attributes.color;
    _m3.getNormalMatrix(m);
    const base = this.vc;
    for (let k = 0; k < pos.count; k++) {
      _v.fromBufferAttribute(pos, k).applyMatrix4(m);
      _n.fromBufferAttribute(nor, k).applyMatrix3(_m3).normalize();
      let uu = uv ? uv.getX(k) * uvScale : 0, vv = uv ? uv.getY(k) * uvScale : 0;
      if (uvOff) { uu += uvOff[0]; vv += uvOff[1]; }
      this.p.push(_v.x, _v.y, _v.z); this.n.push(_n.x, _n.y, _n.z); this.u.push(uu, vv);
      if (gc) {
        const r = gc.getX(k), gg = gc.getY(k), b = gc.getZ(k);
        if (col) this.c.push(r * col.r, gg * col.g, b * col.b); else this.c.push(r, gg, b);
      } else if (col) this.c.push(col.r, col.g, col.b);
      else this.c.push(1, 1, 1);
      this.vc++;
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(base + g.index.getX(k));
    else for (let k = 0; k < pos.count; k++) this.i.push(base + k);
  }
  // axis box with metre UVs on every face. m = placement matrix (box centred at origin, size sx,sy,sz)
  box(m, sx, sy, sz, col, opts) {
    const g = boxGeom(sx, sy, sz, opts);
    this.geom(g, m, col);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.vc > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// cache of unit box geometries with metre UVs
const boxCache = new Map();
export function boxGeom(sx, sy, sz, opts) {
  const key = opts ? null : `${sx.toFixed(3)}|${sy.toFixed(3)}|${sz.toFixed(3)}`;
  if (key && boxCache.has(key)) return boxCache.get(key);
  const g = new THREE.BoxGeometry(sx, sy, sz);
  // rewrite uvs to metres: each face gets (width, height) of that face
  const uv = g.attributes.uv, n = g.attributes.normal, p = g.attributes.position;
  const vOff = opts && opts.vOff !== undefined ? opts.vOff : sy / 2; // so that v=0 at bottom of the box
  for (let k = 0; k < uv.count; k++) {
    const nx = Math.abs(n.getX(k)), ny = Math.abs(n.getY(k));
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    let u, v;
    if (ny > 0.5) { u = x; v = z; }
    else if (nx > 0.5) { u = z * -Math.sign(n.getX(k)); v = y + vOff; }
    else { u = x * Math.sign(n.getZ(k)); v = y + vOff; }
    uv.setXY(k, u, v);
  }
  if (key && boxCache.size < 4000) boxCache.set(key, g);
  return g;
}

export const M = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
// build a matrix from position + yaw (+ optional pitch/roll) + scale
export function mat(x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, pitch = 0, roll = 0) {
  _e.set(pitch, yaw, roll, 'YXZ');
  _q.setFromEuler(_e);
  _p.set(x, y, z); _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

export const color = (hex, mul = 1) => {
  const c = new THREE.Color(hex);
  if (mul !== 1) c.multiplyScalar(mul);
  return c;
};
export const hsl = (h, s, l) => new THREE.Color().setHSL(h, s, l);

// collection of builders keyed by material id -> meshes
export class Batch {
  constructor() { this.b = new Map(); }
  get(key) {
    let b = this.b.get(key);
    if (!b) { b = new Builder(); this.b.set(key, b); }
    return b;
  }
  toGroup(materials, opts = {}) {
    const grp = new THREE.Group();
    for (const [key, b] of this.b) {
      if (b.empty) continue;
      const mat = materials[key];
      if (!mat) { console.warn('missing material', key); continue; }
      const mesh = new THREE.Mesh(b.build(), mat);
      const noShadow = opts.noCast && opts.noCast.includes(key);
      mesh.castShadow = !noShadow && !mat.transparent;
      mesh.receiveShadow = true;
      mesh.name = key;
      mesh.matrixAutoUpdate = false;
      grp.add(mesh);
    }
    return grp;
  }
}

// cylinder between two points (for poles, wires, pipes)
const _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
export function between(a, b, r, b2, seg = 6, col, geoCache) {
  _d.subVectors(b, a);
  const len = _d.length();
  const g = cylUnit(seg);
  const q = new THREE.Quaternion().setFromUnitVectors(_up, _d.normalize());
  const m = new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(r, len, r));
  b2.geom(g, m, col);
}
const cylCache = {};
export function cylUnit(seg) {
  if (!cylCache[seg]) cylCache[seg] = new THREE.CylinderGeometry(1, 1, 1, seg, 1, true);
  return cylCache[seg];
}
