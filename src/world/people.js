// Pedestrians & passengers: GPU-animated instanced humans (walk cycle in the vertex shader).
import * as THREE from 'three';
import { rng, clamp } from '../core/util.js';
import { PLAT_IN, PLAT_OUT, PLAT_H } from './station.js';
import { CURB, FP } from './city.js';
import { TRAIN_LEN } from './route.js';

const SKIN = [0x8d5a3b, 0x9c6644, 0xa86f4c, 0x7b4a2e, 0xb57e56, 0x6e4128, 0xc08a62];
const TOPS = [0xffffff, 0xf4f1e8, 0x2c3e50, 0x1f6fb2, 0xc0392b, 0x16a085, 0xf1c40f, 0x8e44ad, 0xe67e22, 0x7f8c8d, 0x34495e, 0xd35400, 0xe84393, 0x6c5ce7, 0x00a8a8, 0xb33939];
const BOTTOMS = [0x1c2833, 0x2c3e50, 0x5d4037, 0x34495e, 0x212121, 0x6d6d6d, 0x1a3a6a, 0xc8b89a];
const SAREES = [0xc2185b, 0xff6f00, 0x2e7d32, 0x6a1b9a, 0xd81b60, 0x0277bd, 0xf9a825, 0xad1457, 0x00897b];

function humanGeometry(variant) {
  // variant 0: trousers (men/women in western/kurta), 1: saree / long skirt, 2: kurta (long top)
  const parts = [];
  const add = (g, part, limb, m) => { g.applyMatrix4(m || new THREE.Matrix4()); parts.push([g, part, limb]); };
  const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const S = (x, y, z) => new THREE.Matrix4().makeScale(x, y, z);
  // legs (pivot at hip 0.92)
  if (variant !== 1) {
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.065, 0.055, 0.86, 7).translate(0, -0.43, 0), 3, s < 0 ? 1 : 2, T(s * 0.09, 0.92, 0));
      add(new THREE.BoxGeometry(0.1, 0.07, 0.24).translate(0, 0.035, -0.04), 4, s < 0 ? 1 : 2, T(s * 0.09, 0.0, 0));
    }
  } else {
    // saree: flared skirt to the ground + feet
    add(new THREE.CylinderGeometry(0.16, 0.25, 0.95, 10).translate(0, 0.475, 0), 3, 0);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.05, 0.2).translate(0, 0.025, -0.05), 4, s < 0 ? 1 : 2, T(s * 0.08, 0, 0));
  }
  // hips + torso
  add(new THREE.CylinderGeometry(0.15, 0.16, 0.18, 9), variant === 1 ? 3 : 3, 0, T(0, 0.95, 0).multiply(S(1, 1, 0.7)));
  add(new THREE.CylinderGeometry(0.18, 0.15, 0.52, 9).translate(0, 0.26, 0), 2, 0, T(0, 0.98, 0).multiply(S(1, 1, 0.66)));
  if (variant === 2) add(new THREE.CylinderGeometry(0.17, 0.22, 0.42, 9).translate(0, -0.21, 0), 2, 0, T(0, 1.0, 0).multiply(S(1, 1, 0.72))); // kurta skirt
  if (variant === 1) add(new THREE.BoxGeometry(0.06, 0.55, 0.3), 3, 0, T(0.12, 1.2, 0).multiply(new THREE.Matrix4().makeRotationZ(-0.5))); // pallu over shoulder
  // neck + head + hair
  add(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 6), 0, 0, T(0, 1.53, 0));
  add(new THREE.SphereGeometry(0.105, 10, 8), 0, 0, T(0, 1.65, 0).multiply(S(0.92, 1.05, 1)));
  add(new THREE.SphereGeometry(0.112, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52), 1, 0, T(0, 1.665, 0.01));
  if (variant === 1) add(new THREE.SphereGeometry(0.06, 8, 6), 1, 0, T(0, 1.62, 0.1)); // hair bun
  // arms (pivot at shoulder 1.45)
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.048, 0.04, 0.62, 6).translate(0, -0.31, 0), variant === 1 ? 0 : 2, s < 0 ? 3 : 4, T(s * 0.215, 1.46, 0));
    add(new THREE.SphereGeometry(0.045, 6, 5).translate(0, -0.66, 0), 0, s < 0 ? 3 : 4, T(s * 0.215, 1.46, 0));
  }
  // merge
  let n = 0; for (const [g] of parts) n += g.index ? g.index.count : g.attributes.position.count;
  const pos = [], nor = [], aPart = [], aLimb = [];
  for (const [g0, part, limb] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.attributes.position, nn = g.attributes.normal;
    for (let k = 0; k < p.count; k++) { pos.push(p.getX(k), p.getY(k), p.getZ(k)); nor.push(nn.getX(k), nn.getY(k), nn.getZ(k)); aPart.push(part); aLimb.push(limb); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(aPart, 1));
  geo.setAttribute('aLimb', new THREE.Float32BufferAttribute(aLimb, 1));
  return geo;
}

