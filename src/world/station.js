// Elevated Pune Metro station: side platforms, curved steel roof with louvred sides,
// a concourse box spanning the road below, portal columns, stairs + escalators, signage, PIDS, stop markers.
import * as THREE from 'three';
import { Batch, mat, color, between } from '../core/geom.js';
import { sweep, ribbon } from './sweep.js';
import { MAT } from '../render/materials.js';
import { canvasTex } from '../render/painter.js';
import { column, cyl, atlasPlane } from './shapes.js';
import { DECK, vwall } from './viaduct.js';
import { TRACK_OFFSET } from './route.js';
import { CURB, FP } from './city.js';
import { rng } from '../core/util.js';

export const PLAT_IN = 3.62, PLAT_OUT = 8.8, PLAT_H = 1.07; // platform inner/outer lateral edge, height above rail
const _f = {};
// roof arch: half span, eave height and rise above rail; truss depth
const RW = 11.2, EAVE = PLAT_H + 5.9, RISE = 3.2, TRUSS_D = 1.15;
const roofY = (l) => EAVE + RISE * Math.sin(Math.PI * (l + RW) / (2 * RW)) - 0.25; // soffit height at lateral l
const WHITE_STEEL = color(0xe9ecee);

function nameBoardTex(st, line, w = 1024, h = 256) {
  return canvasTex(w, h, (x) => {
    x.fillStyle = '#14233f'; x.fillRect(0, 0, w, h);
    x.fillStyle = line.color; x.fillRect(0, 0, 28, h); x.fillRect(0, h - 10, w, 10);
    // metro logo roundel
    x.beginPath(); x.arc(110, h / 2, 62, 0, 6.3); x.fillStyle = '#fff'; x.fill();
    x.beginPath(); x.arc(110, h / 2, 50, 0, 6.3); x.fillStyle = line.color; x.fill();
    x.fillStyle = '#fff'; x.font = "bold 62px 'Segoe UI',Arial"; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('M', 110, h / 2 + 3);
    x.textAlign = 'left';
    x.fillStyle = '#ffffff'; x.font = "bold 92px 'Nirmala UI','Mangal',sans-serif"; x.fillText(st.mr, 205, 88, w - 230);
    x.fillStyle = '#e9eef5'; x.font = "600 64px 'Segoe UI',Arial,sans-serif"; x.fillText(st.en, 205, 190, w - 230);
  });
}
function brandTex(line) {
  return canvasTex(1024, 192, (x) => {
    x.fillStyle = '#f4f4f2'; x.fillRect(0, 0, 1024, 192);
    x.fillStyle = line.color; x.fillRect(0, 150, 1024, 42);
    x.fillStyle = '#e5007d'; x.fillRect(0, 140, 1024, 10);
    x.fillStyle = '#1c2b48'; x.textBaseline = 'middle';
    x.font = "bold 84px 'Nirmala UI','Mangal',sans-serif"; x.fillText('पुणे मेट्रो', 40, 74);
    x.font = "bold 70px 'Segoe UI',Arial"; x.fillText('PUNE METRO', 520, 78);
  });
}
function stopBoardTex() {
  return canvasTex(256, 384, (x) => {
    x.fillStyle = '#f2c40c'; x.fillRect(0, 0, 256, 384);
    x.strokeStyle = '#111'; x.lineWidth = 14; x.strokeRect(10, 10, 236, 364);
    x.fillStyle = '#111'; x.font = "bold 220px 'Segoe UI',Arial"; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('3', 128, 150);
    x.font = "bold 60px 'Segoe UI',Arial"; x.fillText('STOP', 128, 315);
  });
}
export function pidsTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, tex: t };
}

