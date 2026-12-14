// 3-car Pune Metro trains (DMC + TC + DMC), modelled on the real rolling stock:
//  - Line 1 Purple & Line 2 Aqua: Titagarh Firema aluminium cars - gunmetal-silver body, glossy black boxy cab
//    front with a line-colour outline, line-colour stripes under the windows and along the cant rail,
//    vertical LED lamp strips, two-pane windscreen with the evacuation door on the right.
//  - Line 3 Pink: Alstom Metropolis - magenta wrap with a plum window band, rounded cab, panoramic windscreen.
// Built procedurally: extruded body profile, lofted cab front, painted liveries, a sealed cab interior.
import * as THREE from 'three';
import { canvasTex, ANISO } from '../render/painter.js';
import { Builder, mat, color, between } from '../core/geom.js';
import { cyl } from '../world/shapes.js';

export const CAR_LEN = [22.0, 21.4, 22.0];
export const CAR_GAP = 0.4;
export const DOORS = [-7.6, -2.5, 2.6, 7.7]; // door centres along each car (m from car centre)
export const FLOOR = 1.13;
export const BOGIE = 7.6; // bogie centre offset from car centre

// right half body contour (lat, height) from skirt bottom to roof centre. Extra rows at the stripe edges keep the
// vertex-coloured bands sharp, rows at the cab-front rake breakpoints keep the front faces planar.
const HALF = [[1.36, 0.55], [1.43, 0.85], [1.45, 1.0], [1.45, 1.39], [1.45, 1.41], [1.45, 1.49], [1.45, 1.51], [1.45, 1.86], [1.45, 2.4], [1.42, 3.0], [1.37, 3.17], [1.365, 3.19], [1.335, 3.29], [1.33, 3.31], [1.12, 3.56], [0.75, 3.7], [0.3, 3.76], [0, 3.77]];
const PROF = HALF.map(([x, y]) => [-x, y]).concat(HALF.slice().reverse().slice(1));
const MID = (PROF.length - 1) / 2;
const PV = (() => { // arc length from the bottom of each side (symmetric)
  const n = PROF.length, v = new Array(n).fill(0);
  for (let i = 1; i <= MID; i++) v[i] = v[i - 1] + Math.hypot(PROF[i][0] - PROF[i - 1][0], PROF[i][1] - PROF[i - 1][1]);
  for (let i = MID + 1; i < n; i++) v[i] = v[n - 1 - i];
  return v;
})();
const TEX_H = 4.3; // metres of body side covered by the livery texture height
// texture v (metres along the side) of a height y on the body side
function vOf(y) {
  for (let i = 1; i <= MID; i++) {
    const a = PROF[i - 1][1], b = PROF[i][1];
    if (y <= b) return PV[i - 1] + (PV[i] - PV[i - 1]) * Math.min(1, Math.max(0, (y - a) / (b - a)));
  }
  return PV[MID];
}
// body half-width at height y
function halfAt(y) {
  for (let i = 1; i <= MID; i++) if (y <= PROF[i][1]) { const a = PROF[i - 1], b = PROF[i]; return -(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])); }
  return 0;
}

// cab front shapes. rake = how far the front face sits back from the coupler face at a height; r = plan corner radius
const STYLES = {
  titagarh: {
    nose: 1.0, r: 0.3, eyeZ: 1.2, eyeY: 2.64,
    rake: [[0.55, 0.03], [1.0, 0], [1.86, 0], [3.3, 0.2], [3.56, 0.36], [3.7, 0.5], [3.77, 0.6]],
    win: [[-0.92, -0.1, 2.28, 3.27], [0.24, 0.9, 2.3, 3.22]], // driver's pane (left) + window of the evacuation door (right)
    cabDoor: [1.62, 2.38],
  },
  metropolis: {
    nose: 1.6, r: 0.36, eyeZ: 1.55, eyeY: 2.38,
    rake: [[0.55, 0.05], [1.0, 0], [1.86, 0.15], [2.4, 0.34], [3.0, 0.68], [3.3, 0.9], [3.56, 1.05], [3.7, 1.15], [3.77, 1.22]],
    win: [[-1.04, 1.04, 1.92, 3.05]], // panoramic windscreen
    cabDoor: [1.66, 2.38],
  },
};
const SIDE_WIN = [1.72, 2.3]; // cab side (door drop) window, metres from the cab front
const SIDE_WIN_Y = [1.95, 2.75];
const CAB_BACK = 2.42; // cab back wall, metres from the cab front
const EYE_X = -0.42;
function rakeAt(S, y) {
  const R = S.rake;
  if (y <= R[0][0]) return R[0][1];
  for (let i = 1; i < R.length; i++) if (y <= R[i][0]) return R[i - 1][1] + (R[i][1] - R[i - 1][1]) * (y - R[i - 1][0]) / (R[i][0] - R[i - 1][0]);
  return R[R.length - 1][1];
}
const slopeAt = (S, y) => Math.atan((rakeAt(S, y + 0.01) - rakeAt(S, y - 0.01)) / 0.02);
const rowR = (S, ax) => Math.min(S.r, ax * 0.6);
// how far the rounded plan corner sets the front back at lateral |x|
function cornerOff(S, ax) { const d = ax - (1.45 - S.r); return d <= 0 ? 0 : S.r - Math.sqrt(Math.max(0, S.r * S.r - d * d)); }
// half-width of the flat front face at height y
const frontHalf = (S, y) => { const h = halfAt(y); return h - rowR(S, h); };

// ---------------------------------------------------------------- painting helpers
function roundRect(x, X, Y, W, H, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); }
// tinted glass panel with a sky reflection (or lit interior at night)
function glass(x, X, Y, W, H, r, night, tint = '#16222b') {
  const g = x.createLinearGradient(0, Y, 0, Y + H);
  if (night) { g.addColorStop(0, '#fff2d6'); g.addColorStop(0.2, '#efe0bd'); g.addColorStop(1, '#bfae8a'); }
  else { g.addColorStop(0, '#3b4b57'); g.addColorStop(0.25, tint); g.addColorStop(1, '#0b1014'); }
  x.fillStyle = g; roundRect(x, X, Y, W, H, r); x.fill();
  x.save(); roundRect(x, X, Y, W, H, r); x.clip();
  if (!night) {
    x.fillStyle = 'rgba(205,225,240,0.13)';
    x.beginPath(); x.moveTo(X + W * 0.15, Y); x.lineTo(X + W * 0.5, Y); x.lineTo(X + W * 0.2, Y + H); x.lineTo(X - W * 0.15, Y + H); x.fill();
  } else {
    x.fillStyle = 'rgba(70,45,30,0.4)';
    for (let p = 0.15; p < 1; p += 0.3) { const cx = X + W * p; x.beginPath(); x.arc(cx, Y + H * 0.42, H * 0.1, 0, 6.3); x.fill(); x.fillRect(cx - H * 0.15, Y + H * 0.55, H * 0.3, H * 0.5); }
  }
  x.restore();
  x.strokeStyle = 'rgba(0,0,0,0.85)'; x.lineWidth = Math.max(2, H * 0.03); roundRect(x, X, Y, W, H, r); x.stroke();
}
// Pune Metro roundel: multi-coloured ring around a white disc with a train face
function logo(x, cx, cy, r) {
  const g = x.createConicGradient(-Math.PI / 2, cx, cy);
  ['#e5007d', '#8e3a9d', '#00a3e0', '#3cb44b', '#ffc20e', '#f58220', '#e5007d'].forEach((c, i, a) => g.addColorStop(i / (a.length - 1), c));
  x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 6.3); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, cy, r * 0.74, 0, 6.3); x.fill();
  x.fillStyle = '#2a2f36'; roundRect(x, cx - r * 0.36, cy - r * 0.42, r * 0.72, r * 0.7, r * 0.14); x.fill();
  x.fillStyle = '#fff'; x.fillRect(cx - r * 0.26, cy - r * 0.32, r * 0.52, r * 0.24);
  x.beginPath(); x.arc(cx - r * 0.18, cy + r * 0.12, r * 0.06, 0, 6.3); x.arc(cx + r * 0.18, cy + r * 0.12, r * 0.06, 0, 6.3); x.fill();
  x.fillStyle = '#2a2f36'; x.fillRect(cx - r * 0.3, cy + r * 0.32, r * 0.6, r * 0.06);
}

