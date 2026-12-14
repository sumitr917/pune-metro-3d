// Static, built-once scenery: ground, hills, Sahyadri horizon, rivers, distant city skyline.
import * as THREE from 'three';
import { geo, rng, fbm, smoothstep, clamp } from '../core/util.js';
import { HILLS, FAR_HILLS } from '../core/data.js';
import { NEAR_LAT, OPEN, osmLook } from './osmcity.js';
import { buildLandmarks } from './landmarks.js';
import { inPoly } from './route.js';
import { MAT } from '../render/materials.js';
import { TEX } from '../render/textures.js';
import { Batch, mat, color } from '../core/geom.js';
import { tree } from './trees.js';
import { cyl, taperBox, cone } from './shapes.js';

// macro variation + double-scale sampling to hide tiling on large surfaces
function antiTile(m, macroScale = 0.0016) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWPos;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }`)
      .replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec4 tA = texture2D(map, vMapUv);
        vec4 tB = texture2D(map, vMapUv * 0.27 + vec2(0.31, 0.17));
        float mac = vn(vWPos.xz * ${macroScale.toFixed(5)}) * 0.6 + vn(vWPos.xz * ${(macroScale * 4).toFixed(5)}) * 0.4;
        vec4 tex = mix(tA, tB, smoothstep(0.35, 0.65, vn(vWPos.xz*0.02)));
        diffuseColor *= tex;
        diffuseColor.rgb *= mix(vec3(0.82,0.86,0.78), vec3(1.12,1.06,0.98), mac);
      #endif`);
  };
  m.customProgramCacheKey = () => 'antitile' + macroScale;
}

