// Sweep a 2D cross-section along the route. profile: [[lat, dy], ...] polyline (left to right),
// base(s) gives the reference height. UV: u = distance along profile (m) (or explicit), v = chainage (m, wrapped).
import { color } from '../core/geom.js';

export const VWRAP = 840; // LCM of texture tile lengths -> seamless across chunks
const _f = {};

export function sweep(b, route, s0, s1, ds, profile, opt = {}) {
  const base = opt.base || ((s) => route.frame(s, _f).y);
  const vOff = Math.floor(s0 / VWRAP) * VWRAP;
  const col = opt.color || null;
  const uExplicit = opt.u; // array of explicit u per profile point
  const flip = !!opt.flip;
  // precompute u along profile
  const us = [0];
  for (let i = 1; i < profile.length; i++) us.push(us[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  const n = Math.max(1, Math.ceil((s1 - s0) / ds));
  // for every profile segment build a strip with its own (flat across) normal
  for (let k = 0; k < profile.length - 1; k++) {
    const [la, ya] = profile[k], [lb, yb] = profile[k + 1];
    // segment normal in profile space (lat, y): rotate direction by +90 (pointing "outside" for left-to-right over the top)
    let dl = lb - la, dy = yb - ya;
    const l = Math.hypot(dl, dy) || 1; dl /= l; dy /= l;
    let nl = -dy, ny = dl; // left-to-right over the top -> normal points up
    if (flip) { nl = -nl; ny = -ny; }
    const ua = uExplicit ? uExplicit[k] : us[k], ub = uExplicit ? uExplicit[k + 1] : us[k + 1];
    const first = b.vc;
    for (let j = 0; j <= n; j++) {
      const s = Math.min(s1, s0 + j * ds);
      const f = route.frame(s, _f);
      const y0 = base(s);
      const v = s - vOff;
      const nx = f.rx * nl, nz = f.rz * nl;
      b.vert(f.x + f.rx * la, y0 + ya, f.z + f.rz * la, nx, ny, nz, ua, v, col);
      b.vert(f.x + f.rx * lb, y0 + yb, f.z + f.rz * lb, nx, ny, nz, ub, v, col);
    }
    for (let j = 0; j < n; j++) {
      const a = first + j * 2, c = a + 2;
      // winding: with right vector = +lat, forward = +s, "up" normal => (a, c, a+1) order
      if (!flip) b.i.push(a, a + 1, c, a + 1, c + 1, c);
      else b.i.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
}

// flat ribbon from latA to latB at height y (relative to base), u mapped explicitly
export function ribbon(b, route, s0, s1, ds, latA, latB, dy, opt = {}) {
  const u = opt.u || [0, Math.abs(latB - latA)];
  sweep(b, route, s0, s1, ds, [[latA, dy], [latB, dy]], Object.assign({}, opt, { u }));
}
export { color };