// ---------------------------------------------------------------- livery textures
// The body texture holds both sides of the car: [0, 0.5) = left side (nose on the viewer's left),
// [0.5, 1) = right side (nose on the viewer's right). Layout is mirrored per side, lettering never is.
function liveryTex(style, S, lc, len, isCab, night) {
  const ppm = 96, W = Math.round(len * ppm), H = Math.round(TEX_H * ppm);
  const side = document.createElement('canvas'); side.width = W; side.height = H;
  (style === 'metropolis' ? sideMetropolis : sideTitagarh)(side.getContext('2d'), S, lc, len, isCab, night, ppm, W, H);
  return canvasTex(W * 2, H, (x) => {
    x.drawImage(side, 0, 0);
    x.save(); x.translate(W * 2, 0); x.scale(-1, 1); x.drawImage(side, 0, 0); x.restore();
    const py = (y) => H - vOf(y) * ppm;
    const num = isCab ? 'DMC ' + (style === 'metropolis' ? '3' : '1') + String(Math.floor(len * 37) % 100).padStart(2, '0') : 'TC ' + (style === 'metropolis' ? '3' : '1') + String(Math.floor(len * 13) % 100).padStart(2, '0');
    const ink = style === 'metropolis' ? '#ffffff' : '#2b3036';
    for (const off of [0, W]) {
      // lettering in the window pier between the 2nd and 3rd doors, under the stripe
      const mid = len / 2 + 0.05, px = (u) => off + (off === 0 ? u : len - u) * ppm;
      logo(x, px(mid - 0.9), py(1.22), 0.17 * ppm);
      x.textAlign = 'left'; x.textBaseline = 'middle';
      x.fillStyle = ink; x.font = `bold ${0.22 * ppm}px 'Nirmala UI','Mangal',sans-serif`;
      const l = px(mid - 0.62);
      x.fillText('पुणे मेट्रो', l, py(1.29));
      x.font = `600 ${0.12 * ppm}px 'Segoe UI',Arial`; x.fillText('PUNE METRO', l, py(1.1));
      x.font = `600 ${0.1 * ppm}px 'Segoe UI',Arial`;
      x.fillText(num, px(isCab ? len - 1.6 : len - 1.4), py(1.08));
    }
  });
}
function sideTitagarh(x, S, lc, len, isCab, night, ppm, W, H) {
  const py = (y) => H - vOf(y) * ppm, px = (u) => u * ppm;
  const band = (y0, y1, c) => { x.fillStyle = c; x.fillRect(0, py(y1), W, py(y0) - py(y1)); };
  // brushed aluminium (silver) lower body
  const g = x.createLinearGradient(0, py(1.52), 0, py(0.9));
  g.addColorStop(0, '#c9ced2'); g.addColorStop(1, '#a2a9ae');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let k = 0; k < 500; k++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`; x.fillRect(Math.random() * W, py(1.52) + Math.random() * (py(0.9) - py(1.52)), 60 + Math.random() * 260, 1); }
  // glossy black window zone
  const k = x.createLinearGradient(0, py(3.19), 0, py(1.63));
  k.addColorStop(0, '#22262b'); k.addColorStop(0.3, '#121519'); k.addColorStop(1, '#0d0f12');
  x.fillStyle = k; x.fillRect(0, py(3.19), W, py(1.63) - py(3.19));
  band(0, 0.9, '#1d2023'); // underframe skirt
  band(3.31, 4.4, '#cdd1d4'); // roof
  band(1.52, 1.63, lc); band(3.19, 3.29, lc);
  bodyOpenings(x, S, len, isCab, night, ppm, W, H, py, px, [1.7, 2.98], '#1b262e');
  if (isCab) {
    // the cab end is black all the way down; the stripe sweeps down to the front's band
    const end = S.cabDoor[0] - 0.12;
    x.fillStyle = '#0b0d10'; x.fillRect(0, py(1.63), px(end), py(0.9) - py(1.63));
    const lo = (u) => { const t = Math.min(1, Math.max(0, (u - S.nose + 0.05) / (end - S.nose + 0.1))); const e = t * t * (3 - 2 * t); return [1.4 + 0.12 * e, 1.5 + 0.13 * e]; };
    x.fillStyle = '#0b0d10'; x.fillRect(0, py(1.63), px(end + 0.02), py(1.52) - py(1.63));
    x.fillStyle = lc; x.beginPath();
    for (let u = 0; u <= end + 0.02; u += 0.02) { const [, y1] = lo(u); u ? x.lineTo(px(u), py(y1)) : x.moveTo(px(u), py(y1)); }
    for (let u = end + 0.02; u >= 0; u -= 0.02) x.lineTo(px(u), py(lo(u)[0]));
    x.closePath(); x.fill();
    cabSide(x, S, lc, ppm, py, px, null, null, night);
  }
}
function sideMetropolis(x, S, lc, len, isCab, night, ppm, W, H) {
  const py = (y) => H - vOf(y) * ppm, px = (u) => u * ppm;
  const band = (y0, y1, c) => { x.fillStyle = c; x.fillRect(0, py(y1), W, py(y0) - py(y1)); };
  const g = x.createLinearGradient(0, py(3.31), 0, py(0.9));
  g.addColorStop(0, '#ea2f8c'); g.addColorStop(0.6, '#d81b7a'); g.addColorStop(1, '#bd0f68');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  band(0, 0.9, '#1b1c20');
  band(3.31, 4.4, '#c9cdd0');
  // plum window band with a flowing pattern
  band(1.62, 2.95, '#3b1d4f');
  x.save(); x.beginPath(); x.rect(0, py(2.95), W, py(1.62) - py(2.95)); x.clip();
  for (let u = -2; u < len + 2; u += 0.42) {
    x.fillStyle = 'rgba(160,60,170,0.16)';
    x.beginPath(); x.moveTo(px(u), py(2.95)); x.lineTo(px(u + 0.18), py(2.95)); x.lineTo(px(u + 0.9), py(1.62)); x.lineTo(px(u + 0.72), py(1.62)); x.fill();
  }
  x.restore();
  band(1.6, 1.62, '#f5a3cc'); band(2.95, 2.97, '#f5a3cc');
  bodyOpenings(x, S, len, isCab, night, ppm, W, H, py, px, [1.7, 2.85], '#1b1024');
  if (isCab) {
    cabSide(x, S, lc, ppm, py, px, null, '#2c74de', night);
    // blue swoosh behind the cab
    x.fillStyle = '#2c74de';
    x.beginPath(); x.moveTo(px(S.nose + 0.02), py(3.25)); x.lineTo(px(S.nose + 0.16), py(3.25)); x.lineTo(px(S.nose + 0.06), py(1.0)); x.lineTo(px(S.nose - 0.08), py(1.0)); x.fill();
  }
}
// windows between the doors, open doorways (seen when the leaves slide), door lamps, panel joints
function bodyOpenings(x, S, len, isCab, night, ppm, W, H, py, px, [w0, w1], tint) {
  const doorsU = DOORS.map((d) => d + len / 2);
  const segs = [];
  let a = isCab ? S.cabDoor[1] + 0.25 : 0.8;
  for (const du of doorsU) { segs.push([a, du - 0.95]); a = du + 0.95; }
  segs.push([a, len - 0.8]);
  for (const [s0, s1] of segs) {
    if (s1 - s0 < 0.6) continue;
    const nW = Math.max(1, Math.round((s1 - s0) / 1.75)), ww = (s1 - s0) / nW;
    for (let k = 0; k < nW; k++) glass(x, px(s0 + k * ww + 0.07), py(w1), (ww - 0.14) * ppm, py(w0) - py(w1), 0.09 * ppm, night, tint);
  }
  for (const du of doorsU) {
    x.fillStyle = night ? '#d8ccb0' : '#5d6266';
    x.fillRect(px(du - 0.72), py(3.1), 1.44 * ppm, py(1.0) - py(3.1));
    x.fillStyle = '#202326';
    x.fillRect(px(du - 0.8), py(3.14), 1.6 * ppm, 0.05 * ppm);
    x.fillRect(px(du - 0.8), py(3.14), 0.05 * ppm, py(1.0) - py(3.14)); x.fillRect(px(du + 0.75), py(3.14), 0.05 * ppm, py(1.0) - py(3.14));
    x.fillStyle = '#ffb020'; x.fillRect(px(du - 0.08), py(3.24), 0.16 * ppm, 0.07 * ppm); // door indicator lamp
  }
  x.fillStyle = 'rgba(0,0,0,0.13)';
  for (let k = 1; k < 10; k++) x.fillRect(px((k * len) / 10), py(3.31), 2, py(0.9) - py(3.31));
  x.fillRect(0, py(3.31), W, 2); x.fillRect(0, py(0.9), W, 2);
}
// side of the cab: wrap colour (front colour continuing round the corner), outline, cab door with drop window
function cabSide(x, S, lc, ppm, py, px, wrap, edge, night) {
  const end = S.cabDoor[0] - 0.12;
  if (wrap) {
    x.fillStyle = wrap; x.fillRect(0, py(3.31), px(end), py(0.9) - py(3.31));
    x.fillStyle = lc; x.fillRect(0, py(1.59), px(end), py(1.49) - py(1.59)); x.fillRect(0, py(3.29), px(end), py(3.19) - py(3.29));
  }
  if (edge) { x.fillStyle = edge; x.fillRect(px(end - 0.06), py(3.29), 0.06 * ppm, py(1.49) - py(3.29)); }
  const [d0, d1] = S.cabDoor;
  x.strokeStyle = 'rgba(0,0,0,0.55)'; x.lineWidth = 3;
  roundRect(x, px(d0), py(3.12), (d1 - d0) * ppm, py(1.0) - py(3.12), 0.06 * ppm); x.stroke();
  glass(x, px(SIDE_WIN[0] - 0.02), py(SIDE_WIN_Y[1]), (SIDE_WIN[1] - SIDE_WIN[0] + 0.04) * ppm, py(SIDE_WIN_Y[0]) - py(SIDE_WIN_Y[1]), 0.06 * ppm, false);
  x.fillStyle = '#8d9398'; x.fillRect(px(d1 + 0.05), py(2.6), 0.035 * ppm, 0.9 * ppm); // grab handle
  x.fillStyle = '#2a2d31'; x.fillRect(px(d0 + 0.1), py(1.85), 0.18 * ppm, 0.05 * ppm); // door handle
  void night;
}

function doorTex(style, lc) {
  // one leaf: 0.72 m x 1.98 m, bottom at FLOOR - 0.12
  const ppm = 256 / 1.98, py = (h) => 256 - (h - (FLOOR - 0.12)) * ppm;
  return canvasTex(128, 256, (x) => {
    if (style === 'metropolis') {
      x.fillStyle = '#d81b7a'; x.fillRect(0, 0, 128, 256);
      x.fillStyle = '#3b1d4f'; x.fillRect(0, py(2.95), 128, py(1.62) - py(2.95));
      glass(x, 18, py(2.85), 92, py(1.7) - py(2.85), 10, false, '#1b1024');
    } else {
      const g = x.createLinearGradient(0, py(1.52), 0, 256); g.addColorStop(0, '#c4c9cd'); g.addColorStop(1, '#a3a9ae');
      x.fillStyle = g; x.fillRect(0, 0, 128, 256);
      x.fillStyle = '#121519'; x.fillRect(0, 0, 128, py(1.63));
      x.fillStyle = lc; x.fillRect(0, py(1.63), 128, py(1.52) - py(1.63));
      glass(x, 40, py(2.9), 48, py(1.8) - py(2.9), 12, false, '#2b3a45');
    }
    x.fillStyle = '#26292c'; x.fillRect(0, 0, 4, 256); x.fillRect(124, 0, 4, 256); x.fillRect(0, 0, 128, 3);
  });
}

// cab front texture: covers x in [-1.45, 1.45] (mirrored: seen from the front +x is on the viewer's left), y in [0.5, 3.85]
function frontTex(S, style, lc) {
  const W = 512, H = 600, sx = W / 2.9, sy = H / 3.35;
  const px = (X) => (1.45 - X) * sx, py = (Y) => (3.85 - Y) * sy;
  const R = (X0, X1, Y0, Y1) => [Math.min(px(X0), px(X1)), py(Math.max(Y0, Y1)), Math.abs(X1 - X0) * sx, Math.abs(Y1 - Y0) * sy];
  const outline = (x) => {
    x.beginPath();
    const ys = []; for (let y = 0.55; y < 3.77; y += 0.02) ys.push(y); ys.push(3.77);
    ys.forEach((y, k) => (k ? x.lineTo(px(frontHalf(S, y)), py(y)) : x.moveTo(px(frontHalf(S, y)), py(y))));
    for (let k = ys.length - 1; k >= 0; k--) x.lineTo(px(-frontHalf(S, ys[k])), py(ys[k]));
    x.closePath();
  };
  return canvasTex(W, H, (x) => {
    if (style === 'metropolis') {
      const g = x.createLinearGradient(0, py(3.8), 0, py(0.9)); g.addColorStop(0, '#ea2f8c'); g.addColorStop(1, '#c0106a');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.fillStyle = '#17191c'; x.fillRect(0, py(0.95), W, H);
      for (const s of [-1, 1]) { x.fillStyle = '#0b0c0e'; x.fillRect(...R(s * 0.2, s * 0.9, 0.62, 0.86)); }
      // black mask around the windscreen, lamp clusters
      x.fillStyle = '#0b0d10'; roundRect(x, ...R(-1.14, 1.14, 1.82, 3.14), 0.14 * sx); x.fill();
      for (const s of [-1, 1]) { x.fillStyle = '#121417'; roundRect(x, ...R(s * 0.4, s * 0.98, 1.6, 1.74), 0.03 * sx); x.fill(); }
      const [a, b, c, d] = S.win[0];
      glass(x, ...R(a, b, c, d), 0.12 * sx, false);
      x.fillStyle = '#050505'; x.fillRect(...R(-0.52, 0.52, 2.84, 3.03)); // destination display behind the glass
      x.fillStyle = '#2c74de'; x.fillRect(0, py(1.52), W, 0.035 * sy);
      logo(x, px(0), py(1.28), 0.12 * sx);
      x.save(); outline(x); x.clip(); outline(x); x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 0.05 * sx; x.stroke(); x.restore();
      return;
    }
    // Titagarh: glossy black face with the line-colour outline
    x.fillStyle = '#0b0d10'; x.fillRect(0, 0, W, H);
    const g = x.createLinearGradient(0, py(3.6), 0, py(0.6));
    g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0.05)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (const s of [-1, 1]) { // lower grilles either side of the coupler
      x.fillStyle = '#1b1e22'; roundRect(x, ...R(s * 0.24, s * 0.95, 1.06, 1.3), 5); x.fill();
      x.fillStyle = '#060708'; for (let k = 0; k < 5; k++) x.fillRect(...R(s * 0.27, s * 0.92, 1.09 + k * 0.045, 1.11 + k * 0.045));
    }
    x.fillStyle = lc; x.fillRect(0, py(1.5), W, 0.1 * sy); // band at the top of the skirt
    // evacuation door (train's right = +x): panel outline from the band to near the roof, window in its upper part
    x.strokeStyle = '#2c3137'; x.lineWidth = 3; roundRect(x, ...R(0.02, 1.06, 1.53, 3.38), 0.05 * sx); x.stroke();
    x.fillStyle = '#2c3137'; x.fillRect(...R(0.07, 0.13, 2.0, 2.12)); // door latch
    for (const [a, b, c, d] of S.win) glass(x, ...R(a, b, c, d), 0.06 * sx, false);
    x.fillStyle = '#050505'; roundRect(x, ...R(-0.62, 0.12, 3.42, 3.6), 4); x.fill(); // destination display box
    x.fillStyle = '#d9dde0'; x.beginPath(); x.arc(px(0.62), py(3.5), 0.07 * sx, 0, 6.3); x.fill(); // marker light
    x.fillStyle = '#7d858c'; x.beginPath(); x.arc(px(0.62), py(3.5), 0.045 * sx, 0, 6.3); x.fill();
    for (const s of [-1, 1]) { x.fillStyle = '#16191c'; roundRect(x, ...R(s * 1.035, s * 1.105, 1.92, 2.8), 4); x.fill(); }
    logo(x, px(0.57), py(1.72), 0.12 * sx);
    x.fillStyle = '#d9dde0'; x.font = `bold ${0.06 * sy}px 'Nirmala UI','Mangal',sans-serif`; x.textAlign = 'center'; x.fillText('पुणे मेट्रो', px(0.57), py(1.89));
    x.save(); outline(x); x.clip(); outline(x); x.strokeStyle = lc; x.lineWidth = 0.12 * sx; x.stroke(); x.restore();
  });
}

// ---------------------------------------------------------------- geometry
function bodyGeom(len, noseFront, noseLen) {
  const b = new Builder();
  const P = PROF, n = P.length;
  const z0 = -len / 2 + (noseFront ? noseLen : 0), z1 = len / 2;
  const base = b.vc;
  for (const z of [z0, z1]) {
    for (let i = 0; i < n; i++) {
      const [x, y] = P[i];
      const a = P[Math.max(0, i - 1)], c = P[Math.min(n - 1, i + 1)];
      let nx = c[1] - a[1], ny = -(c[0] - a[0]);
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      // texture holds both sides: left half for x<0 (u grows towards +z), right half for x>=0 (u grows towards -z)
      const u = x < 0 ? (z + len / 2) / len * 0.5 : 0.5 + (len / 2 - z) / len * 0.5;
      b.vert(x, y, z, -nx, -ny, 0, u, PV[i] / TEX_H);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    const a = base + i, bb = base + i + 1, c = base + n + i, d = base + n + i + 1;
    b.i.push(a, c, bb, bb, c, d);
  }
  b.quad(new THREE.Vector3(1.36, 0.55, z1), new THREE.Vector3(-1.36, 0.55, z1), new THREE.Vector3(-1.36, 0.55, z0), new THREE.Vector3(1.36, 0.55, z0), [0, 0, 0.1, 0.1], color(0x222222));
  return b.build();
}
// end cap (gangway end) as a fan
function capGeom(z, facing) {
  const b = new Builder();
  const P = PROF;
  const c = b.vert(0, 2.2, z, 0, 0, facing, 0.5, 0.02);
  const idx = [];
  for (let i = 0; i < P.length; i++) idx.push(b.vert(P[i][0], P[i][1], z, 0, 0, facing, 0.5, 0.02));
  for (let i = 0; i < P.length - 1; i++) {
    if (facing > 0) b.i.push(c, idx[i + 1], idx[i]); else b.i.push(c, idx[i], idx[i + 1]);
  }
  b.i.push(...(facing > 0 ? [c, idx[0], idx[P.length - 1]] : [c, idx[P.length - 1], idx[0]]));
  return b.build();
}
// cab corners: from the body joint (z = zf + nose) round the plan corner to the flat front (vertex coloured)
function noseGeom(S, zf, colAt) {
  const b = new Builder();
  const P = PROF, n = P.length, K = 7;
  const rows = [];
  for (let k = 0; k <= K + 1; k++) {
    const row = [];
    for (let i = 0; i < n; i++) {
      const [x0, y0] = P[i];
      const ax = Math.abs(x0), sg = x0 < 0 ? -1 : 1, ri = rowR(S, ax);
      let x, z;
      if (k === 0) { x = x0; z = zf + S.nose; } else {
        const th = ((k - 1) / K) * Math.PI / 2;
        x = sg * (ax - ri + ri * Math.cos(th)); z = zf + rakeAt(S, y0) + ri - ri * Math.sin(th);
      }
      row.push(b.vert(x, y0, z, 0, 0, -1, 0, 0, colAt(y0)));
    }
    rows.push(row);
  }
  for (let k = 0; k <= K; k++) for (let i = 0; i < n - 1; i++) {
    const a = rows[k][i], c = rows[k][i + 1], d = rows[k + 1][i], e = rows[k + 1][i + 1];
    b.i.push(a, c, d, c, e, d);
  }
  // underside of the cab end
  const dk = color(0x1a1b1d);
  const yb = P[0][1], r0 = rowR(S, 1.36);
  const q = [b.vert(-1.36, yb, zf + S.nose, 0, -1, 0, 0, 0, dk), b.vert(1.36, yb, zf + S.nose, 0, -1, 0, 0, 0, dk), b.vert(1.36 - r0, yb, zf + rakeAt(S, yb), 0, -1, 0, 0, 0, dk), b.vert(-1.36 + r0, yb, zf + rakeAt(S, yb), 0, -1, 0, 0, 0, dk)];
  b.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  const g = b.build();
  g.computeVertexNormals();
  return g;
}
// the flat (raked) front face, textured with frontTex
function frontGeom(S, zf) {
  const b = new Builder();
  const M = 10, rows = [];
  for (let i = 0; i <= MID; i++) {
    const [x0, y] = PROF[i];
    const ax = Math.abs(x0), hw = ax - rowR(S, ax), z = zf + rakeAt(S, y);
    const row = [];
    for (let j = 0; j <= M; j++) {
      const x = -hw + (2 * hw * j) / M;
      row.push(b.vert(x, y, z, 0, 0, -1, (1.45 - x) / 2.9, (y - 0.5) / 3.35));
    }
    rows.push(row);
  }
  for (let i = 0; i < MID; i++) for (let j = 0; j < M; j++) {
    const A = rows[i][j], B = rows[i][j + 1], C = rows[i + 1][j], D = rows[i + 1][j + 1];
    b.i.push(A, C, B, B, C, D);
  }
  const g = b.build();
  g.computeVertexNormals();
  return g;
}

export function destTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { c, t };
}
export function drawDest(d, en, mr) {
  const x = d.c.getContext('2d');
  x.fillStyle = '#050505'; x.fillRect(0, 0, 512, 64);
  x.fillStyle = '#ffae1a'; x.textBaseline = 'middle'; x.textAlign = 'center';
  x.font = "bold 30px 'Nirmala UI','Segoe UI'"; x.fillText(`${mr}  ·  ${en.toUpperCase()}`, 256, 33, 490);
  // LED dot mask
  x.fillStyle = 'rgba(0,0,0,0.45)';
  for (let i = 0; i < 512; i += 4) x.fillRect(i, 0, 1, 64);
  for (let j = 0; j < 64; j += 4) x.fillRect(0, j, 512, 1);
  d.t.needsUpdate = true;
}

function bogieGeom() {
  const b = new Builder();
  const dk = color(0x2a2c2e), gr = color(0x4a4d50), rd = color(0x8a2a1a);
  // side frames
  for (const s of [-1, 1]) {
    b.box(mat(s * 1.0, 0.5, 0), 0.16, 0.3, 2.9, dk);
    b.box(mat(s * 1.0, 0.68, 0), 0.22, 0.12, 1.6, gr);
    // coil springs (primary) as cylinders
    for (const e of [-1.1, 1.1]) b.geom(cyl(0.11, 0.22, 10), mat(s * 1.0, 0.55, e), color(0x6b2a1a));
    // brake units
    for (const e of [-0.6, 0.6]) b.box(mat(s * 0.78, 0.43, e), 0.18, 0.2, 0.25, gr);
  }
  b.box(mat(0, 0.62, 0), 2.0, 0.22, 0.5, dk); // bolster
  // traction motor + gearbox
  for (const e of [-0.65, 0.65]) b.geom(cyl(0.28, 0.9, 12), mat(0.1, 0.43, e, 0, 1, 1, 1, 0, Math.PI / 2).multiply(new THREE.Matrix4().makeTranslation(0, -0.45, 0)), gr);
  // air springs (secondary suspension) black rubber
  for (const s of [-1, 1]) b.geom(cyl(0.26, 0.26, 14), mat(s * 1.0, 0.78, 0), color(0x111111));
  void rd;
  return b.build();
}
function axleGeom() {
  const b = new Builder();
  const steel = color(0x8b8f93), dk = color(0x3a3d40);
  const wheel = new THREE.CylinderGeometry(0.43, 0.43, 0.13, 22).rotateZ(Math.PI / 2);
  for (const s of [-1, 1]) {
    b.geom(wheel, mat(s * 0.7175, 0.43, 0), steel);
    b.geom(new THREE.CylinderGeometry(0.46, 0.46, 0.03, 22).rotateZ(Math.PI / 2), mat(s * 0.66, 0.43, 0), steel); // flange
    // brake disc + hub detail (makes rotation visible)
    b.box(mat(s * 0.79, 0.43, 0), 0.03, 0.62, 0.08, dk);
  }
  b.geom(new THREE.CylinderGeometry(0.08, 0.08, 1.6, 10).rotateZ(Math.PI / 2), mat(0, 0.43, 0), dk);
  return b.build();
}
function pantographGeom() {
  const b = new Builder();
  const m = color(0x6a6e72), ins = color(0x7a3a24);
  b.box(mat(0, 0.12, 0), 1.4, 0.2, 1.6, color(0x3a3d40));
  for (const s of [-0.5, 0.5]) for (const e of [-0.6, 0.6]) b.geom(cyl(0.07, 0.25, 8), mat(s, 0.2, e), ins);
  // single-arm pantograph raised to ~1.38 m
  const p0 = new THREE.Vector3(0, 0.45, 0.6), p1 = new THREE.Vector3(0, 0.95, -0.55), p2 = new THREE.Vector3(0, 1.38, 0.15);
  between(p0, p1, 0.05, b, 8, m); between(p1, p2, 0.04, b, 8, m);
  between(new THREE.Vector3(0, 0.45, 0.45), new THREE.Vector3(0, 0.92, -0.5), 0.02, b, 6, m);
  b.box(mat(0, 1.4, 0.15), 1.75, 0.05, 0.12, color(0x2a2a2a)); // collector head
  for (const s of [-1, 1]) b.box(mat(s * 0.92, 1.36, 0.15, 0, 1, 1, 1, 0, s * 0.5), 0.3, 0.04, 0.1, color(0x2a2a2a));
  return b.build();
}

// ---------------------------------------------------------------- cab interior (driver view)
// A closed shell (front wall with windscreen openings, side walls with the door drop-window, ceiling, floor, back
// wall) so nothing of the outside shows except through the glass, plus a detailed driver's desk.
const DESK_BTNS = [
  // [x, w (m from the driver's edge of the desk), label, colour, lit]
  [-1.2, 0.12, 'DOOR L\nOPEN', 0x35c46a, 1], [-1.06, 0.12, 'DOOR L\nCLOSE', 0xf0b429, 1], [-1.2, 0.3, 'DOOR L\nRELEASE', 0xdfe6ea, 0],
  [0.2, 0.08, 'ATO\nSTART', 0xffffff, 1], [0.2, 0.25, 'ATO\nSTART', 0xffffff, 1], [0.38, 0.08, 'HORN', 0x3a7bd5, 0], [0.38, 0.25, 'RESET', 0xdfe6ea, 0],
  [0.58, 0.1, 'PANTO\nUP', 0x35c46a, 1], [0.72, 0.1, 'PANTO\nDOWN', 0xe2463a, 0], [0.86, 0.1, 'HEAD\nLIGHT', 0xffffff, 1], [1.0, 0.1, 'WIPER', 0xdfe6ea, 0],
  [0.58, 0.26, 'CAB\nLIGHT', 0xffffff, 0], [0.72, 0.26, 'PA', 0x3a7bd5, 0], [0.86, 0.26, 'RADIO', 0x3a7bd5, 0], [1.0, 0.26, 'FAN', 0xdfe6ea, 0],
  [1.2, 0.12, 'DOOR R\nOPEN', 0x35c46a, 1], [1.2, 0.3, 'DOOR R\nCLOSE', 0xf0b429, 1],
];
function deskTex(W, L, lc) {
  const Wc = 1024, Hc = 384;
  const px = (X) => ((X + W) / (2 * W)) * Wc, py = (w) => (1 - w / L) * Hc;
  return canvasTex(Wc, Hc, (x) => {
    x.fillStyle = '#2b2f34'; x.fillRect(0, 0, Wc, Hc);
    for (let k = 0; k < 4000; k++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`; x.fillRect(Math.random() * Wc, Math.random() * Hc, 2, 2); }
    // inlaid panels with screws
    const panel = (X0, X1, w0, w1) => {
      x.fillStyle = '#353a40'; roundRect(x, px(X0), py(w1), px(X1) - px(X0), py(w0) - py(w1), 6); x.fill();
      x.strokeStyle = '#1b1e21'; x.lineWidth = 2; x.stroke();
      x.fillStyle = '#6c737a';
      for (const [a, b] of [[X0 + 0.02, w0 + 0.02], [X1 - 0.02, w0 + 0.02], [X0 + 0.02, w1 - 0.02], [X1 - 0.02, w1 - 0.02]]) { x.beginPath(); x.arc(px(a), py(b), 2.5, 0, 6.3); x.fill(); }
    };
    panel(-1.32, -0.94, 0.03, 0.42); panel(-0.94, -0.62, 0.03, 0.27); panel(0.12, 0.47, 0.02, 0.33); panel(0.48, 1.1, 0.02, 0.36); panel(1.1, 1.32, 0.03, 0.42);
    // master controller gate with the notch scale
    x.fillStyle = '#0d0f11'; roundRect(x, px(-0.82), py(0.25), px(-0.74) - px(-0.82), py(0.05) - py(0.25), 4); x.fill();
    x.fillStyle = '#c9ced3'; x.font = 'bold 11px Segoe UI'; x.textAlign = 'left'; x.textBaseline = 'middle';
    const notches = ['P4', 'P3', 'P2', 'P1', 'C', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'EB'];
    notches.forEach((t, i) => { const w = 0.25 - (i / (notches.length - 1)) * 0.2; x.fillStyle = t === 'C' ? '#ffd23f' : t === 'EB' ? '#ff5b4f' : '#c9ced3'; x.fillText(t, px(-0.73), py(w)); x.fillRect(px(-0.745), py(w) - 0.5, 6, 1); });
    x.fillStyle = '#c9ced3'; x.font = 'bold 12px Segoe UI'; x.fillText('MASTER CONTROLLER', px(-0.93), py(0.29));
    // button bezels + engraved labels
    x.textAlign = 'center'; x.font = 'bold 10px Segoe UI';
    for (const [X, w, label] of DESK_BTNS) {
      x.fillStyle = '#121417'; roundRect(x, px(X) - 15, py(w) - 15, 30, 30, 5); x.fill();
      x.strokeStyle = '#6a7178'; x.lineWidth = 2; x.stroke();
      x.fillStyle = '#d5dade';
      label.split('\n').forEach((t, i) => x.fillText(t, px(X), py(w) + 25 + i * 11));
    }
    // emergency brake label
    x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(px(0.31), py(0.16), 28, 0, 6.3); x.fill();
    x.fillStyle = '#121417'; x.font = 'bold 10px Segoe UI'; x.fillText('EMERGENCY', px(0.31), py(0.16) - 34);
    // line colour trim along the driver's edge
    x.fillStyle = lc; x.fillRect(0, Hc - 6, Wc, 6);
  });
}
// cab lighting: add a share of each surface's own colour as emission, so the cab is evenly lit by its ceiling
// lights whatever the sun does outside (no extra scene lights needed)
const CAB_FILL = { value: 0.32 };
function cabLit(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCabFill = CAB_FILL;
    sh.fragmentShader = 'uniform float uCabFill;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uCabFill;');
  };
  m.customProgramCacheKey = () => 'cabfill';
  return m;
}
function cabInterior(S, style, lc, dmiTex, tcmsTex, cctvTex) {
  const g = new THREE.Group();
  const W = 1.36, FL = FLOOR, CEIL = 3.2, BACK = CAB_BACK, EZ = S.eyeZ;
  const lining = color(0xc9cdd1), liningD = color(0x9fa5ab), dark = color(0x2b2f34), black = color(0x0b0c0e), floorC = color(0x3b3e42), metal = color(0x8c9298);
  const fabric = color(0x26303d), red = color(0xc8201a);
  const fz = (X, Y) => rakeAt(S, Y) + cornerOff(S, Math.abs(X)) + 0.07; // inner face of the front wall
  const shell = new Builder(), glassB = new Builder(), lit = new Builder();
  const uniq = (a) => [...new Set(a.map((v) => +v.toFixed(4)))].sort((p, q) => p - q);
  const inRect = (u, v, r, e = 0) => u > r[0] - e && u < r[1] + e && v > r[2] - e && v < r[3] + e;
  // wall grid: us x vs, pos(u, v) -> [x, y, z]; each cell classified by its centre (a colour, 'glass' or null)
  const grid = (us, vs, pos, cls) => {
    for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < us.length - 1; i++) {
      const u0 = us[i], u1 = us[i + 1], v0 = vs[j], v1 = vs[j + 1];
      const c = cls((u0 + u1) / 2, (v0 + v1) / 2);
      if (!c) continue;
      const B = c === 'glass' ? glassB : shell, col = c === 'glass' ? null : c;
      const k = [pos(u0, v0), pos(u1, v0), pos(u0, v1), pos(u1, v1)].map((p) => B.vert(p[0], p[1], p[2], 0, 0, 1, 0, 0, col));
      B.i.push(k[0], k[1], k[2], k[1], k[3], k[2]);
    }
  };
  const GK = 0.035; // window gasket width
  const rowsY = PROF.slice(0, MID + 1).map((p) => p[1]).filter((y) => y > FL && y < CEIL);
  const xs = uniq([...Array.from({ length: 28 }, (_, i) => -W + (2 * W * i) / 27), ...S.win.flatMap(([a, b]) => [a - GK, a, b, b + GK])]);
  // front wall
  grid(xs, uniq([FL, CEIL, ...rowsY, ...S.win.flatMap(([, , c, d]) => [c - GK, c, d, d + GK])]), (X, Y) => [X, Y, fz(X, Y)], (X, Y) => {
    for (const r of S.win) { if (inRect(X, Y, r)) return 'glass'; if (inRect(X, Y, r, GK)) return black; }
    return Y < 1.9 ? dark : lining;
  });
  // side walls
  const sw = [SIDE_WIN[0], SIDE_WIN[1], SIDE_WIN_Y[0], SIDE_WIN_Y[1]];
  const zs = uniq([0, 0.3, 0.6, 0.9, 1.2, 1.5, BACK, sw[0] - GK, sw[0], sw[1], sw[1] + GK]);
  const ysS = uniq([FL, CEIL, ...rowsY, sw[2] - GK, sw[2], sw[3], sw[3] + GK]);
  for (const s of [-1, 1]) grid(zs, ysS, (Z, Y) => [s * W, Y, Math.max(Z, fz(W, Y))], (Z, Y) => {
    if (inRect(Z, Y, sw)) return 'glass'; if (inRect(Z, Y, sw, GK)) return black;
    return Y < 1.75 ? liningD : lining;
  });
  // ceiling + floor
  const zc = uniq([0, 0.25, 0.5, 0.75, 1.0, 1.3, 1.6, 1.9, 2.2, BACK]);
  grid(xs, zc, (X, Z) => [X, CEIL, Math.max(Z, fz(X, CEIL))], () => lining);
  grid(xs, zc, (X, Z) => [X, FL, Math.max(Z, fz(X, FL))], () => floorC);
  // back wall with the door to the saloon
  shell.box(mat(0, (FL + CEIL) / 2, BACK + 0.03), 2 * W, CEIL - FL, 0.06, lining);
  shell.box(mat(0.42, FL + 1.0, BACK - 0.01), 0.82, 2.0, 0.03, liningD);
  shell.box(mat(0.42, FL + 1.55, BACK - 0.03), 0.4, 0.5, 0.01, black);
  shell.box(mat(0.12, FL + 1.0, BACK - 0.05), 0.03, 0.2, 0.05, metal);
  // ceiling light, air vents, grab rails
  lit.box(mat(0, CEIL - 0.015, 1.45), 0.62, 0.02, 0.9, color(0xe6edf0));
  for (const s of [-1, 1]) shell.box(mat(s * 0.75, CEIL - 0.01, 1.3), 0.32, 0.02, 1.4, color(0x7b8288));
  for (const s of [-1, 1]) between(new THREE.Vector3(s * (W - 0.05), 1.55, sw[1] + 0.12), new THREE.Vector3(s * (W - 0.05), 2.65, sw[1] + 0.12), 0.016, shell, 8, metal);

  // driver's desk: block from the front wall to the driver's edge D, sloping top, kneehole in front of the seat
  const D = EZ - 0.55, T0 = 1.8, T1 = 1.89, zw = fz(0, 1.4), zt = fz(0, T1);
  const blk = (x0, x1, y0, y1, z0, z1, c = dark) => shell.box(mat((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), x1 - x0, y1 - y0, z1 - z0, c);
  blk(-W, -0.92, FL, T0, zw, D); blk(0.12, W, FL, T0, zw, D);
  blk(-0.92, 0.12, 1.5, T0, zw, D); blk(-0.92, 0.12, FL, 1.5, zw, D - 0.5, black);
  shell.box(mat(0, T0 - 0.01, D + 0.01), 2 * W, 0.035, 0.04, metal); // aluminium edge trim
  blk(-0.95, -0.92, FL, 1.5, D - 0.5, D, color(0x22262a)); blk(0.12, 0.15, FL, 1.5, D - 0.5, D, color(0x22262a));
  // desk top (textured)
  const L = Math.hypot(T1 - T0, D - zt);
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.Float32BufferAttribute([-W, T0, D, W, T0, D, -W, T1, zt, W, T1, zt], 3));
  top.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  top.setIndex([0, 1, 2, 1, 3, 2]); top.computeVertexNormals();
  g.add(new THREE.Mesh(top, cabLit(new THREE.MeshStandardMaterial({ map: deskTex(W, L, lc), roughness: 0.62, metalness: 0.15 }))));
  const onDesk = (X, w, h = 0) => { const t = w / L; return new THREE.Vector3(X, T0 + (T1 - T0) * t + h, D + (zt - D) * t); };
  const deskPitch = -Math.atan2(T1 - T0, D - zt); // tilt of the desk top
  // instrument binnacle in front of the driver: face leaning back towards the driver
  const binn = (x0, x1, w, hgt, dep, scr) => {
    const P0 = onDesk((x0 + x1) / 2, w), P1 = P0.clone().add(new THREE.Vector3(0, hgt, -dep));
    const phi = -Math.atan2(dep, hgt), n = new THREE.Vector3(0, -Math.sin(phi), Math.cos(phi));
    const mid = P0.clone().add(P1).multiplyScalar(0.5);
    const c = mid.clone().addScaledVector(n, -0.07);
    shell.box(mat(c.x, c.y, c.z, 0, 1, 1, 1, phi), x1 - x0, Math.hypot(hgt, dep), 0.14, dark);
    const hood = P1.clone().addScaledVector(n, 0.05); // sun hood over the screens
    shell.box(mat(hood.x, hood.y + 0.012, hood.z, 0, 1, 1, 1, phi - 1.35), x1 - x0 + 0.02, 0.13, 0.02, black);
    for (const [sx, tex, sw2] of scr) {
      const sh = sw2 / 1.42;
      const bz = mid.clone().addScaledVector(n, 0.004);
      shell.box(mat(sx, bz.y, bz.z, 0, 1, 1, 1, phi), sw2 + 0.03, sh + 0.03, 0.01, black);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sw2, sh), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      m.position.copy(mid).addScaledVector(n, 0.011); m.position.x = sx; m.rotation.x = phi;
      g.add(m);
      if (tex === dmiTex) g.userData.screen = m;
    }
    // row of indicator lamps under the screens
    for (let k = 0; k < 8; k++) {
      const p = P0.clone().lerp(P1, 0.1).addScaledVector(n, 0.004);
      lit.box(mat(x0 + 0.12 + k * ((x1 - x0 - 0.24) / 7), p.y, p.z, 0, 1, 1, 1, phi), 0.035, 0.018, 0.008, color([0x35c46a, 0x35c46a, 0xf0b429, 0x3a7bd5, 0x35c46a, 0xe2463a, 0x35c46a, 0xdfe6ea][k]));
    }
  };
  binn(-0.98, 0.18, 0.34, 0.26, 0.15, [[-0.43, dmiTex, 0.3], [-0.06, tcmsTex, 0.3]]);
  binn(0.55, 1.12, 0.4, 0.2, 0.12, [[0.84, cctvTex, 0.25]]);
  // push buttons (lit ones glow)
  for (const [X, w, , c, on] of DESK_BTNS) {
    const p = onDesk(X, w, 0.006);
    (on ? lit : shell).geom(cyl(0.017, 0.014, 12), mat(p.x, p.y - 0.006, p.z, 0, 1, 1, 1, deskPitch), color(c));
  }
  // emergency brake mushroom
  { const p = onDesk(0.31, 0.16); shell.geom(cyl(0.028, 0.04, 14), mat(p.x, p.y, p.z), color(0x1a1a1a)); shell.geom(cyl(0.045, 0.03, 18), mat(p.x, p.y + 0.04, p.z), red); }
  // master controller base (handle is animated separately)
  { const p = onDesk(-0.78, 0.15); shell.box(mat(p.x, p.y + 0.02, p.z, 0, 1, 1, 1, deskPitch), 0.16, 0.05, 0.3, color(0x16181b)); }
  // radio handset + cradle on the right
  { const p = onDesk(1.18, 0.5); shell.box(mat(p.x, p.y + 0.03, p.z), 0.12, 0.06, 0.2, black); shell.box(mat(p.x, p.y + 0.075, p.z, 0.1), 0.05, 0.04, 0.22, color(0x22252a)); }
  // driver's seat on a pedestal (height follows the eye), dead-man foot pedal
  const up = S.eyeY - 2.38;
  shell.geom(cyl(0.06, 0.38 + up, 10), mat(EYE_X, FL, EZ + 0.08), metal);
  shell.box(mat(EYE_X, FL + 0.44 + up, EZ + 0.06), 0.52, 0.1, 0.5, fabric);
  shell.box(mat(EYE_X, FL + 0.86 + up, EZ + 0.33, 0, 1, 1, 1, -0.12), 0.5, 0.72, 0.1, fabric);
  shell.box(mat(EYE_X, FL + 1.32 + up, EZ + 0.4, 0, 1, 1, 1, -0.12), 0.3, 0.2, 0.09, fabric);
  for (const s of [-1, 1]) shell.box(mat(EYE_X + s * 0.29, FL + 0.66 + up, EZ + 0.08), 0.05, 0.05, 0.36, color(0x1c1f24));
  shell.box(mat(EYE_X, FL + 0.2 + up * 0.5, D - 0.25, 0, 1, 1, 1, 0.3), 0.4, 0.03, 0.3, metal); // raised footrest
  shell.box(mat(EYE_X, FL + 0.06, D - 0.32, 0, 1, 1, 1, 0.3), 0.32, 0.03, 0.26, black);
  // side console under the right-hand window, fire extinguisher, sun blind roller
  shell.box(mat(W - 0.13, (FL + 1.72) / 2, (D + BACK) / 2 + 0.1), 0.24, 1.72 - FL, BACK - D - 0.3, liningD);
  shell.geom(cyl(0.07, 0.48, 12), mat(-W + 0.14, FL, BACK - 0.14), red);
  for (const [a, b, , d] of S.win) between(new THREE.Vector3(a + 0.03, d + 0.06, fz(a, d + 0.06) + 0.04), new THREE.Vector3(b - 0.03, d + 0.06, fz(b, d + 0.06) + 0.04), 0.025, shell, 10, color(0x3a3f45));

  const geo = shell.build(); geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, cabLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide }))));
  g.add(new THREE.Mesh(lit.build(), new THREE.MeshBasicMaterial({ vertexColors: true })));
  // master controller handle (animated: rotation.x)
  const handle = new THREE.Group();
  const hm = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.17, 10), new THREE.MeshStandardMaterial({ color: 0x8a9096, metalness: 0.8, roughness: 0.3 }));
  hm.position.y = 0.085;
  const knob = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.09, 4, 10).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.45 }));
  knob.position.y = 0.18;
  handle.add(hm, knob);
  handle.position.copy(onDesk(-0.78, 0.15, 0.04));
  g.add(handle);
  g.userData.handle = handle;
  // glass
  const glassGeo = glassB.build(); glassGeo.computeVertexNormals();
  const glassM = new THREE.Mesh(glassGeo, new THREE.MeshPhysicalMaterial({ color: 0xbcd3da, transparent: true, opacity: 0.09, roughness: 0.03, metalness: 0, envMapIntensity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
  g.add(glassM);
  g.userData.glass = glassM;
  // wiper on the driver's pane (sweeps in the glass plane: rotation.z)
  const [wa, wb, wy] = S.win[0];
  const wx = style === 'metropolis' ? -0.98 : wa + 0.06;
  void wb;
  const wiper = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.02, style === 'metropolis' ? 0.9 : 0.74, 0.015), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 }));
  blade.position.y = style === 'metropolis' ? 0.45 : 0.37; wiper.add(blade);
  wiper.position.set(wx, wy + 0.04, fz(wx, wy + 0.04) - 0.1);
  wiper.rotation.x = slopeAt(S, (wy + S.win[0][3]) / 2);
  g.add(wiper);
  g.userData.wiper = wiper;
  return g;
}