// open the ground over the metro's open cut (ramp down to the tunnel)
function holeGround(m, route) {
  const segs = [];
  for (const [a, b] of route.cuts) {
    const n = Math.max(1, Math.ceil((b - a) / 25));
    for (let k = 0; k < n && segs.length < 16; k++) {
      const p = route.frame(a + (b - a) * k / n, {}), q = route.frame(a + (b - a) * (k + 1) / n, {});
      segs.push(new THREE.Vector4(p.x, p.z, q.x, q.z));
    }
  }
  while (segs.length < 16) segs.push(new THREE.Vector4(1e7, 1e7, 1e7 + 1, 1e7));
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh) => {
    prev(sh);
    sh.uniforms.uHole = { value: segs };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uHole[16];')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      for (int i = 0; i < 16; i++) {
        vec2 a = uHole[i].xy, ba = uHole[i].zw - a, pa = vWPos.xz - a;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        if (length(pa - ba * h) < 5.2) discard;
      }`);
  };
  m.customProgramCacheKey = () => 'antitile-hole';
}

export function buildTerrain(scene, route, quality) {
  const out = new THREE.Group();
  // centre of the line
  let cx = 0, cz = 0;
  for (const st of route.stations) { const p = geo(st.lat, st.lon); cx += p.x; cz += p.z; }
  cx /= route.stations.length; cz /= route.stations.length;
  // ---- ground
  const gm = MAT.ground.clone();
  gm.polygonOffset = true; gm.polygonOffsetFactor = 4; gm.polygonOffsetUnits = 8;
  gm.map = TEX.ground.map; gm.normalMap = TEX.ground.normalMap; gm.roughnessMap = TEX.ground.roughnessMap;
  gm.vertexColors = false;
  antiTile(gm);
  if (route.cuts.length) holeGround(gm, route);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(36000, 36000, 1, 1).rotateX(-Math.PI / 2), gm);
  // world-metre uvs
  const uv = ground.geometry.attributes.uv; const gp = ground.geometry.attributes.position;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, gp.getX(k) + cx, -(gp.getZ(k) + cz));
  ground.position.set(cx, -0.05, cz);
  ground.receiveShadow = true;
  out.add(ground);

  // ---- distance from route (coarse) for flattening hills near the track
  const dRoute = (x, z) => {
    let b = 1e9;
    for (let s = 0; s < route.N; s += 25) { const d = (route.X[s] - x) ** 2 + (route.Z[s] - z) ** 2; if (d < b) b = d; }
    return Math.sqrt(b);
  };
  // ---- hills (rocky scrub, dry grass)
  const hillMat = new THREE.MeshStandardMaterial({ map: TEX.ground.map, normalMap: TEX.ground.normalMap, vertexColors: true, roughness: 1 });
  antiTile(hillMat);
  const B = new Batch();
  for (const h of HILLS) {
    const c = geo(h.lat, h.lon);
    const g = new THREE.CircleGeometry(h.r * 1.25, 64, 0, Math.PI * 2);
    // subdivide radially by building our own grid
    const seg = 70, rings = 26;
    const pos = [], col = [], uvs = [], idx = [];
    for (let r = 0; r <= rings; r++) for (let a = 0; a <= seg; a++) {
      const rr = (r / rings) * h.r * 1.25, ang = (a / seg) * Math.PI * 2;
      const x = c.x + Math.cos(ang) * rr, z = c.z + Math.sin(ang) * rr;
      const n = fbm(x * 0.004, z * 0.004, 4);
      let y = h.h * Math.pow(smoothstep(h.r * 1.25, 0, rr), 1.4) * (0.7 + n * 0.6);
      y *= smoothstep(90, 260, dRoute(x, z));
      pos.push(x, y - 0.3, z);
      uvs.push(x, -z);
      const k = 0.75 + n * 0.4;
      const green = smoothstep(0.45, 0.7, n);
      col.push((0.72 - green * 0.25) * k, (0.66 - green * 0.05) * k, (0.5 - green * 0.2) * k);
    }
    for (let r = 0; r < rings; r++) for (let a = 0; a < seg; a++) {
      const i0 = r * (seg + 1) + a, i1 = i0 + 1, i2 = i0 + seg + 1, i3 = i2 + 1;
      idx.push(i0, i1, i2, i1, i3, i2);
    }
    g.dispose();
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    hg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    hg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    hg.setIndex(idx); hg.computeVertexNormals();
    const hm = new THREE.Mesh(hg, hillMat);
    hm.receiveShadow = true;
    out.add(hm);
    // scrub trees on the hill
    const R = rng(Math.floor(h.r));
    const nTrees = Math.floor((quality === 'low' ? 0.4 : 1) * h.r * 0.12);
    const heightAt = (x, z) => {
      const rr = Math.hypot(x - c.x, z - c.z);
      const n = fbm(x * 0.004, z * 0.004, 4);
      return h.h * Math.pow(smoothstep(h.r * 1.25, 0, rr), 1.4) * (0.7 + n * 0.6) * smoothstep(90, 260, dRoute(x, z)) - 0.3;
    };
    for (let k = 0; k < nTrees; k++) {
      const a = R() * 6.28, rr = Math.sqrt(R()) * h.r;
      const x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
      tree(B, x, z, R() < 0.8 ? 'rain' : 'gulmohar', 0.5 + R() * 0.5, R, 'low', heightAt(x, z) - 0.2);
    }
    if (h.temple) {
      // Parvati temple complex on the hilltop: white temple with shikhara + compound wall
      const top = heightAt(c.x, c.z);
      const w = B.get('concrete');
      w.box(mat(c.x, top + 3, c.z), 40, 6, 26, color(0xe8e2d4));
      w.geom(taperBox(12, 2, 12, 2, 18), mat(c.x, top + 6, c.z), color(0xf2ede2));
      w.geom(cone(1.2, 0.1, 5, 8), mat(c.x, top + 24, c.z), color(0xc9a54a));
      for (const [ox, oz] of [[-14, -8], [14, -8], [-14, 8], [14, 8]]) w.geom(taperBox(5, 1, 5, 1, 9), mat(c.x + ox, top + 6, c.z + oz), color(0xece6da));
    }
  }
  const hillTrees = B.toGroup(MAT);
  hillTrees.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  out.add(hillTrees);

  // ---- Sahyadri ranges on the horizon (no fog; manual aerial perspective)
  const farMat = new THREE.MeshLambertMaterial({ color: 0x6a7266, fog: false });
  out.userData.farMat = farMat;
  for (const h of FAR_HILLS) {
    const c = geo(h.lat, h.lon);
    const g = new THREE.CircleGeometry(h.r, 48, 0, Math.PI * 2);
    const seg = 48, rings = 14, pos = [], idx = [];
    for (let r = 0; r <= rings; r++) for (let a = 0; a <= seg; a++) {
      const rr = (r / rings) * h.r, ang = (a / seg) * Math.PI * 2;
      const x = c.x + Math.cos(ang) * rr, z = c.z + Math.sin(ang) * rr;
      const n = fbm(x * 0.0006, z * 0.0006, 5);
      const ridge = 1 - Math.abs(fbm(x * 0.0004 + 9, z * 0.0004, 3) - 0.5) * 2;
      pos.push(x, h.h * Math.pow(smoothstep(h.r, 0, rr), 1.1) * (0.45 + n * 0.6 + ridge * 0.25) - 2, z);
    }
    for (let r = 0; r < rings; r++) for (let a = 0; a < seg; a++) {
      const i0 = r * (seg + 1) + a, i1 = i0 + 1, i2 = i0 + seg + 1, i3 = i2 + 1;
      idx.push(i0, i1, i2, i1, i3, i2);
    }
    g.dispose();
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    fg.setIndex(idx); fg.computeVertexNormals();
    out.add(new THREE.Mesh(fg, farMat));
  }

  // ---- rivers & canals (map centre lines with measured widths): murky water, muddy banks, hyacinth; lakes
  const waterB = new THREE.BufferGeometry();
  const wp = [], wi = [], wu = [], bankB = new Batch();
  const R = rng(17);
  const nearLine = (x, z) => route.cGrid.at(x, z).length > 0; // within ~450-600 m of the line
  let nTrees = 0;
  for (const r of route.rivers) {
    // subdivide to <= 20 m, widths interpolated
    const P = [];
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1], k = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 20));
      for (let j = 0; j < k; j++) P.push({ x: a.x + (b.x - a.x) * j / k, z: a.z + (b.z - a.z) * j / k, w: a.w + (b.w - a.w) * j / k });
    }
    P.push(r.pts[r.pts.length - 1]);
    const n = P.length - 1;
    const base = wp.length / 3;
    for (let i = 0; i <= n; i++) {
      const p = P[i], q = P[Math.min(n, i + 1)], o = P[Math.max(0, i - 1)];
      let tx = q.x - o.x, tz = q.z - o.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const w = p.w / 2 * (r.canal ? 1 : 0.95 + 0.1 * Math.sin(i * 0.7));
      wp.push(p.x - tz * w, 0.06, p.z + tx * w, p.x + tz * w, 0.06, p.z - tx * w);
      wu.push(p.x - tz * w, p.z + tx * w, p.x + tz * w, p.z - tx * w);
      if (i < n) { const a = base + i * 2; wi.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      if (!nearLine(p.x, p.z) || i % 2) continue;
      // banks
      for (const sd of [-1, 1]) {
        const bx = p.x - tz * sd * (w + (r.canal ? 0.6 : 5)), bz = p.z + tx * sd * (w + (r.canal ? 0.6 : 5));
        if (r.canal) bankB.get('concrete').box(mat(bx, 0.15, bz, Math.atan2(tx, tz)), 1.2, 0.5, 42, color(0xb8b2a6));
        else {
          bankB.get('ground').box(mat(bx, 0.03, bz, Math.atan2(tx, tz)), 12, 0.04, 44, color(0x6e6455));
          const ex = p.x - tz * sd * (w + 9 + R() * 8), ez = p.z + tx * sd * (w + 9 + R() * 8);
          if (R() < 0.6 && route.roadDist(ex, ez) > 2 && !(route.osm && route.osm.occupied(ex, ez, 2))) { tree(bankB, ex, ez, R() < 0.3 ? 'palm' : 'rain', 0.8 + R() * 0.5, R, quality); nTrees++; }
        }
      }
      // hyacinth clumps
      if (!r.canal && R() < 0.6) {
        const off = (R() - 0.5) * w * 1.6;
        bankB.get('hyacinth').box(mat(p.x - tz * off, 0.08, p.z + tx * off, R() * 6), 4 + R() * 10, 0.08, 3 + R() * 8, color(0xffffff).multiplyScalar(0.7 + R() * 0.5));
      }
    }
  }
  // lakes and ponds
  for (const lk of route.lakes) {
    const tris = THREE.ShapeUtils.triangulateShape(lk.pts.map((p) => new THREE.Vector2(p.x, p.z)), []);
    const base = wp.length / 3;
    for (const p of lk.pts) { wp.push(p.x, 0.06, p.z); wu.push(p.x, p.z); }
    for (const [a, b2, c] of tris) wi.push(base + a, base + c, base + b2);
  }
  waterB.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  waterB.setAttribute('uv', new THREE.Float32BufferAttribute(wu, 2));
  waterB.setIndex(wi); waterB.computeVertexNormals();
  // the river ribbon and polygons wind either way: make every face point up
  const nrm = waterB.attributes.normal; for (let k = 0; k < nrm.count; k++) nrm.setXYZ(k, 0, 1, 0);
  const wmat = MAT.water.clone(); wmat.side = THREE.DoubleSide;
  const water = new THREE.Mesh(waterB, wmat);
  water.receiveShadow = true;
  out.add(water);
  out.add(bankB.toGroup(MAT));

  // ---- the real street network, land use and landmarks around the line
  out.add(mapGround(route, quality));

  // ---- distant city: instanced building blocks around the corridor
  out.add(farCity(route, quality, cx, cz));
  scene.add(out);
  return out;
}

function farCity(route, quality, cx, cz) {
  const grp = new THREE.Group();
  const styles = ['fac_apt', 'fac_apt2', 'fac_tower', 'fac_glass', 'fac_old'];
  const lists = Object.fromEntries(styles.map((s) => [s, []]));
  const R = rng(99);
  const step = quality === 'low' ? 60 : quality === 'medium' ? 52 : 46;
  const ext = 3200;
  // bounding box of the route
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let s = 0; s < route.N; s += 50) { minX = Math.min(minX, route.X[s]); maxX = Math.max(maxX, route.X[s]); minZ = Math.min(minZ, route.Z[s]); maxZ = Math.max(maxZ, route.Z[s]); }
  // coarse route distance grid
  const near = (x, z) => {
    let b = 1e9, bs = 0;
    for (let s = 0; s < route.N; s += 30) { const d = (route.X[s] - x) ** 2 + (route.Z[s] - z) ** 2; if (d < b) { b = d; bs = s; } }
    return [Math.sqrt(b), bs];
  };
  for (let x = minX - ext; x < maxX + ext; x += step) for (let z = minZ - ext; z < maxZ + ext; z += step) {
    const px = x + (R() - 0.5) * step * 0.6, pz = z + (R() - 0.5) * step * 0.6;
    const [d, s] = near(px, pz);
    if (d < 115 || d > ext) continue;
    if (R() > 0.85 - d / ext * 0.45) continue;
    if (route.riverDist(px, pz) < 30 || route.inLake(px, pz, 10)) continue;
    const osm = route.osm;
    if (osm && (osm.inLandmark(px, pz, 25) || OPEN.has(osm.landAt(px, pz)) || (d < 420 && (osm.occupied(px, pz, 14) || route.roadDist(px, pz) < 10)))) continue;
    let hill = false;
    for (const h of HILLS) { const c = geo(h.lat, h.lon); if (Math.hypot(px - c.x, pz - c.z) < h.r * 0.95) hill = true; }
    if (hill) continue;
    // district of the nearest station drives typology
    let dist = 'residential', bd = 1e9;
    for (const st of route.stations) { const dd = Math.abs(st.s - s); if (dd < bd) { bd = dd; dist = st.district; } }
    let style, fl;
    if (dist === 'highrise' || dist === 'it') { style = R() < 0.6 ? 'fac_tower' : R() < 0.5 ? 'fac_glass' : 'fac_apt2'; fl = 6 + Math.floor(R() * 18); }
    else if (dist === 'peth') { style = R() < 0.6 ? 'fac_old' : 'fac_apt'; fl = 2 + Math.floor(R() * 4); }
    else { style = R() < 0.42 ? 'fac_apt' : R() < 0.7 ? 'fac_apt2' : R() < 0.85 ? 'fac_old' : 'fac_tower'; fl = 3 + Math.floor(R() * (style === 'fac_tower' ? 14 : 6)); }
    const w = 12 + R() * 22, dd2 = 10 + R() * 18, hgt = fl * 3 + 1;
    lists[style].push([px, pz, w, hgt, dd2, R() * Math.PI, R()]);
  }
  // mapped buildings beyond the detailed corridor
  if (route.osm) for (const b of route.osm.blds) {
    if (b.near < NEAR_LAT) continue;
    let dist = 'residential', bd = 1e9;
    for (const st of route.stations) { const dd = Math.abs(st.s - b.s); if (dd < bd) { bd = dd; dist = st.district; } }
    const { floors, style, R: BR } = osmLook(b, dist);
    const st = style === 'fac_peth' ? 'fac_old' : style;
    lists[st].push([b.x, b.z, b.w, floors * 3 + 1, b.d, -b.a, BR()]);
  }
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const tmp = new THREE.Object3D();
  const PAINT = [0xf2ead8, 0xf5e6c4, 0xf0d9c8, 0xdfe7ea, 0xe4ead8, 0xf7f3ea, 0xe9d7b0];
  for (const st of styles) {
    const L = lists[st];
    if (!L.length) continue;
    const m = new THREE.MeshStandardMaterial({ map: MAT[st].map, emissiveMap: MAT[st].emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.9 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef USE_INSTANCING
          vec3 iS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vec2 sc = abs(normal.x) > 0.5 ? iS.zy : (abs(normal.y) > 0.5 ? vec2(0.02) : iS.xy);
          vec2 buv = uv * sc;
          #ifdef USE_MAP
            vMapUv = (mapTransform * vec3(buv, 1.0)).xy;
          #endif
          #ifdef USE_EMISSIVEMAP
            vEmissiveMapUv = (emissiveMapTransform * vec3(buv, 1.0)).xy;
          #endif
        #endif`);
    };
    m.customProgramCacheKey = () => 'farcity';
    const im = new THREE.InstancedMesh(box, m, L.length);
    const c = new THREE.Color();
    L.forEach(([x, z, w, h, d, yaw, r], i) => {
      tmp.position.set(x, 0, z); tmp.rotation.set(0, yaw, 0); tmp.scale.set(w, h, d); tmp.updateMatrix();
      im.setMatrixAt(i, tmp.matrix);
      c.set(PAINT[Math.floor(r * PAINT.length)]);
      if (st === 'fac_glass' || st === 'fac_tower') c.setRGB(1, 1, 1);
      im.setColorAt(i, c.multiplyScalar(0.85 + r * 0.2));
    });
    im.castShadow = false; im.receiveShadow = false;
    im.computeBoundingSphere();
    grp.add(im);
    grp.userData[st] = m;
  }
  grp.userData.isFarCity = true;
  return grp;
}

