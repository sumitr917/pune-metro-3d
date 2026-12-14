// Reusable primitive shapes with metre-scaled UVs
import * as THREE from 'three';

// recompute UVs by planar projection on the dominant normal axis (metres)
export function planarUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let k = 0; k < p.count; k++) {
    const ax = Math.abs(n.getX(k)), ay = Math.abs(n.getY(k)), az = Math.abs(n.getZ(k));
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    if (ay >= ax && ay >= az) uv.setXY(k, x, z);
    else if (ax >= az) uv.setXY(k, -z * Math.sign(n.getX(k)), y);
    else uv.setXY(k, x * Math.sign(n.getZ(k)), y);
  }
  return g;
}

const cache = new Map();
function cached(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

// tapered box: bottom (wb x db) to top (wt x dt), height h, base at y=0
export function taperBox(wb, wt, db, dt, h) {
  return cached(`tb${wb}|${wt}|${db}|${dt}|${h}`, () => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const top = p.getY(k) > 0;
      p.setXYZ(k, p.getX(k) * (top ? wt : wb), top ? h : 0, p.getZ(k) * (top ? dt : db));
    }
    g.computeVertexNormals();
    // box faces are separate so normals stay flat
    return planarUV(g);
  });
}
// oval column (rounded pier) with metre uvs, base at y=0
export function column(rx, rz, h, seg = 16) {
  return cached(`col${rx}|${rz}|${h}|${seg}`, () => {
    const g = new THREE.CylinderGeometry(1, 1, h, seg, 1, false);
    g.translate(0, h / 2, 0);
    g.scale(rx, 1, rz);
    g.computeVertexNormals();
    const uv = g.attributes.uv, p = g.attributes.position;
    const per = Math.PI * (rx + rz);
    for (let k = 0; k < uv.count; k++) {
      const y = p.getY(k);
      if (Math.abs(g.attributes.normal.getY(k)) > 0.5) uv.setXY(k, p.getX(k), p.getZ(k));
      else uv.setXY(k, uv.getX(k) * per, y);
    }
    return g;
  });
}
export function cyl(r, h, seg = 10, open = false) {
  return cached(`cy${r}|${h}|${seg}|${open}`, () => {
    const g = new THREE.CylinderGeometry(r, r, h, seg, 1, open);
    g.translate(0, h / 2, 0);
    const uv = g.attributes.uv, n = g.attributes.normal, p = g.attributes.position;
    for (let k = 0; k < uv.count; k++) {
      if (Math.abs(n.getY(k)) > 0.5) uv.setXY(k, p.getX(k), p.getZ(k));
      else uv.setXY(k, uv.getX(k) * Math.PI * 2 * r, p.getY(k));
    }
    return g;
  });
}
export function cone(r0, r1, h, seg = 10) {
  return cached(`co${r0}|${r1}|${h}|${seg}`, () => {
    const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, false);
    g.translate(0, h / 2, 0);
    return g;
  });
}
export function sphere(r, ws = 10, hs = 8) {
  return cached(`sp${r}|${ws}|${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
}
// a vertical quad (plane) facing +Z with uv 0..1 (for atlas cells, remapped by caller)
export function plane(w, h) {
  return cached(`pl${w}|${h}`, () => new THREE.PlaneGeometry(w, h));
}
// plane with a sub-rectangle of an atlas
export function atlasPlane(w, h, u0, v0, u1, v1) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * (u1 - u0), v0 + uv.getY(k) * (v1 - v0));
  return g;
}