function cctvTex() {
  return canvasTex(512, 360, (x) => {
    x.fillStyle = '#05070a'; x.fillRect(0, 0, 512, 360);
    for (let k = 0; k < 4; k++) {
      const X = (k % 2) * 256 + 6, Y = Math.floor(k / 2) * 172 + 16;
      const g = x.createLinearGradient(0, Y, 0, Y + 150); g.addColorStop(0, '#59636b'); g.addColorStop(1, '#2a3036');
      x.fillStyle = g; x.fillRect(X, Y, 244, 150);
      x.fillStyle = '#8a8f93'; x.beginPath(); x.moveTo(X, Y + 150); x.lineTo(X + 110, Y + 60); x.lineTo(X + 140, Y + 60); x.lineTo(X + 244, Y + 150); x.fill();
      x.fillStyle = '#c9b458'; x.fillRect(X + 40, Y + 120, 170, 4);
      for (let p = 0; p < 6; p++) { x.fillStyle = '#1d2024'; x.fillRect(X + 30 + p * 34 + (k * 7) % 13, Y + 70 + (p % 3) * 6, 9, 26); }
      x.fillStyle = '#fff'; x.font = '13px Consolas'; x.fillText(`CAM ${k + 1}  PLATFORM`, X + 6, Y + 14);
    }
  });
}