// ---------------------------------------------------------------- map ground: real roads (with bridges & flyovers), land use, landmarks
const LU_LOOK = { 1: ['median', 0xb3c78c], 2: ['median', 0x7f9a62], 3: ['ground', 0xa89a6c], 4: ['median', 0xa3c47c], 5: ['trackbed', 0x9a9284], 6: ['ground', 0xb59c7c], 7: ['median', 0xa2ad7c], 8: ['median', 0xbccd98] };
function mapGround(route, quality) {
  const grp = new THREE.Group();
  const B = new Batch();
  const R = rng(4242);
  const osm = route.osm;
  const near = (x, z) => route.cGrid.at(x, z).length > 0;
  // --- roads: flat ribbons, clipped where the main road under the line is modelled in detail
  const rb = new Batch();
  const clipped = (x, z) => { const L = route.locate(x, z); return L && Math.abs(L.lat) < 15.9 && route.roadAt(L.s); };
  const strip = (pts, w, y, cls) => {
    const road = rb.get(cls === 4 ? 'road2' : 'road');
    const v0 = road.vc;
    let along = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      if (i) along += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      const h = y + (p.h || 0);
      road.vert(p.x - tz * w / 2, h, p.z + tx * w / 2, 0, 1, 0, 0, along, null);
      road.vert(p.x + tz * w / 2, h, p.z - tx * w / 2, 0, 1, 0, w, along, null);
    }
    for (let i = 0; i < pts.length - 1; i++) { const a = v0 + i * 2; road.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  };
  for (const r of route.roads) {
    // densify (6 m), height profile for bridges/flyovers (ramps at <= 6 %)
    const P = [];
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1], k = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 6));
      for (let j = 0; j < k; j++) P.push({ x: a.x + (b.x - a.x) * j / k, z: a.z + (b.z - a.z) * j / k });
    }
    P.push({ x: r.pts[r.pts.length - 1].x, z: r.pts[r.pts.length - 1].z });
    if (r.bridge) {
      let L = 0; const cum = P.map((p, i) => (i ? (L += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z)) : 0));
      const top = 4.5 + 1.5 * Math.max(0, r.layer - 1);
      P.forEach((p, i) => { p.h = Math.min(top, 0.06 * Math.min(cum[i], L - cum[i])); });
    }
    // split into runs outside the detailed corridor road
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        strip(run, r.w, -0.012 + (r.cls === 4 ? -0.004 : 0), r.cls);
        if (r.bridge) bridgeDeck(B, run, r.w);
      }
      run = [];
    };
    for (const p of P) { if (clipped(p.x, p.z) && !(p.h > 2)) { if (run.length) { run.push(p); flush(); } } else { if (!run.length && p !== P[0]) { const pv = P[P.indexOf(p) - 1]; if (pv) run.push(pv); } run.push(p); } }
    flush();
  }
  const rg = rb.toGroup({ road: roadMat(MAT.asphalt, 1), road2: roadMat(MAT.asphalt, 1.5) }, { noCast: ['road', 'road2'] });
  grp.add(rg);
  // --- land use: lawns, groves, fields, sports grounds, railway yards
  const lb = new Batch();
  let trees = 0;
  const maxTrees = { low: 500, medium: 1100, high: 1800, ultra: 2600 }[quality] || 1100;
  if (osm) for (const p of osm.land) {
    if (!p.pts.some((q) => near(q.x, q.z))) continue;
    const [m, col] = LU_LOOK[p.kind] || [];
    if (!m) continue;
    const tris = THREE.ShapeUtils.triangulateShape(p.pts.map((q) => new THREE.Vector2(q.x, q.z)), []);
    const bb = lb.get('lu_' + m), v0 = bb.vc;
    const c = color(col).multiplyScalar(0.92 + R() * 0.12);
    for (const q of p.pts) bb.vert(q.x, -0.03, q.z, 0, 1, 0, q.x, q.z, c);
    for (const [a, b2, c2] of tris) bb.i.push(v0 + a, v0 + c2, v0 + b2);
    // trees
    const dens = { 1: 1 / 500, 2: 1 / 160, 7: 1 / 500, 8: 1 / 900 }[p.kind];
    if (!dens) continue;
    const [x0, z0, x1, z1] = p.box;
    const n = Math.min(80, Math.round((x1 - x0) * (z1 - z0) * dens));
    for (let k = 0; k < n && trees < maxTrees; k++) {
      const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0);
      if (!inPoly(p.pts, x, z) || !near(x, z)) continue;
      const L = route.locate(x, z);
      if (!L || Math.abs(L.lat) < 18 || route.roadDist(x, z) < 2 || osm.occupied(x, z, 2) || route.riverDist(x, z) < 2) continue;
      tree(lb, x, z, p.kind === 2 ? (R() < 0.5 ? 'rain' : 'ashoka') : R() < 0.3 ? 'gulmohar' : 'rain', 0.8 + R() * 0.6, R, quality);
      trees++;
    }
  }
  const luMats = {};
  for (const k of ['median', 'ground', 'trackbed']) { const mm = MAT[k].clone(); mm.vertexColors = true; mm.polygonOffset = true; mm.polygonOffsetFactor = 2; mm.polygonOffsetUnits = 4; luMats['lu_' + k] = mm; }
  grp.add(lb.toGroup(Object.assign({}, MAT, luMats), { noCast: ['lu_median', 'lu_ground', 'lu_trackbed'] }));
  // --- landmarks
  if (osm) buildLandmarks(B, osm.landmarks);
  grp.add(B.toGroup(MAT));
  return grp;
}
function roadMat(base, scale) {
  const m = base.clone();
  m.vertexColors = false;
  m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 2;
  if (scale !== 1) m.color = new THREE.Color(0.93, 0.92, 0.9);
  return m;
}
// bridge / flyover: deck slab, parapets and piers under a raised road run
function bridgeDeck(B, run, w) {
  const c = B.get('concrete');
  for (let i = 0; i < run.length - 1; i++) {
    const a = run[i], b = run[i + 1];
    if (!(a.h > 0.3 || b.h > 0.3)) continue;
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz), pitch = -Math.atan2((b.h || 0) - (a.h || 0), l);
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = ((a.h || 0) + (b.h || 0)) / 2;
    c.box(mat(mx, my - 0.6, mz, yaw, 1, 1, 1, pitch), w + 0.6, 1.1, l + 0.05, color(0xbdb6aa));
    for (const s of [-1, 1]) c.box(mat(mx + Math.cos(yaw) * s * (w / 2 + 0.15), my + 0.45, mz - Math.sin(yaw) * s * (w / 2 + 0.15), yaw, 1, 1, 1, pitch), 0.3, 0.9, l + 0.05, color(0xd6d0c4));
    if (i % 4 === 0 && my > 2) c.box(mat(mx, (my - 1.1) / 2, mz, yaw), Math.min(w, 8), my - 1.1, 1.4, color(0xb0a99c));
  }
}