function humanMaterial(uTime) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute float aPart; attribute float aLimb;
      attribute vec3 iTop; attribute vec3 iBottom; attribute vec3 iSkin; attribute vec2 iAnim;
      uniform float uTime; varying vec3 vPartCol;
      mat3 rotX(float a){ float c=cos(a), s=sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }`)
      .replace('#include <beginnormal_vertex>', `
      float sw = sin(uTime * 6.2 + iAnim.x) * iAnim.y;
      float ang = 0.0; float piv = 0.0;
      if (aLimb > 0.5 && aLimb < 1.5) { ang = sw; piv = 0.92; }
      else if (aLimb > 1.5 && aLimb < 2.5) { ang = -sw; piv = 0.92; }
      else if (aLimb > 2.5 && aLimb < 3.5) { ang = -sw * 0.8; piv = 1.46; }
      else if (aLimb > 3.5) { ang = sw * 0.8; piv = 1.46; }
      mat3 R = rotX(ang);
      vec3 objectNormal = R * vec3(normal);
      #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
      #endif`)
      .replace('#include <begin_vertex>', `
      vec3 transformed = vec3(position);
      transformed.y -= piv; transformed = R * transformed; transformed.y += piv;
      transformed.y += abs(sin(uTime * 6.2 + iAnim.x)) * 0.03 * iAnim.y; // bob
      vPartCol = aPart < 0.5 ? iSkin : aPart < 1.5 ? vec3(0.03,0.025,0.02) : aPart < 2.5 ? iTop : aPart < 3.5 ? iBottom : vec3(0.06,0.05,0.045);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPartCol;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vPartCol;');
  };
  m.customProgramCacheKey = () => 'human';
  return m;
}

export class People {
  constructor(scene, route, quality, uTime) {
    this.route = route;
    this.scene = scene;
    this.R = rng(4242);
    this.cap = Math.floor(900 * quality.people);
    this.mat = humanMaterial(uTime);
    this.meshes = [];
    this.list = [];
    const per = Math.ceil(this.cap / 3);
    for (let v = 0; v < 3; v++) {
      const g = humanGeometry(v);
      const ia = (n) => new THREE.InstancedBufferAttribute(new Float32Array(per * n), n);
      g.setAttribute('iTop', ia(3)); g.setAttribute('iBottom', ia(3)); g.setAttribute('iSkin', ia(3)); g.setAttribute('iAnim', ia(2));
      const im = new THREE.InstancedMesh(g, this.mat, per);
      im.castShadow = true; im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      scene.add(im);
      this.meshes.push({ im, g, per, used: 0 });
    }
    this.tmp = new THREE.Object3D();
    this.boarded = 0; this.alighted = 0;
    this.lastS = -1e9;
    this.stationPop = new Map();
  }
  newPerson(o) {
    const R = this.R;
    const v = R() < 0.3 ? 1 : R() < 0.35 ? 2 : 0;
    const p = Object.assign({
      v, scale: v === 1 ? R.range(0.9, 0.98) : R.range(0.93, 1.08),
      top: new THREE.Color(v === 1 ? R.pick(SAREES) : R.pick(TOPS)),
      bottom: new THREE.Color(v === 1 ? R.pick(SAREES) : R.pick(BOTTOMS)),
      skin: new THREE.Color(R.pick(SKIN)),
      phase: R() * 6.28, speed: R.range(1.0, 1.45), walk: 0, alive: true, yaw: 0,
    }, o);
    if (v === 1) p.bottom.copy(p.top).multiplyScalar(0.85);
    this.list.push(p);
    return p;
  }
  clearWhere(fn) { this.list = this.list.filter((p) => !fn(p)); }
  // populate platforms of stations near the train and footpaths near the camera
  populate(trainS, camS, game) {
    const r = this.route, R = this.R;
    // platform crowds (both platforms) for stations within 1.6 km ahead / 300 m behind
    for (const st of r.stations) {
      const near = st.s > trainS - 400 && st.s < trainS + 1800;
      const has = this.stationPop.has(st.idx);
      if (near && !has) {
        const n = Math.floor((18 + R() * 22) * (st.busy || 1));
        for (let k = 0; k < n; k++) this.newPerson({ kind: 'plat', st: st.idx, side: -1, s: R.range(st.p0 + 8, st.p1 - 8), lat: -R.range(PLAT_IN + 1.0, PLAT_OUT - 0.7), y: () => r.frame(0, {}).y, idle: R.range(0, 20), dir: R() < 0.5 ? 1 : -1, wait: true });
        const n2 = Math.floor(n * 0.6);
        for (let k = 0; k < n2; k++) this.newPerson({ kind: 'plat', st: st.idx, side: 1, s: R.range(st.p0 + 8, st.p1 - 8), lat: R.range(PLAT_IN + 1.0, PLAT_OUT - 0.7), idle: R.range(0, 20), dir: R() < 0.5 ? 1 : -1 });
        this.stationPop.set(st.idx, n);
      } else if (!near && has) {
        this.stationPop.delete(st.idx);
        this.clearWhere((p) => p.st === st.idx);
      }
    }
    // footpath pedestrians around the camera
    if (Math.abs(camS - this.lastS) > 60) {
      this.lastS = camS;
      this.clearWhere((p) => p.kind === 'street' && Math.abs(p.s - camS) > 420);
      const have = this.list.filter((p) => p.kind === 'street').length;
      const want = Math.floor(this.cap * 0.45);
      for (let k = have; k < want; k++) {
        let s = camS + R.range(-400, 400);
        if (Math.abs(s - camS) < 120 && R() < 0.5) s = camS + Math.sign(s - camS || 1) * R.range(120, 400);
        s = clamp(s, 5, r.N - 5);
        if (r.riverAt(s) < 25 || !r.roadAt(s)) continue;
        const side = R() < 0.5 ? -1 : 1;
        this.newPerson({ kind: 'street', s, lat: side * R.range(CURB + 0.6, FP - 0.3), y: 0.18, dir: R() < 0.5 ? 1 : -1, idle: R() < 0.25 ? R.range(2, 30) : 0 });
      }
    }
  }
  // passengers board through the given door positions (world), alight from them
  board(st, doorPts, count) {
    const ps = this.list.filter((p) => p.kind === 'plat' && p.st === st.idx && p.side === -1 && !p.target);
    ps.sort(() => this.R() - 0.5);
    const n = Math.min(count, ps.length);
    for (let k = 0; k < n; k++) {
      const p = ps[k];
      // nearest door
      let best = null, bd = 1e9;
      const wp = this.worldPos(p);
      for (const d of doorPts) { const dd = (d.x - wp.x) ** 2 + (d.z - wp.z) ** 2; if (dd < bd) { bd = dd; best = d; } }
      p.target = best; p.boarding = true; p.delay = this.R.range(0, 4) + Math.sqrt(bd) * 0.05;
      p.wx = wp.x; p.wz = wp.z; p.wy = wp.y;
      p.kind = 'free';
    }
    return n;
  }
  alight(st, doorPts, count) {
    const r = this.route;
    const f = r.frame(st.s, {});
    for (let k = 0; k < count; k++) {
      const d = doorPts[k % doorPts.length];
      // walk out to the platform then towards the stairs at the ends
      const exitS = st.s + (this.R() < 0.5 ? -1 : 1) * this.R.range(30, 60);
      const ex = r.point(exitS, -(PLAT_OUT - 1.2), f.y + PLAT_H);
      this.newPerson({ kind: 'free', wx: d.x, wz: d.z, wy: f.y + PLAT_H, target: ex, delay: this.R.range(0.2, 5) + (k / doorPts.length) * 0.9, alighting: true, st: st.idx, speed: this.R.range(1.1, 1.5) });
    }
  }
  worldPos(p) {
    if (p.kind === 'free') return { x: p.wx, y: p.wy, z: p.wz };
    const r = this.route;
    const f = r.frame(p.s, {});
    const y = p.kind === 'plat' ? f.y + PLAT_H : p.y;
    return { x: f.x + f.rx * p.lat, y, z: f.z + f.rz * p.lat, yaw: Math.atan2(-f.tx, -f.tz) };
  }
  update(dt, time, cam) {
    const r = this.route;
    const R = this.R;
    const toRemove = [];
    for (const p of this.list) {
      if (p.kind === 'free') {
        if (p.delay > 0) { p.delay -= dt; p.walk = 0; continue; }
        const dx = p.target.x - p.wx, dz = p.target.z - p.wz, d = Math.hypot(dx, dz);
        if (d < 0.35) {
          if (p.boarding) { this.boarded++; toRemove.push(p); continue; }
          if (p.alighting) { toRemove.push(p); this.alighted++; continue; }
          p.walk = 0; continue;
        }
        const sp = p.speed * dt;
        p.wx += (dx / d) * Math.min(sp, d); p.wz += (dz / d) * Math.min(sp, d);
        p.yaw = Math.atan2(-dx, -dz);
        p.walk = 0.55;
        continue;
      }
      if (p.idle > 0) { p.idle -= dt; p.walk = 0; continue; }
      // walk along the corridor
      p.s += p.dir * p.speed * dt;
      p.walk = 0.5;
      const st = p.kind === 'plat' ? r.stations.find((x) => x.idx === p.st) : null;
      if (st && (p.s < st.p0 + 6 || p.s > st.p1 - 6)) { p.dir *= -1; p.idle = R.range(2, 15); }
      if (p.kind === 'street' && R() < dt * 0.02) p.idle = R.range(2, 12);
      if (p.kind === 'plat' && R() < dt * 0.08) p.idle = R.range(4, 25);
    }
    if (toRemove.length) { const set = new Set(toRemove); this.list = this.list.filter((p) => !set.has(p)); }
    // write instances
    for (const m of this.meshes) m.used = 0;
    const t = this.tmp;
    for (const p of this.list) {
      const m = this.meshes[p.v];
      if (m.used >= m.per) continue;
      let x, y, z, yaw;
      if (p.kind === 'free') { x = p.wx; y = p.wy; z = p.wz; yaw = p.yaw; }
      else {
        const f = r.frame(p.s, _f);
        x = f.x + f.rx * p.lat; z = f.z + f.rz * p.lat;
        y = p.kind === 'plat' ? f.y + PLAT_H : p.y;
        yaw = Math.atan2(-f.tx, -f.tz) + (p.dir > 0 ? 0 : Math.PI);
        if (p.idle > 0) yaw += p.side === -1 && p.wait ? (p.dir > 0 ? -Math.PI / 2 : Math.PI / 2) * 0.9 : 0;
      }
      // people further than ~330 m are a pixel or two: don't draw them
      if (cam && (x - cam.x) ** 2 + (z - cam.z) ** 2 > 330 * 330) continue;
      const i = m.used++;
      t.position.set(x, y, z); t.rotation.set(0, yaw, 0); t.scale.setScalar(p.scale); t.updateMatrix();
      m.im.setMatrixAt(i, t.matrix);
      const g = m.g.attributes;
      g.iTop.setXYZ(i, p.top.r, p.top.g, p.top.b);
      g.iBottom.setXYZ(i, p.bottom.r, p.bottom.g, p.bottom.b);
      g.iSkin.setXYZ(i, p.skin.r, p.skin.g, p.skin.b);
      g.iAnim.setXY(i, p.phase, p.walk);
    }
    for (const m of this.meshes) {
      m.im.count = m.used;
      m.im.instanceMatrix.needsUpdate = true;
      for (const k of ['iTop', 'iBottom', 'iSkin', 'iAnim']) m.g.attributes[k].needsUpdate = true;
    }
  }
  waitingAt(st) { return this.list.filter((p) => p.kind === 'plat' && p.st === st.idx && p.side === -1).length; }
}
const _f = {};
void TRAIN_LEN;