// ---------------------------------------------------------------- the train
export class TrainModel {
  constructor(line, scene) {
    this.line = line;
    const style = line.id === 'pink' ? 'metropolis' : 'titagarh', S = STYLES[style];
    this.style = style;
    this.group = new THREE.Group();
    scene.add(this.group);
    const lc = line.color;
    this.dayTex = { cab: liveryTex(style, S, lc, CAR_LEN[0], true, false), mid: liveryTex(style, S, lc, CAR_LEN[1], false, false) };
    this.nightTex = { cab: liveryTex(style, S, lc, CAR_LEN[0], true, true), mid: liveryTex(style, S, lc, CAR_LEN[1], false, true) };
    const paint = (map) => new THREE.MeshPhysicalMaterial({ map, roughness: style === 'titagarh' ? 0.38 : 0.3, metalness: style === 'titagarh' ? 0.45 : 0.15, clearcoat: 0.55, clearcoatRoughness: 0.2, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0 });
    this.matCab = paint(this.dayTex.cab);
    this.matMid = paint(this.dayTex.mid);
    for (const t of [this.dayTex.cab, this.dayTex.mid, this.nightTex.cab, this.nightTex.mid]) t.anisotropy = ANISO;
    this.noseMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
    this.frontMat = new THREE.MeshPhysicalMaterial({ map: frontTex(S, style, lc), roughness: 0.2, metalness: 0.15, clearcoat: 0.9, clearcoatRoughness: 0.06 });
    const lcol = new THREE.Color(lc), dkC = new THREE.Color(0x1d2023), blk = new THREE.Color(0x0b0d10), roofC = new THREE.Color(0xcdd1d4);
    const pinkC = new THREE.Color(0xd81b7a), plum = new THREE.Color(0x0b0d10);
    const colAt = style === 'metropolis'
      ? (y) => (y < 0.9 ? dkC : y > 3.3 ? roofC : y >= 1.86 && y <= 3.17 ? plum : pinkC)
      : (y) => (y < 0.9 ? dkC : y > 3.3 ? roofC : (y >= 1.4 && y <= 1.5) || (y >= 3.18 && y <= 3.3) ? lcol : blk);
    const dark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.4 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
    this.cars = [];
    this.axles = [];
    this.dest = destTex();
    this.destMat = new THREE.MeshBasicMaterial({ map: this.dest.t, toneMapped: false });
    this.headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 0.6 });
    this.tailMat = new THREE.MeshStandardMaterial({ color: 0x440000, emissive: 0xff1a0a, emissiveIntensity: 2 });
    this.offMat = new THREE.MeshStandardMaterial({ color: 0xcfd6dc, roughness: 0.1, metalness: 0.5 });
    this.offRed = new THREE.MeshStandardMaterial({ color: 0x3a0806, roughness: 0.2 });
    const bogie = bogieGeom(), axle = axleGeom();
    const doorG = new THREE.BoxGeometry(0.72, 1.98, 0.04).translate(0, 0.99, 0);
    this.doorMat = new THREE.MeshPhysicalMaterial({ map: doorTex(style, lc), roughness: 0.32, metalness: style === 'titagarh' ? 0.4 : 0.15, clearcoat: 0.5 });
    this.doors = new THREE.InstancedMesh(doorG, this.doorMat, 3 * DOORS.length * 2 * 2);
    this.doors.castShadow = true;
    this.doorOpen = { L: 0, R: 0 };

    for (let c = 0; c < 3; c++) {
      const len = CAR_LEN[c];
      const car = new THREE.Group();
      const isLead = c === 0, isTail = c === 2;
      // build lead geometry (nose at -z); trailing car = rotated copy
      const body = new THREE.Mesh(bodyGeom(len, isLead || isTail, S.nose), isLead || isTail ? this.matCab : this.matMid);
      body.castShadow = true; body.receiveShadow = true;
      const inner = new THREE.Group();
      inner.add(body);
      if (isLead || isTail) {
        const zf = -len / 2;
        const nose = new THREE.Group();
        const corner = new THREE.Mesh(noseGeom(S, zf, colAt), this.noseMat);
        const face = new THREE.Mesh(frontGeom(S, zf), this.frontMat);
        corner.castShadow = face.castShadow = true;
        nose.add(corner, face);
        // lamps sit on the raked front face
        const onFront = (o, X, Y) => { o.position.set(X, Y, zf + rakeAt(S, Y) + cornerOff(S, Math.abs(X)) - 0.012); o.rotation.x = slopeAt(S, Y); nose.add(o); };
        for (const s of [-1, 1]) {
          const hl = new THREE.Mesh(style === 'metropolis' ? new THREE.BoxGeometry(0.3, 0.065, 0.03) : new THREE.BoxGeometry(0.05, 0.6, 0.03), isTail ? this.offMat : this.headMat);
          const tl = new THREE.Mesh(style === 'metropolis' ? new THREE.BoxGeometry(0.13, 0.065, 0.03) : new THREE.BoxGeometry(0.05, 0.16, 0.03), isTail ? this.tailMat : this.offRed);
          if (style === 'metropolis') { onFront(hl, s * 0.79, 1.67); onFront(tl, s * 0.49, 1.67); } else { onFront(hl, s * 1.07, 2.5); onFront(tl, s * 1.07, 2.06); }
        }
        const dy = style === 'metropolis' ? 2.935 : 3.51;
        const dm = new THREE.Mesh(new THREE.PlaneGeometry(style === 'metropolis' ? 0.98 : 0.7, style === 'metropolis' ? 0.16 : 0.13), this.destMat);
        dm.position.set(style === 'metropolis' ? 0 : -0.25, dy, zf + rakeAt(S, dy) - 0.014);
        dm.rotation.set(-slopeAt(S, dy), Math.PI, 0, 'YXZ');
        nose.add(dm);
        const cb = new Builder();
        cb.box(mat(0, 0.78, zf + 0.05), 0.22, 0.2, 0.5, color(0x1a1b1d));
        cb.box(mat(0, 0.8, zf - 0.28), 0.46, 0.3, 0.22, color(0xbfc4c8));
        for (const sx of [-0.12, 0.12]) cb.geom(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 16).rotateX(Math.PI / 2), mat(sx, 0.8, zf - 0.42), color(0x2a2c2f));
        const cp = new THREE.Mesh(cb.build(), dark);
        nose.add(cp);
        inner.add(nose);
        inner.userData.nose = nose;
        // gangway end cap at the rear of the cab car
        inner.add(new THREE.Mesh(capGeom(len / 2, 1), capMat));
      } else {
        inner.add(new THREE.Mesh(capGeom(-len / 2, -1), capMat));
        inner.add(new THREE.Mesh(capGeom(len / 2, 1), capMat));
        const panto = new THREE.Mesh(pantographGeom(), dark);
        panto.position.set(0, 3.77, -3.5);
        inner.add(panto);
      }
      // roof AC packages + underframe equipment
      const ac = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.32, 3.2), new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.5, metalness: 0.5 }));
      for (const z of [-5.5, 5.5]) { const a = ac.clone(); a.position.set(0, 3.86, z); a.castShadow = true; inner.add(a); }
      const uf = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.55, 8.5), new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.8 }));
      uf.position.set(0, 0.62, 0); inner.add(uf);
      // gangway bellows
      if (c < 2) {
        const gw = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.3, CAR_GAP + 0.1), capMat);
        gw.position.set(0, 2.15, len / 2 + CAR_GAP / 2); inner.add(gw);
      }
      if (isTail) inner.rotation.y = Math.PI;
      car.add(inner);
      // bogies (in car frame, not rotated)
      for (const e of [-1, 1]) {
        const bg = new THREE.Group();
        bg.add(new THREE.Mesh(bogie, dark));
        for (const a of [-1.25, 1.25]) {
          const ax = new THREE.Mesh(axle, dark);
          ax.position.z = a;
          bg.add(ax);
          this.axles.push(ax);
        }
        bg.position.set(0, 0, e * BOGIE);
        car.add(bg);
      }
      car.userData = { len, inner, isLead, isTail };
      this.group.add(car);
      this.cars.push(car);
    }
    this.group.add(this.doors);
    // headlight beam
    this.spot = new THREE.SpotLight(0xfff2dd, 0, 220, 0.32, 0.6, 1.2);
    this.spot.castShadow = false;
    this.group.add(this.spot, this.spot.target);
    this.spotOn = 0;
    // cab interior attached to the lead car
    const cv = () => { const c = document.createElement('canvas'); c.width = 512; c.height = 360; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return [c, t]; };
    [this.dmiCanvas, this.dmiTex] = cv();
    [this.tcmsCanvas, this.tcmsTex] = cv();
    this.cab = cabInterior(S, style, lc, this.dmiTex, this.tcmsTex, cctvTex());
    this.cab.position.z = -CAR_LEN[0] / 2;
    this.cars[0].userData.inner.add(this.cab);
    this.cab.visible = false;
    // driver's eye in lead-car coordinates
    this.eye = new THREE.Vector3(EYE_X, S.eyeY, -CAR_LEN[0] / 2 + S.eyeZ);
    this.night = -1;
  }
  setNight(f) {
    const n = f > 0.5;
    if (n !== this.nightState) {
      this.nightState = n;
      this.matCab.map = this.matCab.emissiveMap = n ? this.nightTex.cab : this.dayTex.cab;
      this.matMid.map = this.matMid.emissiveMap = n ? this.nightTex.mid : this.dayTex.mid;
      this.matCab.needsUpdate = this.matMid.needsUpdate = true;
    }
    this.matCab.emissiveIntensity = this.matMid.emissiveIntensity = f * 0.22;
    this.headMat.emissiveIntensity = 0.6 + f * 6;
    this.spot.intensity = f * 900;
  }
  setCabView(on) {
    this.cab.visible = on;
    const nose = this.cars[0].userData.inner.userData.nose;
    if (nose) nose.visible = !on;
  }
  // train management screen next to the DMI: consist diagram, doors, traction / brake effort, next stop
  drawTCMS(game) {
    const x = this.tcmsCanvas.getContext('2d'), W = 512, H = 360, P = game.phys, lc = this.line.color;
    x.fillStyle = '#0b1016'; x.fillRect(0, 0, W, H);
    x.fillStyle = lc; x.fillRect(0, 0, W, 34);
    x.fillStyle = '#fff'; x.font = 'bold 18px Segoe UI'; x.textBaseline = 'middle'; x.textAlign = 'left';
    x.fillText(`${this.line.name} · TCMS`, 12, 17);
    x.textAlign = 'right'; x.font = '16px Segoe UI'; x.fillText(game.station ? `→ ${game.station.en}` : '', W - 12, 17);
    // consist: three cars with door states on both sides
    const cw = 150, cy = 92;
    for (let c = 0; c < 3; c++) {
      const X = 16 + c * (cw + 8);
      x.fillStyle = '#1f2a36'; x.strokeStyle = '#8fa3b6'; x.lineWidth = 2;
      x.beginPath(); if (c === 0) { x.moveTo(X + 18, cy - 22); x.lineTo(X + cw, cy - 22); x.lineTo(X + cw, cy + 22); x.lineTo(X, cy + 22); x.lineTo(X, cy - 4); } else if (c === 2) { x.moveTo(X, cy - 22); x.lineTo(X + cw - 18, cy - 22); x.lineTo(X + cw, cy - 4); x.lineTo(X + cw, cy + 22); x.lineTo(X, cy + 22); } else x.rect(X, cy - 22, cw, 44);
      x.closePath(); x.fill(); x.stroke();
      x.fillStyle = '#cfd8e1'; x.font = 'bold 13px Segoe UI'; x.textAlign = 'center';
      x.fillText(c === 1 ? 'TC' : 'DMC', X + cw / 2, cy);
      for (let d = 0; d < 4; d++) for (const [side, yy] of [['L', cy - 30], ['R', cy + 30]]) {
        const open = P.doors[side] > 0.02;
        x.fillStyle = open ? '#ffb020' : '#35d07f';
        x.fillRect(X + 16 + d * 34, yy - 4, 20, 8);
      }
      if (c === 1) { x.strokeStyle = '#cfd8e1'; x.beginPath(); x.moveTo(X + 60, cy - 22); x.lineTo(X + 75, cy - 40); x.lineTo(X + 90, cy - 22); x.stroke(); }
    }
    // effort bars
    const effort = P.notch > 0 ? P.notch / 4 : 0, brake = P.notch < 0 ? -P.notch / 7 : 0;
    x.textAlign = 'left'; x.font = '15px Segoe UI'; x.fillStyle = '#9fb0c2';
    x.fillText('TRACTION', 16, 168); x.fillText('BRAKE', 16, 204);
    x.fillStyle = '#1c2633'; x.fillRect(110, 158, 380, 20); x.fillRect(110, 194, 380, 20);
    x.fillStyle = '#35d07f'; x.fillRect(110, 158, 380 * Math.min(1, effort), 20);
    x.fillStyle = '#ff6a5a'; x.fillRect(110, 194, 380 * Math.min(1, P.eb ? 1 : brake), 20);
    // status lines
    x.font = '16px Segoe UI';
    const rows = [['LINE VOLTAGE', '25.0 kV'], ['PANTOGRAPH', 'UP'], ['AIR SUPPLY', '9.2 bar'], ['DOORS', P.doorsClosed ? 'CLOSED & LOCKED' : 'OPEN']];
    rows.forEach(([k, v], i) => { x.fillStyle = '#9fb0c2'; x.fillText(k, 16, 248 + i * 27); x.fillStyle = i === 3 && !P.doorsClosed ? '#ffb020' : '#e6eef5'; x.fillText(v, 200, 248 + i * 27); });
    this.tcmsTex.needsUpdate = true;
  }
  // place the cars along the route. sFront = chainage of the front coupler. lat = track offset
  place(route, sFront, lat, wheelRot, dirSign = 1) {
    let s = sFront;
    const fA = {}, fB = {};
    const pa = new THREE.Vector3(), pb = new THREE.Vector3();
    for (let c = 0; c < 3; c++) {
      const len = CAR_LEN[c];
      const sc = s - len / 2;
      route.frame(sc - BOGIE * 1, fA); route.frame(sc + BOGIE * 1, fB);
      pa.set(fA.x + fA.rx * lat, fA.y, fA.z + fA.rz * lat);
      pb.set(fB.x + fB.rx * lat, fB.y, fB.z + fB.rz * lat);
      const car = this.cars[c];
      car.position.addVectors(pa, pb).multiplyScalar(0.5);
      const dx = pb.x - pa.x, dz = pb.z - pa.z, dy = pb.y - pa.y;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, Math.hypot(dx, dz));
      car.rotation.set(pitch, yaw, 0, 'YXZ');
      // bogies follow the curve
      const bg = car.children.filter((o) => o.isGroup && o !== car.userData.inner);
      bg.forEach((g, i) => { const f = route.frame(sc + (i === 0 ? BOGIE : -BOGIE), {}); g.rotation.y = Math.atan2(-f.tx, -f.tz) - yaw; });
      s -= len + CAR_GAP;
    }
    for (const ax of this.axles) ax.rotation.x = wheelRot;
    // doors
    const m = new THREE.Matrix4(), q = new THREE.Matrix4();
    let k = 0;
    for (let c = 0; c < 3; c++) {
      const car = this.cars[c];
      car.updateMatrix();
      for (const d0 of DOORS) for (const side of [-1, 1]) {
        const d = car.userData.isTail ? -d0 : d0;
        const open = side < 0 ? this.doorOpen.L : this.doorOpen.R;
        const plug = Math.min(1, open * 4) * 0.06;
        const slide = Math.max(0, (open - 0.15) / 0.85) * 0.7;
        for (const leaf of [-1, 1]) {
          q.makeTranslation(side * (1.465 + plug), FLOOR - 0.12, d + leaf * (0.36 + slide));
          q.multiply(new THREE.Matrix4().makeRotationY(side > 0 ? Math.PI / 2 : -Math.PI / 2));
          m.multiplyMatrices(car.matrix, q);
          this.doors.setMatrixAt(k++, m);
        }
      }
    }
    this.doors.instanceMatrix.needsUpdate = true;
    // headlight spot in front of the lead car
    const lead = this.cars[0];
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(lead.quaternion);
    this.spot.position.copy(lead.position).addScaledVector(fwd, CAR_LEN[0] / 2 + 0.3); this.spot.position.y += 1.3;
    this.spot.target.position.copy(this.spot.position).addScaledVector(fwd, 40); this.spot.target.position.y -= 1.6;
    this.spot.target.updateMatrixWorld();
  }
  drawDMI(fn) { fn(this.dmiCanvas.getContext('2d'), this.dmiCanvas.width, this.dmiCanvas.height); this.dmiTex.needsUpdate = true; }
}
