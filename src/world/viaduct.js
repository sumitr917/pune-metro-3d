// Elevated viaduct (segmental box girder), piers with pier caps, ballastless track, 25 kV overhead catenary.
import * as THREE from 'three';
import { sweep, ribbon } from './sweep.js';
import { mat, color, between } from '../core/geom.js';
import { taperBox, column, cyl } from './shapes.js';
import { TRACK_OFFSET, TRACK_GAUGE } from './route.js';
import { rng } from '../core/util.js';

export const DECK = 0.55;  // rail top -> deck top
export const GIRDER = 2.3; // deck top -> girder soffit
export const SPAN = 30;

const _f = {};
const railHalf = TRACK_GAUGE / 2 + 0.035;

export function buildViaduct(batch, route, s0, s1, opts) {
  const { stationZones, quality } = opts;
  const base = (s) => route.frame(s, _f).y - DECK;
  const inStation = (s) => stationZones.some(([a, b]) => s > a && s < b);
  // split [s0,s1] into open (non-station) intervals
  const pieces = [];
  let a = s0;
  const cuts = stationZones.filter(([za, zb]) => zb > s0 && za < s1).sort((p, q) => p[0] - q[0]);
  for (const [za, zb] of cuts) { if (za > a) pieces.push([a, Math.min(za, s1)]); a = Math.max(a, zb); }
  if (a < s1) pieces.push([a, s1]);

  const C = batch.get('concrete');
  const ds = 3;
  // split every open piece into runs of one structure type (viaduct / open cut / tunnel)
  const runs = [];
  for (const [p0, p1] of pieces) {
    let a0 = p0, m0 = route.mode(p0);
    for (let q = p0 + 2; q < p1; q += 2) { const m = route.mode(q); if (m !== m0) { runs.push([a0, q, m0]); a0 = q; m0 = m; } }
    runs.push([a0, p1, m0]);
  }
  const rail = (s) => route.frame(s, _f).y;
  for (const [p0, p1, mode] of runs) {
    // deck / floor surface (track bed)
    ribbon(batch.get('trackbed'), route, p0, p1, ds, -4.5, 4.5, 0, { base, u: [0, 9] });
    if (mode === 'via') {
      // parapets + cantilever wings (outer surfaces)
      for (const side of [-1, 1]) {
        const pts = side > 0 ? [[4.5, 0.0], [4.55, 1.12], [4.85, 1.05], [4.85, -0.42], [3.0, -0.75], [2.5, -GIRDER], [0, -GIRDER]]
          : [[0, -GIRDER], [-2.5, -GIRDER], [-3.0, -0.75], [-4.85, -0.42], [-4.85, 1.05], [-4.55, 1.12], [-4.5, 0.0]];
        sweep(C, route, p0, p1, ds, pts, { base });
      }
      for (const side of [-1, 1]) ribbon(C, route, p0, p1, ds, side * 4.5, side * 3.75, 0.18, { base, flip: side > 0, color: color(0xa9a59c) });
      // low part of the ramp: solid retaining walls from the ground up to the girder soffit
      const soff = (q) => rail(q) - DECK - GIRDER;
      if (soff(p0) < 5 || soff(p1) < 5) for (const side of [-1, 1]) vwall(C, route, p0, p1, ds, side * 2.5, soff, () => -0.05, side);
    } else if (mode === 'cut') {
      // open cut (U-trough): retaining walls from the floor to just above street level, coping on top
      for (const side of [-1, 1]) {
        vwall(C, route, p0, p1, ds, side * 4.85, () => 1.0, (q) => rail(q) - DECK, -side);
        vwall(C, route, p0, p1, ds, side * 5.25, () => 1.0, () => -0.05, side);
        ribbon(C, route, p0, p1, ds, side < 0 ? -5.25 : 4.85, side < 0 ? -4.85 : 5.25, 1.0, { base: () => 0, color: color(0xb8b3aa) });
        // safety fence on the coping
        if (quality !== 'low') for (let q = Math.ceil(p0 / 2.5) * 2.5; q < p1; q += 2.5) {
          const f = route.frame(q, _f);
          batch.get('metal').box(mat(f.x + f.rx * side * 5.05, 1.75, f.z + f.rz * side * 5.05, Math.atan2(-f.tx, -f.tz)), 0.05, 1.5, 0.05, color(0x5d6a5d));
        }
        wireSweep(batch.get('metal'), route, p0, p1, side * 5.05, 0, 0.025, () => 2.45);
        wireSweep(batch.get('metal'), route, p0, p1, side * 5.05, 0, 0.02, () => 1.6);
      }
    } else {
      // twin-cell tunnel: one arched cell per track, dividing wall between them
      const arch = (c, dir) => { // inner surface, traversed right -> left over the top so normals face inwards
        const pts = [];
        const xr = c + 2.2, xl = c - 2.2;
        pts.push([xr, -DECK], [xr, 3.2]);
        for (let k = 1; k < 12; k++) { const t = Math.PI * k / 12; pts.push([c + 2.2 * Math.cos(t), 3.2 + 2.2 * Math.sin(t)]); }
        pts.push([xl, 3.2], [xl, -DECK]);
        void dir; return pts;
      };
      for (const c of [-2.4, 2.4]) sweep(C, route, p0, p1, ds, arch(c), { base: rail, color: color(0xc9c5bd) });
      // emergency walkways along the outer walls + handrail, cable trays, lights
      for (const side of [-1, 1]) {
        const pts = side > 0 ? [[3.75, -DECK], [3.75, 0.9], [4.6, 0.9]] : [[-4.6, 0.9], [-3.75, 0.9], [-3.75, -DECK]];
        sweep(C, route, p0, p1, ds, pts, { base: rail, color: color(0xa8a49c) });
        wireSweep(batch.get('metal'), route, p0, p1, side * 4.3, 1.95, 0.025);
        for (const h of [2.55, 2.95]) ribbon(batch.get('metal'), route, p0, p1, 6, side < 0 ? -4.6 : 4.3, side < 0 ? -4.3 : 4.6, h, { base: rail, color: color(0x6e7378) });
        for (let q = Math.ceil(p0 / 12) * 12; q < p1; q += 12) {
          const f = route.frame(q, _f);
          batch.get('stationlamp').box(mat(f.x + f.rx * side * 4.52, f.y + 3.45, f.z + f.rz * side * 4.52, Math.atan2(-f.tx, -f.tz)), 0.1, 0.14, 1.2, color(0xfff4e0));
        }
        // rigid overhead conductor bar above each track
        wireSweep(batch.get('metal'), route, p0, p1, side * TRACK_OFFSET, 5.27, 0.05);
      }
      // dividing wall between the cells
      sweep(C, route, p0, p1, ds, [[-0.2, -DECK], [-0.2, 3.2], [0.2, 3.2], [0.2, -DECK]], { base: rail, color: color(0xbdb9b0) });
    }
  }
  // tunnel portals: head wall with arched openings where the open cut meets the tunnel
  for (const [a, b] of route.cuts) for (const q of [a, b]) {
    if (q < s0 || q >= s1 || route.mode(q + 4) !== 'tunnel' && route.mode(q - 4) !== 'tunnel') continue;
    const f = route.frame(q, _f);
    const P = (l, y) => new THREE.Vector3(f.x + f.rx * l, y, f.z + f.rz * l);
    const top = 1.0, crown = f.y + 5.45;
    const face = (pa, pb, pc, pd) => { C.quad(pa, pb, pc, pd, [0, 0, 1, 1], color(0xbfbab1)); C.quad(pd, pc, pb, pa, [0, 0, 1, 1], color(0xbfbab1)); };
    face(P(-5.25, crown), P(5.25, crown), P(5.25, top), P(-5.25, top));          // above the crowns
    for (const c of [-2.4, 2.4]) {                                                // arch spandrels
      let prev = null;
      for (let k = 0; k <= 12; k++) {
        const t = Math.PI * k / 12, l = c + 2.2 * Math.cos(t), y = f.y + 3.2 + 2.2 * Math.sin(t);
        if (prev) face(P(prev[0], prev[1]), P(l, y), P(l, crown), P(prev[0], crown));
        prev = [l, y];
      }
    }
    face(P(-0.2, f.y + 3.2), P(0.2, f.y + 3.2), P(0.2, crown), P(-0.2, crown));
  }

  // ---------------- track: plinths + rails + fastening clips (only off-station; stations build their own plinths too)
  const steel = batch.get('steel');
  const R = rng(Math.floor(s0) * 7 + 3);
  for (const tr of [-1, 1]) {
    const tc = tr * TRACK_OFFSET;
    for (const rs of [-1, 1]) {
      const rl = tc + rs * railHalf;
      // rail: simplified UIC60 section (head, web, foot)
      const rail = [
        [rl - 0.075, -0.17], [rl - 0.075, -0.158], [rl - 0.012, -0.145], [rl - 0.012, -0.045], [rl - 0.036, -0.035], [rl - 0.036, 0.0],
        [rl + 0.036, 0.0], [rl + 0.036, -0.035], [rl + 0.012, -0.045], [rl + 0.012, -0.145], [rl + 0.075, -0.158], [rl + 0.075, -0.17],
      ];
      sweep(steel, route, s0, s1, 4, rail, { base: (s) => route.frame(s, _f).y });
      // plinth under the rail
      const pl = [[rl - 0.3, -DECK], [rl - 0.3, -0.19], [rl + 0.3, -0.19], [rl + 0.3, -DECK]];
      sweep(C, route, s0, s1, 4, pl, { base: (s) => route.frame(s, _f).y, color: color(0x9c9890) });
    }
    // fastening baseplates + clips every 0.65 m (Vossloh-style), merged boxes
    if (quality !== 'low') {
      const clip = batch.get('clips');
      for (let s = Math.ceil(s0 / 0.65) * 0.65; s < s1; s += 0.65) {
        const f = route.frame(s, _f);
        const yaw = Math.atan2(-f.tx, -f.tz);
        for (const rs of [-1, 1]) {
          const rl = tc + rs * railHalf;
          clip.box(mat(f.x + f.rx * rl, f.y - 0.18, f.z + f.rz * rl, yaw), 0.42, 0.025, 0.16, color(0x3a3c3e));
          for (const cs of [-1, 1]) clip.box(mat(f.x + f.rx * (rl + cs * 0.1), f.y - 0.15, f.z + f.rz * (rl + cs * 0.1), yaw), 0.06, 0.05, 0.1, color(0x222426));
        }
      }
    }
  }

  // ---------------- piers
  const k0 = Math.ceil(s0 / SPAN), k1 = Math.floor((s1 - 0.01) / SPAN);
  for (let k = k0; k <= k1; k++) {
    const s = k * SPAN;
    if (inStation(s) || s < 5 || s > route.N - 5) continue;
    const f = route.frame(s, _f);
    const top = f.y - DECK - GIRDER;
    const yaw = Math.atan2(-f.tx, -f.tz);
    const rr = rng(k * 131 + 7);
    const river = route.riverAt(s) < 0;
    const footY = river ? -2 : 0;
    const capH = 1.9;
    const colH = top - capH - footY;
    if (colH < 1.0 || route.mode(s) !== 'via') continue;
    const art = !river && rr() < 0.18;
    const garden = !art && !river && rr() < 0.15;
    const pm = batch.get(art ? 'warli' : 'concrete');
    pm.geom(column(1.05, 0.85, colH, 20), mat(f.x, footY, f.z, yaw));
    if (garden) {
      // vertical garden planters on the pier (Pune Metro beautification)
      const g = batch.get('leaves');
      for (let y = 1.5; y < colH - 1; y += 0.7) for (const sd of [-1, 1]) g.box(mat(f.x + f.tx * sd * 0.9, y, f.z + f.tz * sd * 0.9, yaw), 1.6, 0.5, 0.25, color(0x9fd07a));
    }
    // pier cap (hammerhead) + bearings
    C.geom(taperBox(2.2, 6.4, 1.9, 2.4, capH), mat(f.x, top - capH, f.z, yaw));
    for (const b of [-2.2, 2.2]) for (const e of [-0.6, 0.6]) C.box(mat(f.x + f.rx * b + f.tx * e, top + 0.1, f.z + f.rz * b + f.tz * e, yaw), 0.7, 0.2, 0.5, color(0x6a6a6a));
    // pile cap footing slightly visible in the median
    if (!river) C.box(mat(f.x, 0.06, f.z, yaw), 3.2, 0.12, 2.6, color(0x8a857b));
    // drain pipe down the pier
    batch.get('plastic').geom(cyl(0.08, colH + capH - 0.4, 8), mat(f.x + f.rx * 1.08, footY, f.z + f.rz * 1.08), color(0x3b3b3b));
  }

  // ---------------- overhead catenary (25 kV AC): masts every 45 m, cantilevers, contact + messenger wires
  const W = batch.get('wire');
  const metal = batch.get('metal');
  const mastStep = 45;
  for (let k = Math.ceil(s0 / mastStep); k * mastStep < s1; k++) {
    const s = k * mastStep;
    const f = route.frame(s, _f);
    const yaw = Math.atan2(-f.tx, -f.tz);
    const dT = f.y - DECK;
    const st = inStation(s);
    if (route.mode(s) === 'tunnel' || (st && route.stationAt(s) && route.stationAt(s).ug)) continue;
    for (const side of [-1, 1]) {
      const lat = side * (st ? 2.1 + 1.25 : 4.2);
      if (st) continue; // stations hang the wire from the roof structure
      metal.box(mat(f.x + f.rx * lat, dT + 4.0, f.z + f.rz * lat, yaw), 0.26, 8.0, 0.22, color(0x8b9096));
      const trk = side * TRACK_OFFSET;
      // cantilever tubes
      const pA = new THREE.Vector3(f.x + f.rx * lat, f.y + 6.3, f.z + f.rz * lat);
      const pB = new THREE.Vector3(f.x + f.rx * (trk - side * 0.4), f.y + 6.15, f.z + f.rz * (trk - side * 0.4));
      const pC = new THREE.Vector3(f.x + f.rx * lat, f.y + 5.2, f.z + f.rz * lat);
      const pD = new THREE.Vector3(f.x + f.rx * (trk - side * 0.25), f.y + 5.12, f.z + f.rz * (trk - side * 0.25));
      between(pA, pB, 0.035, metal, 6, color(0x9aa0a6));
      between(pC, pD, 0.03, metal, 6, color(0x9aa0a6));
      between(pA, pC, 0.03, metal, 6, color(0x9aa0a6));
      // insulators (brown porcelain)
      batch.get('plastic').geom(cyl(0.07, 0.45, 8), mat(pC.x + (pD.x - pC.x) * 0.12, pC.y - 0.2, pC.z + (pD.z - pC.z) * 0.12), color(0x5a2e1e));
    }
  }
  // wires: contact wire (5.15 m above rail) and messenger/catenary wire (6.2 m) over each track + droppers
  for (const tr of [-1, 1]) {
    const tc = tr * TRACK_OFFSET;
    wireSweep(W, route, s0, s1, tc, 5.15, 0.012);
    // messenger wire + droppers only in the open (tunnels use the rigid conductor bar)
    let ma = null;
    for (let q = s0; q <= s1; q += 3) {
      const open = q < s1 && route.mode(q) !== 'tunnel';
      if (open && ma === null) ma = q;
      if ((!open || q + 3 > s1) && ma !== null) { wireSweep(W, route, ma, open ? s1 : q, tc, 6.2, 0.01); ma = null; }
    }
    for (let s = Math.ceil(s0 / 9) * 9; s < s1; s += 9) {
      if (route.mode(s) === 'tunnel') continue;
      const f = route.frame(s, _f);
      const p = new THREE.Vector3(f.x + f.rx * tc, f.y + 5.15, f.z + f.rz * tc);
      between(p, new THREE.Vector3(p.x, f.y + 6.2, p.z), 0.006, W, 3);
    }
  }
}