export function buildStation(route, st, line, quality) {
  const B = new Batch();
  const grp = new THREE.Group();
  const R = rng(st.idx * 313 + 5);
  const s = st.s, p0 = st.p0, p1 = st.p1;
  const ds = 4;
  const rail = (q) => route.frame(q, _f).y;
  const deck = (q) => rail(q) - DECK;
  const plat = (q) => rail(q) + PLAT_H;
  const fc = route.frame(s, {});
  const yaw = Math.atan2(-fc.tx, -fc.tz);
  const H = fc.y;
  const S0 = p0 - 10, S1 = p1 + 10;

  // ---------------- track level
  ribbon(B.get('trackbed'), route, S0, S1, ds, -PLAT_IN + 0.02, PLAT_IN - 0.02, 0, { base: deck, u: [0, 7.2] });
  // station deck structure (big box girder under everything)
  const UG = !!st.ug, CEIL = PLAT_H + 4.75; // underground: ceiling height above rail
  if (!UG) {
    sweep(B.get('concrete'), route, S0, S1, ds, [[0, -3.4], [-6.0, -3.4], [-9.4, -1.4], [-9.4, PLAT_H + DECK + 0.02]], { base: deck });
    sweep(B.get('concrete'), route, S0, S1, ds, [[9.4, PLAT_H + DECK + 0.02], [9.4, -1.4], [6.0, -3.4], [0, -3.4]], { base: deck });
  } else {
    // station box: ceiling, side walls (tiled), end walls with the tunnel mouths
    ribbon(B.get('paint'), route, S0, S1, ds, -PLAT_OUT - 0.4, PLAT_OUT + 0.4, CEIL, { base: rail, flip: true, color: color(0xe9e7e2) });
    for (const side of [-1, 1]) vwall(B.get('paint'), route, S0, S1, ds, side * (PLAT_OUT + 0.3), (q) => rail(q) + CEIL, (q) => rail(q) - DECK, -side, color(0xd9d4c8));
    // ceiling coffers / light boxes over the tracks
    for (const c of [-TRACK_OFFSET, TRACK_OFFSET]) ribbon(B.get('metal'), route, S0, S1, 6, c - 1.4, c + 1.4, CEIL - 0.25, { base: rail, flip: true, color: color(0x3a3d42) });
    for (const q of [S0, S1]) {
      const f = route.frame(q, _f);
      const P = (l, y) => new THREE.Vector3(f.x + f.rx * l, y, f.z + f.rz * l);
      const C = B.get('concrete'), cc = color(0xc9c5bd);
      const face = (a, b, c, d) => { C.quad(a, b, c, d, [0, 0, 1, 1], cc); C.quad(d, c, b, a, [0, 0, 1, 1], cc); };
      const top = f.y + CEIL, bot = f.y - DECK, crown = f.y + 5.45;
      for (const side of [-1, 1]) { const o = side * (PLAT_OUT + 0.4), i = side * 4.6; face(P(Math.min(o, i), bot), P(Math.max(o, i), bot), P(Math.max(o, i), top), P(Math.min(o, i), top)); }
      face(P(-4.6, crown), P(4.6, crown), P(4.6, top), P(-4.6, top));
      face(P(-0.2, bot), P(0.2, bot), P(0.2, crown), P(-0.2, crown));
      for (const c of [-2.4, 2.4]) {
        let prev = null;
        for (let k = 0; k <= 12; k++) {
          const t = Math.PI * k / 12, l = c + 2.2 * Math.cos(t), y = f.y + 3.2 + 2.2 * Math.sin(t);
          if (prev) face(P(prev[0], prev[1]), P(l, y), P(l, crown), P(prev[0], crown));
          prev = [l, y];
        }
      }
    }
    // central columns between the tracks
    for (let q = p0 + 6; q < p1; q += 12) { const f = route.frame(q, _f); B.get('concrete').geom(column(0.36, 0.36, CEIL + DECK, 16), mat(f.x, f.y - DECK, f.z, yaw), color(0xe6e2da)); }
  }
  // ---------------- platforms (both sides)
  for (const side of [-1, 1]) {
    const a = side * PLAT_IN, b = side * PLAT_OUT;
    const L = side < 0 ? [b, a] : [a, b];
    // platform edge face (towards track) + coping
    if (side < 0) sweep(B.get('concrete'), route, S0, S1, ds, [[a, PLAT_H + DECK - 0.05], [a, 0]], { base: deck, color: color(0x8d8a84) });
    else sweep(B.get('concrete'), route, S0, S1, ds, [[a, 0], [a, PLAT_H + DECK - 0.05]], { base: deck, color: color(0x8d8a84) });
    // floor: yellow safety line, tactile strip, granite
    const yl = side * (PLAT_IN + 0.0), y1 = side * (PLAT_IN + 0.12), tl = side * (PLAT_IN + 0.6), t2 = side * (PLAT_IN + 0.9);
    const seg = (u, v, m, col) => ribbon(B.get(m), route, S0, S1, ds, side < 0 ? v : u, side < 0 ? u : v, 0, { base: plat, color: col });
    seg(yl, y1, 'paint', color(0xe8c21a));
    seg(y1, tl, 'granite', color(0xdedcd8));
    seg(tl, t2, 'tactile');
    seg(t2, b, 'granite');
    void L;
    // back wall: parapet + vertical aluminium louvres up to the roof
    const wl = side * (PLAT_OUT + 0.1);
    const C = B.get('concrete');
    for (let q = S0; q < S1 && UG; q += 18) {
      // wall advertising panels (lit)
      const f = route.frame(q + 9, _f);
      const cu = ((q / 18) | 0) % 2 * 0.5, cv = ((q / 36) | 0) % 2 * 0.5;
      B.get('hoardings').geom(atlasPlane(4.0, 2.0, cu, cv, cu + 0.5, cv + 0.5), mat(f.x + f.rx * side * (PLAT_OUT + 0.25), f.y + PLAT_H + 1.9, f.z + f.rz * side * (PLAT_OUT + 0.25), yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2)));
      B.get('metal').box(mat(f.x + f.rx * side * (PLAT_OUT + 0.27), f.y + PLAT_H + 1.9, f.z + f.rz * side * (PLAT_OUT + 0.27), yaw), 0.06, 2.2, 4.2, color(0x2a2d31));
    }
    if (!UG) {
      const pl = (q) => rail(q) + PLAT_H;
      // kerb + glass balustrade with a steel handrail
      vwall(C, route, S0, S1, ds, wl - side * 0.12, (q) => pl(q) + 0.15, (q) => pl(q) - 0.05, -side, color(0xc9c6c0));
      for (const fc2 of [-1, 1]) vwall(B.get('glass'), route, S0, S1, ds, wl, (q) => pl(q) + 1.15, (q) => pl(q) + 0.15, fc2, color(0xcfe3e8));
      ribbon(B.get('steel'), route, S0, S1, ds, wl - 0.04, wl + 0.04, PLAT_H + 1.17, { base: rail });
      for (let q = S0; q <= S1; q += 1.5) { const f = route.frame(q, _f); B.get('steel').box(mat(f.x + f.rx * wl, f.y + PLAT_H + 0.6, f.z + f.rz * wl, yaw), 0.05, 1.15, 0.05); }
      // corrugated cladding from 3 m above the platform up to the roof soffit
      const soffit = roofY(side * (PLAT_OUT + 0.1)) - 0.2;
      for (const fc2 of [-1, 1]) vwall(B.get('metalroof'), route, S0, S1, ds, side * (PLAT_OUT + 0.15), (q) => rail(q) + soffit, (q) => pl(q) + 3.0, fc2, color(0xa9b5be));
      ribbon(B.get('steel'), route, S0, S1, ds, side * (PLAT_OUT + 0.05), side * (PLAT_OUT + 0.25), PLAT_H + 2.98, { base: rail, color: color(0x6d7882) });
    }
    // white steel tree columns on the platform, branching up to the longitudinal roof beam
    const cl = side * (PLAT_OUT - 1.0);
    const beamY = roofY(cl) - TRUSS_D;
    if (!UG) sweep(B.get('metal'), route, S0 - 4, S1 + 4, ds, side < 0 ? [[cl - 0.2, beamY - 0.45], [cl + 0.2, beamY - 0.45], [cl + 0.2, beamY], [cl - 0.2, beamY], [cl - 0.2, beamY - 0.45]] : [[cl - 0.2, beamY - 0.45], [cl - 0.2, beamY], [cl + 0.2, beamY], [cl + 0.2, beamY - 0.45], [cl - 0.2, beamY - 0.45]], { base: rail, color: WHITE_STEEL });
    for (let q = p0 - 4; q <= p1 + 4 && !UG; q += 14) {
      const f = route.frame(q, _f);
      const fork = PLAT_H + 4.6;
      B.get('metal').geom(column(0.2, 0.2, fork - PLAT_H, 14), mat(f.x + f.rx * cl, f.y + PLAT_H, f.z + f.rz * cl), WHITE_STEEL);
      B.get('metal').geom(column(0.3, 0.3, 0.12, 14), mat(f.x + f.rx * cl, f.y + PLAT_H, f.z + f.rz * cl), color(0x9aa1a7));
      const top = new THREE.Vector3(f.x + f.rx * cl, f.y + fork, f.z + f.rz * cl);
      const at = (dl, dq, y) => new THREE.Vector3(top.x + f.rx * dl + f.tx * dq, f.y + y, top.z + f.rz * dl + f.tz * dq);
      for (const e of [-1, 1]) between(top, at(0, e * 3.2, beamY - 0.45), 0.1, B.get('metal'), 8, WHITE_STEEL);
      for (const e of [-1, 1]) between(top, at(e * 2.2, 0, roofY(cl + e * 2.2) - TRUSS_D), 0.1, B.get('metal'), 8, WHITE_STEEL);
    }
    // benches, bins, PIDS, name boards, fire extinguisher cabinets
    for (let q = p0 + 12; q < p1 - 8; q += 16) {
      const f = route.frame(q, _f);
      const bl = side * (PLAT_OUT - 1.9);
      const y0 = f.y + PLAT_H;
      const M = B.get('steel');
      M.box(mat(f.x + f.rx * bl, y0 + 0.45, f.z + f.rz * bl, yaw), 0.5, 0.05, 2.4);
      M.box(mat(f.x + f.rx * (bl + side * 0.25), y0 + 0.75, f.z + f.rz * (bl + side * 0.25), yaw), 0.04, 0.5, 2.4);
      for (const e of [-1, 1]) M.box(mat(f.x + f.rx * bl + f.tx * e, y0 + 0.22, f.z + f.rz * bl + f.tz * e, yaw), 0.45, 0.44, 0.05);
      B.get('plastic').geom(cyl(0.22, 0.75, 10), mat(f.x + f.rx * bl + f.tx * 2.2, y0, f.z + f.rz * bl + f.tz * 2.2), color(0x2f6f3f));
      if (R() < 0.5) B.get('paint').box(mat(f.x + f.rx * side * (PLAT_OUT - 0.2), y0 + 1.2, f.z + f.rz * side * (PLAT_OUT - 0.2), yaw), 0.25, 0.9, 0.6, color(0xb3141c));
    }
    // overhead lights strips
    for (let q = p0; q < p1; q += 6) {
      const f = route.frame(q + 3, _f);
      const ll = side * (PLAT_IN + 2.2);
      B.get('stationlamp').box(mat(f.x + f.rx * ll, f.y + PLAT_H + 4.3, f.z + f.rz * ll, yaw), 0.18, 0.06, 4.8, color(0xf4f8ff));
      B.get('metal').box(mat(f.x + f.rx * ll, f.y + PLAT_H + 4.36, f.z + f.rz * ll, yaw), 0.26, 0.08, 5.0, color(0x6b7075));
    }
  }

  // ---------------- roof: shallow arch, corrugated deck seen from below (grey), on white lattice trusses
  const arc = [];
  for (let k = 0; k <= 16; k++) { const t = k / 16; const l = -RW + t * 2 * RW; arc.push([l, EAVE + RISE * Math.sin(Math.PI * t)]); }
  if (!UG) sweep(B.get('metalroof'), route, S0 - 4, S1 + 4, ds, arc, { base: rail });
  const under = arc.map(([l, y]) => [l, y - 0.25]);
  if (!UG) sweep(B.get('metalroof'), route, S0 - 4, S1 + 4, ds, under, { base: rail, flip: true, color: color(0x9ba6af) });
  // purlins under the deck
  for (let k = 1; k < 16 && !UG; k++) { const [l, y] = under[k]; ribbon(B.get('metal'), route, S0 - 4, S1 + 4, ds, l - 0.07, l + 0.07, y - 0.12, { base: rail, flip: true, color: color(0x7d8790) }); }
  // fascia edges
  for (const side of [-1, 1]) if (!UG) sweep(B.get('paint'), route, S0 - 4, S1 + 4, ds, side < 0 ? [[-RW, EAVE - 0.25], [-RW, EAVE + 0.05]] : [[RW, EAVE + 0.05], [RW, EAVE - 0.25]], { base: rail, color: color(line.color) });
  // white lattice arch trusses every 7 m: top chord under the deck, bottom chord TRUSS_D lower, zig-zag web
  for (let q = p0 - 4 - 7 * Math.floor((p0 - 4 - S0) / 7); q <= S1 && !UG; q += 7) {
    const f = route.frame(q, _f);
    const P = (l, y) => new THREE.Vector3(f.x + f.rx * l, f.y + y, f.z + f.rz * l);
    const n = 20, L0 = -RW + 0.6, L1 = RW - 0.6, M = B.get('metal');
    const tops = [], bots = [];
    for (let k = 0; k <= n; k++) { const l = L0 + (L1 - L0) * k / n; tops.push(P(l, roofY(l) - 0.3)); bots.push(P(l, roofY(l) - TRUSS_D)); }
    for (let k = 0; k < n; k++) {
      between(tops[k], tops[k + 1], 0.09, M, 6, WHITE_STEEL);
      between(bots[k], bots[k + 1], 0.09, M, 6, WHITE_STEEL);
      if (quality !== 'low') between(k % 2 ? tops[k] : bots[k], k % 2 ? bots[k + 1] : tops[k + 1], 0.045, M, 5, WHITE_STEEL);
    }
    between(tops[0], bots[0], 0.07, M, 6, WHITE_STEEL); between(tops[n], bots[n], 0.07, M, 6, WHITE_STEEL);
  }
  // contact wire hangers from the roof
  for (const tr of [-1, 1]) {
    const tc = tr * TRACK_OFFSET;
    ribbon(B.get('wire'), route, S0 - 4, S1 + 4, 6, tc - 0.012, tc + 0.012, 5.15, { base: rail });
  }

  // ---------------- concourse spanning the road
  const cy0 = 5.4, cy1 = H - DECK - 3.4; // floor, roof (below the station girder)
  const CL = 92, CW = (FP + 0.2) * 2;
  const cM = new THREE.Matrix4().compose(new THREE.Vector3(fc.x, 0, fc.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
  const local = (x, y, z, ry = 0) => mat(x, y, z, ry).premultiply(cM);
  if (!UG) {
    B.get('fac_glass').box(local(0, (cy0 + cy1) / 2, 0), CW, cy1 - cy0, CL, color(0xd8e4ea));
    B.get('concrete').box(local(0, cy0 - 0.4, 0), CW + 0.6, 0.8, CL + 0.6, color(0xcfcac2));
  }
  // ACP band with line colour + brand on both road ends
  if (!UG) B.get('paint').box(local(0, cy1 - 0.45, 0), CW + 0.5, 0.9, CL + 0.5, color(line.color));
  const brand = new THREE.MeshStandardMaterial({ map: brandTex(line), roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.0 });
  brand.emissiveMap = brand.map;
  const nameMat = new THREE.MeshStandardMaterial({ map: nameBoardTex(st, line), roughness: 0.45, emissive: 0xffffff, emissiveIntensity: 0.25 });
  nameMat.emissiveMap = nameMat.map;
  grp.userData.signMats = [brand, nameMat];
  const signs = new THREE.Group();
  for (const e of [-1, 1]) {
    if (UG) {
      // street-level entrance kiosk on each footpath (glass box, canopy, brand + name boards), stairs lead down inside
      const kx = e * (FP + 4.2), kz = e * 18, KW = 7, KL = 12, KH = 3.6;
      B.get('fac_glass').box(local(kx, KH / 2, kz), KW, KH, KL, color(0xd8e4ea));
      B.get('concrete').box(local(kx, 0.1, kz), KW + 1, 0.2, KL + 1, color(0xcfcac2));
      B.get('metalroof').box(local(kx, KH + 0.2, kz), KW + 1.6, 0.3, KL + 2.4, color(0xffffff));
      B.get('paint').box(local(kx, KH + 0.6, kz), KW + 1.6, 0.5, KL + 2.4, color(line.color));
      const k1 = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 1.4), brand);
      k1.applyMatrix4(local(kx - e * (KW / 2 + 0.82), KH + 1.6, kz, e > 0 ? -Math.PI / 2 : Math.PI / 2));
      const k2 = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), nameMat);
      k2.applyMatrix4(local(kx - e * (KW / 2 + 0.06), KH - 1.0, kz, e > 0 ? -Math.PI / 2 : Math.PI / 2));
      signs.add(k1, k2);
      B.get('concrete').box(local(kx - e * (KW / 2 + 0.7), KH + 1.6, kz), 0.2, 1.6, 7.7, color(0xdddddd));
      continue;
    }
    const m1 = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.6), brand);
    m1.applyMatrix4(local(0, cy1 + 1.7, e * (CL / 2 + 0.35), e > 0 ? 0 : Math.PI));
    const m2 = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), nameMat);
    m2.applyMatrix4(local(0, (cy0 + cy1) / 2, e * (CL / 2 + 0.32), e > 0 ? 0 : Math.PI));
    signs.add(m1, m2);
    // name on the long sides too (visible from the street)
    const m3 = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), nameMat);
    m3.applyMatrix4(local(e * (CW / 2 + 0.32), (cy0 + cy1) / 2 + 0.3, 0, e > 0 ? Math.PI / 2 : -Math.PI / 2));
    signs.add(m3);
    B.get('concrete').box(local(0, cy1 + 1.7, e * (CL / 2 + 0.2)), 14.6, 3.0, 0.25, color(0xdddddd));
  }
  // platform hanging name boards + PIDS
  const pids = pidsTex();
  const pidsMat = new THREE.MeshBasicMaterial({ map: pids.tex, toneMapped: false });
  grp.userData.pids = pids;
  for (const side of [-1, 1]) {
    for (let q = p0 + 20; q < p1 - 10; q += 32) {
      const f = route.frame(q, _f);
      const l = side * (PLAT_IN + 2.5);
      const yy = f.y + PLAT_H + 3.25;
      const nb = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), nameMat);
      nb.position.set(f.x + f.rx * l, yy, f.z + f.rz * l); nb.rotation.y = yaw + Math.PI / 2 * -side; signs.add(nb);
      const nb2 = nb.clone(); nb2.rotation.y += Math.PI; nb2.position.addScaledVector(new THREE.Vector3(f.rx, 0, f.rz), side * 0.04); signs.add(nb2);
      // pids screen next to it
      const q2 = q + 8; const f2 = route.frame(q2, {});
      const pd = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.5), pidsMat);
      pd.position.set(f2.x + f2.rx * l, yy, f2.z + f2.rz * l); pd.rotation.y = yaw; signs.add(pd);
      const pd2 = pd.clone(); pd2.rotation.y += Math.PI; signs.add(pd2);
      B.get('metal').box(mat(pd.position.x, yy, pd.position.z, yaw), 2.15, 0.62, 0.12, color(0x1a1a1a));
      B.get('metal').box(mat(pd.position.x, yy + 0.8, pd.position.z, yaw), 0.04, 1.0, 0.04, color(0x777777));
      B.get('metal').box(mat(nb.position.x, yy + 0.8, nb.position.z, yaw), 0.04, 1.0, 0.04, color(0x777777));
    }
  }
  // driver's STOP marker on our platform side (left) at the stopping point, plus 6-car marker further ahead
  const stopMat = new THREE.MeshStandardMaterial({ map: stopBoardTex(), roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.15 });
  stopMat.emissiveMap = stopMat.map;
  for (const side of [-1, 1]) {
    // for the opposite direction the stop point mirrors around the platform centre
    const q = side < 0 ? st.stopS : 2 * s - st.stopS;
    const f = route.frame(q, _f);
    const l = side * (PLAT_IN + 0.35);
    const sb = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.82), stopMat);
    sb.position.set(f.x + f.rx * l, f.y + PLAT_H + 1.9, f.z + f.rz * l);
    sb.rotation.y = yaw + (side < 0 ? 0 : Math.PI);
    signs.add(sb);
    B.get('metal').box(mat(sb.position.x, f.y + PLAT_H + 0.75, sb.position.z, yaw), 0.06, 1.5, 0.06, color(0x333333));
  }
  grp.add(signs);

  // portal columns on both footpaths + median columns under the station girder
  for (let q = s - CL / 2 + 6; q <= s + CL / 2 - 6 && !UG; q += 20) {
    const f = route.frame(q, _f);
    for (const side of [-1, 1]) {
      const l = side * (CURB + 1.8);
      B.get('concrete').geom(column(0.9, 0.9, cy0 - 0.8, 20), mat(f.x + f.rx * l, 0, f.z + f.rz * l), color(0xd8d4cc));
    }
    B.get('concrete').geom(column(1.2, 0.9, f.y - DECK - 3.4, 20), mat(f.x, 0, f.z, yaw), color(0xd8d4cc));
  }
  for (let q = s - CL / 2 - 10; q > S0 - 10 && !UG; q -= 24) { const f = route.frame(q, _f); B.get('concrete').geom(column(1.2, 0.9, f.y - DECK - 3.4, 20), mat(f.x, 0, f.z, yaw)); }
  for (let q = s + CL / 2 + 10; q < S1 + 10 && !UG; q += 24) { const f = route.frame(q, _f); B.get('concrete').geom(column(1.2, 0.9, f.y - DECK - 3.4, 20), mat(f.x, 0, f.z, yaw)); }

  // ---------------- entry stairs + escalators down to each footpath
  // underground: escalator + stair banks rising from each platform into the concourse above
  for (const side of [-1, 1]) {
    if (!UG) break;
    for (const e of [-1, 1]) {
      const q = s + e * 22, f = route.frame(q, _f);
      const lat = side * (PLAT_OUT - 1.8), rise = CEIL - PLAT_H + 1.5, run = rise / Math.tan(0.52);
      const c = new THREE.Vector3(f.x + f.rx * lat + f.tx * e * run / 2, f.y + PLAT_H + rise / 2, f.z + f.rz * lat + f.tz * e * run / 2);
      const M = mat(c.x, c.y, c.z, yaw).multiply(new THREE.Matrix4().makeRotationX(e * 0.52));
      B.get('metal').box(M, 1.3, 0.8, Math.hypot(run, rise) + 1, color(0x4a4f55));
      B.get('glass').box(mat(c.x, c.y + 0.9, c.z, yaw).multiply(new THREE.Matrix4().makeRotationX(e * 0.52)), 1.35, 0.9, Math.hypot(run, rise), color(0xffffff));
      B.get('granite').box(mat(c.x - f.rx * side * 1.6, c.y, c.z - f.rz * side * 1.6, yaw).multiply(new THREE.Matrix4().makeRotationX(e * 0.52)), 1.8, 0.5, Math.hypot(run, rise), color(0xc9c6c0));
    }
  }
  for (const side of [-1, 1]) {
    if (UG) break;
    const end = side; // right side stair goes ahead, left side goes back
    const zTop = end * (CL / 2 - 4);
    const lx = side * (CW / 2 + 2.2);
    const run = 18, rise = cy0 - 0.18;
    const nSteps = 30;
    // bridge from the concourse out to the stair head
    B.get('concrete').box(local(side * (CW / 2 + 1.1), cy0 - 0.15, zTop), 2.4, 0.3, 6, color(0xcfcac2));
    for (let k = 0; k < nSteps; k++) {
      const t = k / nSteps;
      const z = zTop + end * (3 + t * run);
      const y = cy0 - (k + 1) * (rise / nSteps);
      B.get('granite').box(local(lx, y / 2 + 0.09, z), 2.6, Math.max(0.2, y), run / nSteps + 0.01, color(0xc9c6c0));
    }
    // escalator beside the stair (sloped body with steps + glass balustrade)
    const ex = lx + side * 1.9;
    const slope = Math.atan2(rise, run);
    const midZ = zTop + end * (3 + run / 2);
    const em = local(ex, rise / 2 + 0.2, midZ).multiply(new THREE.Matrix4().makeRotationX(end * slope));
    B.get('metal').box(em, 1.2, 0.9, Math.hypot(run, rise) + 1.5, color(0x4a4f55));
    B.get('glass').box(local(ex, rise / 2 + 1.1, midZ).multiply(new THREE.Matrix4().makeRotationX(end * slope)), 1.25, 0.9, Math.hypot(run, rise), color(0xffffff));
    // canopy over the stair
    const cm = local(lx + side * 0.9, rise / 2 + 3.4, midZ).multiply(new THREE.Matrix4().makeRotationX(end * slope));
    B.get('metalroof').box(cm, 5.2, 0.12, Math.hypot(run, rise) + 2, color(0xffffff));
    for (const zz of [3, run * 0.5 + 3, run + 2]) {
      const t = (zz - 3) / run;
      const h = cy0 - t * rise + 3.0;
      B.get('metal').box(local(lx + side * 3.4, h / 2, zTop + end * zz), 0.15, h, 0.15, color(0x9aa0a6));
    }
  }
  const g = B.toGroup(MAT, { noCast: ['lightpool', 'glass', 'wire'] });
  grp.add(g);
  grp.userData.yaw = yaw;
  return grp;
}

// PIDS (platform screens) text
export function drawPIDS(pids, lines, clock) {
  const x = pids.canvas.getContext('2d');
  x.fillStyle = '#05070a'; x.fillRect(0, 0, 512, 128);
  x.fillStyle = '#ffb11a'; x.font = "bold 40px 'Segoe UI',Arial"; x.textBaseline = 'middle';
  x.fillText(lines[0], 14, 36);
  x.textAlign = 'right'; x.fillText(lines[1], 498, 36); x.textAlign = 'left';
  x.fillStyle = '#ffd36a'; x.font = "32px 'Nirmala UI','Segoe UI'"; x.fillText(lines[2] || '', 14, 92);
  x.textAlign = 'right'; x.fillStyle = '#8fd0ff'; x.fillText(clock, 498, 92); x.textAlign = 'left';
  pids.tex.needsUpdate = true;
}