// wires need lateral offsets: helper to sweep at a lateral position
export function wireSweep(b, route, s0, s1, lat, h, r, base) {
  const prof = [[lat - r, h - r], [lat - r, h + r], [lat + r, h + r], [lat + r, h - r], [lat - r, h - r]];
  sweep(b, route, s0, s1, 6, prof, { base: base || ((s) => route.frame(s, _f).y) });
}

// vertical wall along the route at a lateral offset, between yBot(s) and yTop(s) (absolute heights).
// face = +1: faces to the right of the route, -1: faces left
export function vwall(b, route, s0, s1, ds, lat, yTop, yBot, face, col) {
  const n = Math.max(1, Math.ceil((s1 - s0) / ds));
  const f = {};
  const first = b.vc;
  for (let j = 0; j <= n; j++) {
    const s = Math.min(s1, s0 + j * ds);
    route.frame(s, f);
    const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
    const t = yTop(s), bo = Math.min(yBot(s), t);
    b.vert(x, bo, z, f.rx * face, 0, f.rz * face, s % 840, bo, col);
    b.vert(x, t, z, f.rx * face, 0, f.rz * face, s % 840, t, col);
  }
  for (let j = 0; j < n; j++) {
    const a = first + j * 2, c = a + 2;
    if (face > 0) b.i.push(a, c, a + 1, a + 1, c, c + 1);
    else b.i.push(a, a + 1, c, a + 1, c + 1, c);
  }
}
