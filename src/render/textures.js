// Procedural PBR texture library. Everything is generated at load time - no image files, fully offline.
import * as THREE from 'three';
import { TexPainter, canvasTex, nsample, rgba, ANISO } from './painter.js';
import { rng, hash2 } from '../core/util.js';
import { SHOP_NAMES } from '../core/data.js';

export const TEX = {};

const steps = [];
const add = (name, fn) => steps.push([name, fn]);

// ---------------------------------------------------------------- concrete (viaduct, piers, parapets)
add('concrete', () => {
  const T = new TexPainter(1024, 1024, 4, 4, { base: '#b9b6ae', baseH: 0.5, baseR: 0.88 });
  // formwork panel joints + tie holes
  for (let y = 0; y <= 4; y += 1.2) T.rect(0, y, 4, 0.012, { col: '#a4a199', h: 0.42 });
  for (let x = 0; x <= 4; x += 2) T.rect(x, 0, 0.012, 4, { col: '#a6a39b', h: 0.42 });
  const R = rng(11);
  for (let x = 0.3; x < 4; x += 0.6) for (let y = 0.3; y < 4; y += 0.6) if (R() < 0.7) T.rect(x, y, 0.025, 0.025, { col: '#8e8b84', h: 0.3 });
  // monsoon rain streaks (water staining running down)
  for (let i = 0; i < 70; i++) T.streak(R() * 4, 4 - R() * 0.6, 0.02 + R() * 0.12, 0.8 + R() * 3, R() < 0.6 ? '#585448' : '#3d3c36', 0.08 + R() * 0.2);
  for (let i = 0; i < 25; i++) { const x = R() * 4, y = R() * 4; T.a.fillStyle = rgba('#d4d0c6', 0.25); T.a.beginPath(); T.a.ellipse(T.px(x), T.py(y), 30 + R() * 80, 20 + R() * 50, 0, 0, 6.3); T.a.fill(); }
  return T.finish({ colNoise: 0.12, hNoise: 0.12, grain: 0.08, dirt: 0.25, normalStrength: 2.2 });
});

// Warli art mural for some piers (Maharashtra's tribal art: white figures on terracotta)
add('warli', () => {
  const T = new TexPainter(1024, 1024, 4, 8, { base: '#8a4b2c', baseH: 0.5, baseR: 0.9 });
  const c = T.a;
  const R = rng(5);
  c.strokeStyle = '#efe6d6'; c.fillStyle = '#efe6d6'; c.lineWidth = 3;
  const fig = (x, y, s, dance) => {
    // two triangles body, circle head, stick limbs
    const X = T.px(x), Y = T.py(y), S = s * T.ppm;
    c.beginPath(); c.moveTo(X - S * 0.25, Y - S * 0.55); c.lineTo(X + S * 0.25, Y - S * 0.55); c.lineTo(X, Y - S * 0.3); c.fill();
    c.beginPath(); c.moveTo(X - S * 0.22, Y - S * 0.05); c.lineTo(X + S * 0.22, Y - S * 0.05); c.lineTo(X, Y - S * 0.3); c.fill();
    c.beginPath(); c.arc(X, Y - S * 0.67, S * 0.1, 0, 6.3); c.fill();
    c.beginPath();
    const a = dance ? 0.5 : 0;
    c.moveTo(X - S * 0.2, Y - S * 0.5); c.lineTo(X - S * 0.42, Y - S * (0.3 + a * 0.4));
    c.moveTo(X + S * 0.2, Y - S * 0.5); c.lineTo(X + S * 0.42, Y - S * (0.3 + a * 0.4));
    c.moveTo(X - S * 0.15, Y - S * 0.05); c.lineTo(X - S * 0.25, Y + S * 0.25);
    c.moveTo(X + S * 0.15, Y - S * 0.05); c.lineTo(X + S * 0.25, Y + S * 0.25);
    c.stroke();
  };
  // circular tarpa dance
  const cx = 2, cy = 5.2;
  for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; fig(cx + Math.cos(a) * 1.3, cy + Math.sin(a) * 1.3, 0.42, true); }
  fig(cx, cy + 0.1, 0.5, false);
  // rows of farmers, trees, sun
  for (let k = 0; k < 7; k++) fig(0.35 + k * 0.55, 1.4, 0.5, k % 2);
  for (let k = 0; k < 5; k++) {
    const x = 0.4 + k * 0.8, y = 2.7;
    c.beginPath(); c.moveTo(T.px(x), T.py(y - 0.4)); c.lineTo(T.px(x), T.py(y + 0.5)); c.stroke();
    for (let j = 0; j < 6; j++) { c.beginPath(); c.moveTo(T.px(x), T.py(y + j * 0.13 - 0.2)); c.lineTo(T.px(x - 0.18), T.py(y + j * 0.13 - 0.05)); c.moveTo(T.px(x), T.py(y + j * 0.13 - 0.2)); c.lineTo(T.px(x + 0.18), T.py(y + j * 0.13 - 0.05)); c.stroke(); }
  }
  c.beginPath(); c.arc(T.px(3.3), T.py(7.3), 0.3 * T.ppm, 0, 6.3); c.stroke();
  for (let k = 0; k < 12; k++) { const a = k / 12 * 6.28; c.beginPath(); c.moveTo(T.px(3.3 + Math.cos(a) * 0.36), T.py(7.3 + Math.sin(a) * 0.36)); c.lineTo(T.px(3.3 + Math.cos(a) * 0.5), T.py(7.3 + Math.sin(a) * 0.5)); c.stroke(); }
  // border
  for (let x = 0; x < 4; x += 0.2) { c.beginPath(); c.moveTo(T.px(x), T.py(0.25)); c.lineTo(T.px(x + 0.1), T.py(0.4)); c.lineTo(T.px(x + 0.2), T.py(0.25)); c.stroke(); }
  for (let i = 0; i < 30; i++) T.streak(R() * 4, 8 - R() * 2, 0.03 + R() * 0.1, 1 + R() * 3, '#3a2a20', 0.08 + R() * 0.12);
  return T.finish({ colNoise: 0.12, grain: 0.07, hNoise: 0.08 });
});

// ---------------------------------------------------------------- roads
// main carriageway: 3 lanes (10.5 m) - u across, v along. Markings baked in.
add('road', () => {
  const T = new TexPainter(512, 1024, 10.5, 21, { base: '#4a4a4a', baseH: 0.5, baseR: 0.9 });
  const R = rng(3);
  // aggregate speckle
  for (let i = 0; i < 9000; i++) T.rect(R() * 10.5, R() * 21, 0.03, 0.03, { col: R() < 0.5 ? '#5c5b58' : '#383736', h: 0.5 + R() * 0.2 });
  // patches / repairs (very Pune)
  for (let i = 0; i < 4; i++) { const w = 1 + R() * 3, h = 1 + R() * 4; T.rect(R() * 8, R() * 17, w, h, { col: R() < 0.5 ? '#3d3d3c' : '#555350', h: 0.53, r: 0.85 }); }
  // tyre polish lanes (darker & smoother)
  for (const lx of [1.75, 5.25, 8.75]) for (const o of [-0.8, 0.8]) {
    const g = T.a.createLinearGradient(T.px(lx + o - 0.5), 0, T.px(lx + o + 0.5), 0);
    g.addColorStop(0, 'rgba(30,30,30,0)'); g.addColorStop(0.5, 'rgba(30,30,30,0.28)'); g.addColorStop(1, 'rgba(30,30,30,0)');
    T.a.fillStyle = g; T.a.fillRect(T.px(lx + o - 0.5), 0, 0.9 * T.ppm, 1024);
    T.r.fillStyle = 'rgba(150,150,150,0.4)'; T.r.fillRect(T.px(lx + o - 0.35), 0, 0.7 * T.ppm, 1024);
  }
  // oil drips at lane centres
  for (let i = 0; i < 30; i++) { const lx = [1.75, 5.25, 8.75][i % 3] + (R() - 0.5) * 0.6; T.a.fillStyle = 'rgba(20,20,22,0.35)'; T.a.beginPath(); T.a.ellipse(T.px(lx), T.py(R() * 21), 6 + R() * 10, 8 + R() * 18, 0, 0, 6.3); T.a.fill(); }
  // edge lines + dashed lane lines (worn paint)
  const paint = { col: '#d9d6cc', h: 0.56, r: 0.6 };
  T.rect(0.15, 0, 0.15, 21, { col: '#d8c15a', h: 0.56, r: 0.6 });
  T.rect(10.2, 0, 0.15, 21, paint);
  for (let v = 0; v < 21; v += 7) { T.rect(3.45, v, 0.12, 3.5, paint); T.rect(6.95, v, 0.12, 3.5, paint); }
  // wear the paint
  for (let i = 0; i < 2500; i++) T.rect(R() * 10.5, R() * 21, 0.05, 0.08, { col: '#4c4b49', h: 0.5 });
  return T.finish({ colNoise: 0.1, grain: 0.1, hNoise: 0.15, rNoise: 0.08, normalStrength: 1.6 });
});
add('asphalt', () => {
  const T = new TexPainter(512, 512, 6, 6, { base: '#4d4c4a', baseH: 0.5, baseR: 0.9 });
  const R = rng(4);
  for (let i = 0; i < 6000; i++) T.rect(R() * 6, R() * 6, 0.03, 0.03, { col: R() < 0.5 ? '#5e5c58' : '#393836', h: 0.5 + R() * 0.2 });
  for (let i = 0; i < 3; i++) T.rect(R() * 4, R() * 4, 1 + R() * 2, 1 + R() * 2, { col: '#3f3e3c', h: 0.53 });
  // cracks
  T.a.strokeStyle = 'rgba(25,25,25,0.6)'; T.a.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) { T.a.beginPath(); let x = R() * 512, y = R() * 512; T.a.moveTo(x, y); for (let k = 0; k < 12; k++) { x += (R() - 0.5) * 40; y += (R() - 0.5) * 40; T.a.lineTo(x, y); } T.a.stroke(); }
  return T.finish({ colNoise: 0.12, grain: 0.1, hNoise: 0.15, normalStrength: 1.6 });
});
// interlocking paver block footpath
add('paver', () => {
  const T = new TexPainter(512, 512, 2, 2, { base: '#6b6560', baseH: 0.35, baseR: 0.9 });
  const R = rng(9);
  const bw = 0.2, bh = 0.1;
  for (let y = 0; y < 2; y += bh) for (let x = (Math.round(y / bh) % 2) * bw / 2 - bw; x < 2; x += bw) {
    const red = R() < 0.18;
    const base = red ? [150, 82, 70] : [148, 142, 133];
    const k = 0.82 + R() * 0.3;
    T.rect(x + 0.008, y + 0.008, bw - 0.016, bh - 0.016, { col: `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`, h: 0.6, r: 0.85 });
  }
  return T.finish({ colNoise: 0.15, grain: 0.08, hNoise: 0.06, dirt: 0.5, normalStrength: 3 });
});
// kerb painted black & yellow
add('curb', () => {
  const T = new TexPainter(512, 128, 2, 0.5, { base: '#202020', baseH: 0.5, baseR: 0.7 });
  T.rect(0, 0, 1, 0.5, { col: '#d4a514' });
  T.rect(0, 0, 2, 0.04, { col: '#6e6a62' });
  const R = rng(2);
  for (let i = 0; i < 120; i++) T.rect(R() * 2, R() * 0.5, 0.02 + R() * 0.04, 0.01 + R() * 0.03, { col: '#8a857b' });
  return T.finish({ colNoise: 0.15, grain: 0.1, dirt: 0.6 });
});
add('median', () => {
  const T = new TexPainter(256, 256, 2, 2, { base: '#5a4a35', baseH: 0.5, baseR: 0.95 });
  const R = rng(8);
  for (let i = 0; i < 900; i++) { const g = 60 + R() * 70; T.rect(R() * 2, R() * 2, 0.02, 0.06 + R() * 0.08, { col: `rgb(${g * 0.7 | 0},${g | 0},${g * 0.4 | 0})`, h: 0.7 }); }
  return T.finish({ colNoise: 0.2, hNoise: 0.2 });
});
add('ground', () => {
  // dry Deccan soil with patchy grass
  const T = new TexPainter(1024, 1024, 16, 16, { base: '#7a6a52', baseH: 0.5, baseR: 0.95 });
  const c = T.a, R = rng(21);
  const img = c.getImageData(0, 0, 1024, 1024), d = img.data;
  for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) {
    const n = nsample(x * 0.25, y * 0.25), n2 = nsample(x + 50, y + 70);
    const grass = Math.min(1, Math.max(0, (n - 0.42) * 4));
    const q = (y * 1024 + x) * 4;
    const sr = 118 + n2 * 30, sg = 100 + n2 * 22, sb = 76 + n2 * 14;
    const gr = 92 + n2 * 40, gg = 100 + n2 * 35, gb = 48 + n2 * 10;
    d[q] = sr + (gr - sr) * grass; d[q + 1] = sg + (gg - sg) * grass; d[q + 2] = sb + (gb - sb) * grass;
  }
  c.putImageData(img, 0, 0);
  for (let i = 0; i < 12000; i++) { const g = 70 + R() * 60; T.rect(R() * 16, R() * 16, 0.015, 0.05 + R() * 0.1, { col: `rgb(${g + 20 | 0},${g + 15 | 0},${g * 0.45 | 0})`, h: 0.7 }); }
  for (let i = 0; i < 600; i++) T.rect(R() * 16, R() * 16, 0.04 + R() * 0.08, 0.04 + R() * 0.06, { col: R() < 0.5 ? '#8e8577' : '#5c5247', h: 0.75 });
  return T.finish({ colNoise: 0.15, hNoise: 0.2, grain: 0.06 });
});
add('compound', () => {
  // society compound: cement concrete with joints
  const T = new TexPainter(512, 512, 6, 6, { base: '#9d978c', baseH: 0.5, baseR: 0.9 });
  for (let x = 0; x <= 6; x += 3) T.rect(x, 0, 0.02, 6, { col: '#6f6a62', h: 0.4 });
  for (let y = 0; y <= 6; y += 3) T.rect(0, y, 6, 0.02, { col: '#6f6a62', h: 0.4 });
  return T.finish({ colNoise: 0.18, dirt: 0.7, hNoise: 0.08 });
});

// ---------------------------------------------------------------- building facades (4 bays x 4 floors = 12 x 12 m tile)
function facade(style, seed) {
  const T = new TexPainter(1024, 1024, 12, 12, { base: '#ebe6dc', baseH: 0.5, baseR: 0.9, emissive: true });
  const R = rng(seed);
  const lit = () => {
    const r = R();
    if (r < 0.5) return null;
    return R.pick(['#ffcf8a', '#ffd9a0', '#fff1d6', '#e8f6ff', '#d8ecff', '#ffe2b8', '#b8d4ff']);
  };
  const curtains = ['#6b4a3e', '#b8ab90', '#4a5560', '#8a7058', '#5a6250', '#c4b8a8', '#5e4a52', '#9a8c78'];
  const glassCol = () => { const k = 22 + R() * 22; return `rgb(${k | 0},${k * 1.12 | 0},${k * 1.22 | 0})`; };
  const win = (x, y, w, h, grill) => {
    // frame + glass + optional curtain + lit
    T.rect(x - 0.06, y - 0.06, w + 0.12, h + 0.12, { col: '#8f8b84', h: 0.4, r: 0.6 });
    T.rect(x, y, w, h, { col: glassCol(), h: 0.3, r: 0.12 });
    const L = lit();
    if (R() < 0.4) { const cw = w * (0.25 + R() * 0.45); const cc = R.pick(curtains); T.rect(x + (R() < 0.5 ? 0 : w - cw), y, cw, h, { col: cc, h: 0.31, r: 0.8, e: L ? shade(L, 0.55) : undefined }); }
    if (L) T.rect(x, y, w, h, { e: L });
    // aluminium sliding frame (mullions)
    T.rect(x + w / 2 - 0.025, y, 0.05, h, { col: '#b8b8b4', h: 0.45, r: 0.35 });
    T.frame(x, y, w, h, 0.04, { col: '#c4c4c0', h: 0.45, r: 0.35 });
    if (grill) {
      // MS safety grill (painted dark), slightly proud of the wall
      for (let gx = x; gx <= x + w + 0.01; gx += 0.12) T.rect(gx - 0.012, y - 0.05, 0.024, h + 0.1, { col: '#2e2f30', h: 0.75, r: 0.6 });
      for (let gy = y; gy <= y + h + 0.01; gy += 0.3) T.rect(x - 0.05, gy - 0.012, w + 0.1, 0.024, { col: '#2e2f30', h: 0.75, r: 0.6 });
    }
    // chajja (sunshade) over the window + its shadow + rain streaks under the sill
    T.rect(x - 0.25, y + h + 0.1, w + 0.5, 0.1, { col: '#d9d4ca', h: 0.85, r: 0.85 });
    T.rect(x - 0.2, y + h + 0.0, w + 0.4, 0.1, { col: '#7a756c', h: 0.35 });
    for (let s = 0; s < 3; s++) T.streak(x + R() * w, y - 0.05, 0.04 + R() * 0.12, 0.6 + R() * 1.8, '#4b463c', 0.12 + R() * 0.25);
    T.rect(x - 0.08, y - 0.08, w + 0.16, 0.06, { col: '#cfc9bd', h: 0.7 });
  };
  if (style === 'apt' || style === 'old') {
    for (let f = 0; f < 4; f++) {
      const y0 = f * 3;
      T.rect(0, y0, 12, 0.12, { col: '#d0cabe', h: 0.62 }); // floor band
      for (let b = 0; b < 4; b++) {
        const x0 = b * 3;
        if (style === 'apt' && (b === 1 || b === 2) && f % 2 === 0 && R() < 0.4) {
          // balcony door with clothes drying
          T.rect(x0 + 0.6, y0 + 0.1, 1.8, 2.3, { col: '#3f3a34', h: 0.25, r: 0.4 });
          const L = lit(); if (L) T.rect(x0 + 0.7, y0 + 0.15, 1.6, 2.2, { e: shade(L, 0.7) });
          T.rect(x0 + 0.5, y0 + 0.1, 2.0, 1.0, { col: '#d6d0c4', h: 0.8 }); // parapet
          for (let k = 0; k < 4; k++) T.rect(x0 + 0.7 + k * 0.4, y0 + 1.3, 0.3, 0.5 + R() * 0.4, { col: R.pick(['#c0392b', '#2e86c1', '#f4d03f', '#ecf0f1', '#8e44ad', '#16a085']), h: 0.7, r: 0.9 });
        } else win(x0 + 0.75, y0 + 0.95, 1.5, 1.35, style === 'apt' ? R() < 0.75 : false);
        if (style === 'old' && R() < 0.35) { // damp / peeling patch
          T.a.fillStyle = rgba('#7c7464', 0.35); T.a.beginPath(); T.a.ellipse(T.px(x0 + R() * 3), T.py(y0 + R() * 3), 20 + R() * 50, 15 + R() * 40, R(), 0, 6.3); T.a.fill();
        }
      }
      // AC drain pipe & electrical conduit
      if (R() < 0.5) T.rect(R() * 12, y0, 0.06, 3, { col: '#9a9890', h: 0.8 });
    }
    for (let k = 0; k < 2; k++) { const x = 2.92 + k * 6; T.rect(x, 0, 0.1, 12, { col: '#6d6a63', h: 0.8, r: 0.5 }); } // drainage down-pipes
    return T.finish({ colNoise: 0.1, grain: 0.06, dirt: style === 'old' ? 0.6 : 0.25, hNoise: 0.06, seed });
  }
  if (style === 'glass') {
    // commercial: blue-green glazing with aluminium mullions and spandrel bands
    T.rect(0, 0, 12, 12, { col: '#3f5a66', h: 0.45, r: 0.06 });
    for (let f = 0; f < 4; f++) {
      const y0 = f * 3;
      T.rect(0, y0, 12, 0.7, { col: '#8b9aa2', h: 0.5, r: 0.25 });
      for (let b = 0; b < 8; b++) { const L = R() < 0.6 ? R.pick(['#eef6ff', '#f6fbff', '#fff3df']) : null; if (L) T.rect(b * 1.5 + 0.05, y0 + 0.75, 1.4, 2.2, { e: shade(L, 0.8) }); }
      for (let b = 0; b <= 8; b++) T.rect(b * 1.5 - 0.04, y0, 0.08, 3, { col: '#b6bcc0', h: 0.6, r: 0.3 });
      T.rect(0, y0 + 0.68, 12, 0.06, { col: '#b6bcc0', h: 0.6, r: 0.3 });
    }
    // subtle reflection gradient
    const g = T.a.createLinearGradient(0, 0, 1024, 1024); g.addColorStop(0, 'rgba(255,255,255,0.12)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0.08)');
    T.a.fillStyle = g; T.a.fillRect(0, 0, 1024, 1024);
    return T.finish({ colNoise: 0.05, grain: 0.03, hNoise: 0.02, rNoise: 0.03, seed });
  }
  if (style === 'tower') {
    // modern highrise: floor-to-ceiling glazing with balconies & glass railings, ACP accent
    for (let f = 0; f < 4; f++) {
      const y0 = f * 3;
      T.rect(0, y0, 12, 0.35, { col: '#e9e6e0', h: 0.8 });
      for (let b = 0; b < 2; b++) {
        const x0 = b * 6;
        T.rect(x0 + 0.4, y0 + 0.4, 3.4, 2.5, { col: glassCol(), h: 0.3, r: 0.08 });
        const L = lit(); if (L) T.rect(x0 + 0.4, y0 + 0.4, 3.4, 2.5, { e: L });
        if (R() < 0.5) T.rect(x0 + 0.4 + R() * 1.6, y0 + 0.4, 1.0 + R(), 2.5, { col: R.pick(curtains), h: 0.31, r: 0.8, e: L ? shade(L, 0.5) : undefined });
        T.rect(x0 + 0.4, y0 + 0.4, 3.4, 1.0, { col: 'rgba(140,170,170,0.35)', h: 0.7, r: 0.1 }); // glass railing
        T.rect(x0 + 0.4, y0 + 1.38, 3.4, 0.05, { col: '#9ea5a8', h: 0.75, r: 0.3 });
        T.frame(x0 + 0.4, y0 + 0.4, 3.4, 2.5, 0.05, { col: '#6f7477', h: 0.5, r: 0.3 });
        win(x0 + 4.3, y0 + 0.95, 1.2, 1.4, false);
      }
    }
    T.rect(5.85, 0, 0.3, 12, { col: '#8c7b6b', h: 0.65, r: 0.4 });
    return T.finish({ colNoise: 0.06, grain: 0.04, dirt: 0.15, hNoise: 0.04, seed });
  }
  if (style === 'peth') {
    // old city (peth) houses: lime plaster, wooden balconies, small arched windows
    T.rect(0, 0, 12, 12, { col: '#e3d9c4' });
    for (let f = 0; f < 4; f++) {
      const y0 = f * 3;
      for (let b = 0; b < 4; b++) {
        const x0 = b * 3;
        const wood = R.pick(['#5a3a22', '#6b4426', '#4a3020', '#3f5f6a', '#2f6a5a']);
        T.rect(x0 + 0.9, y0 + 0.8, 1.2, 1.6, { col: '#2a2420', h: 0.25, r: 0.6 });
        const L = lit(); if (L) T.rect(x0 + 0.95, y0 + 0.85, 1.1, 1.5, { e: shade(L, 0.8) });
        // wooden shutters open
        T.rect(x0 + 0.5, y0 + 0.8, 0.4, 1.6, { col: wood, h: 0.65, r: 0.7 });
        T.rect(x0 + 2.1, y0 + 0.8, 0.4, 1.6, { col: wood, h: 0.65, r: 0.7 });
        for (let k = 0; k < 4; k++) { T.rect(x0 + 0.52, y0 + 0.9 + k * 0.38, 0.36, 0.03, { col: shade(wood, 0.7), h: 0.6 }); T.rect(x0 + 2.12, y0 + 0.9 + k * 0.38, 0.36, 0.03, { col: shade(wood, 0.7), h: 0.6 }); }
        // arch
        T.a.fillStyle = '#cbbfa5'; T.a.beginPath(); T.a.arc(T.px(x0 + 1.5), T.py(y0 + 2.4), 0.75 * T.ppm, Math.PI, 0); T.a.fill();
        T.a.fillStyle = '#2a2420'; T.a.beginPath(); T.a.arc(T.px(x0 + 1.5), T.py(y0 + 2.4), 0.6 * T.ppm, Math.PI, 0); T.a.fill();
        if (f % 2 === 1) {
          // wooden balcony railing
          T.rect(x0, y0, 3, 0.15, { col: wood, h: 0.85 });
          for (let k = 0; k < 15; k++) T.rect(x0 + k * 0.2 + 0.05, y0 + 0.15, 0.06, 0.6, { col: wood, h: 0.85, r: 0.7 });
          T.rect(x0, y0 + 0.75, 3, 0.08, { col: wood, h: 0.85 });
        }
        for (let s = 0; s < 3; s++) T.streak(x0 + R() * 3, y0 + 0.8, 0.05 + R() * 0.2, 0.5 + R() * 1.5, '#5d5240', 0.15 + R() * 0.2);
      }
      T.rect(0, y0 + 2.85, 12, 0.15, { col: '#b0a48a', h: 0.8 });
    }
    return T.finish({ colNoise: 0.15, grain: 0.07, dirt: 0.7, hNoise: 0.08, seed });
  }
}
function shade(hex, k) { const c = new THREE.Color(hex).multiplyScalar(k); return '#' + c.getHexString(); }

add('fac_apt', () => facade('apt', 101));
add('fac_apt2', () => facade('apt', 202));
add('fac_old', () => facade('old', 303));
add('fac_glass', () => facade('glass', 404));
add('fac_tower', () => facade('tower', 505));
add('fac_peth', () => facade('peth', 606));

// ground floor shops: 4 shops x 4 m, 4.5 m tall strip. Shutters, interiors, counters.
add('shops', () => {
  const T = new TexPainter(1024, 256, 16, 4, { base: '#d8d2c6', baseH: 0.5, baseR: 0.85, emissive: true });
  const R = rng(77);
  for (let s = 0; s < 4; s++) {
    const x0 = s * 4 + 0.25, w = 3.5;
    const open = R() < 0.8;
    T.rect(x0, 0, w, 3.0, { col: '#2b2a28', h: 0.3, r: 0.8 });
    if (open) {
      // interior: shelves with colourful goods
      const back = R.pick(['#c8b89a', '#a7b8c4', '#d6c7a8', '#b9a4a0']);
      T.rect(x0 + 0.1, 0.0, w - 0.2, 2.8, { col: back, h: 0.2, r: 0.8, e: '#6e6450' });
      for (let r = 0; r < 5; r++) {
        T.rect(x0 + 0.15, 0.6 + r * 0.45, w - 0.3, 0.04, { col: '#5a4a3a', h: 0.25 });
        for (let k = 0; k < 14; k++) T.rect(x0 + 0.2 + k * 0.23 + R() * 0.05, 0.64 + r * 0.45, 0.16, 0.18 + R() * 0.15, { col: `hsl(${R() * 360 | 0},${50 + R() * 40 | 0}%,${35 + R() * 30 | 0}%)`, h: 0.25, e: `hsl(${R() * 360 | 0},40%,25%)` });
      }
      T.rect(x0 + 0.2, 0, w - 0.4, 0.9, { col: R.pick(['#7b5b3a', '#566b7a', '#8a8a86']), h: 0.45, r: 0.5 }); // counter
      T.rect(x0 + 0.5, 2.75, w - 1.0, 0.06, { col: '#fff', e: '#fffaf0' }); // tube light
      // rolled-up shutter
      T.rect(x0, 2.75, w, 0.3, { col: '#6c6f72', h: 0.6, r: 0.4 });
    } else {
      for (let y = 0; y < 3.0; y += 0.08) T.rect(x0, y, w, 0.05, { col: '#7d8083', h: 0.55, r: 0.45 });
      T.rect(x0 + w / 2 - 0.2, 0.1, 0.4, 0.15, { col: '#2b2b2b', h: 0.6 });
      for (let i = 0; i < 4; i++) T.streak(x0 + R() * w, 3.0, 0.1 + R() * 0.3, 1 + R() * 2, '#3b3a36', 0.2);
    }
    T.rect(x0 - 0.25, 0, 0.25, 4, { col: '#c4bdb0', h: 0.7 }); // pillar
  }
  T.rect(0, 3.05, 16, 0.95, { col: '#cdc6b8', h: 0.55 });
  return T.finish({ colNoise: 0.1, grain: 0.05, dirt: 0.4 });
});

// ---------------------------------------------------------------- roofs
add('roof', () => {
  const T = new TexPainter(512, 512, 8, 8, { base: '#8f8a82', baseH: 0.5, baseR: 0.92 });
  const R = rng(31);
  for (let i = 0; i < 40; i++) { T.a.fillStyle = rgba(R() < 0.5 ? '#4f4b44' : '#a8a296', 0.25); T.a.beginPath(); T.a.ellipse(R() * 512, R() * 512, 20 + R() * 60, 15 + R() * 50, R(), 0, 6.3); T.a.fill(); }
  // waterproofing tile pattern (china mosaic) patches
  for (let i = 0; i < 300; i++) T.rect(R() * 8, R() * 8, 0.1, 0.1, { col: R() < 0.5 ? '#e5e1d8' : '#cfcac0', h: 0.55 });
  return T.finish({ colNoise: 0.2, dirt: 0.8, hNoise: 0.08 });
});
add('tiles', () => {
  // Mangalore clay roof tiles (peth houses)
  const T = new TexPainter(512, 512, 3, 3, { base: '#8e4a2e', baseH: 0.5, baseR: 0.8 });
  const R = rng(32);
  for (let y = 0; y < 3; y += 0.25) for (let x = 0; x < 3; x += 0.2) {
    const k = 0.75 + R() * 0.4;
    const g = T.hc.createLinearGradient(T.px(x), 0, T.px(x + 0.2), 0); g.addColorStop(0, '#444'); g.addColorStop(0.5, '#ccc'); g.addColorStop(1, '#444');
    T.hc.fillStyle = g; T.hc.fillRect(T.px(x), T.py(y + 0.25), 0.2 * T.ppm, 0.25 * T.ppm);
    T.a.fillStyle = `rgb(${150 * k | 0},${76 * k | 0},${48 * k | 0})`; T.a.fillRect(T.px(x) + 1, T.py(y + 0.25) + 1, 0.2 * T.ppm - 2, 0.25 * T.ppm - 2);
    T.rect(x, y + 0.23, 0.2, 0.02, { col: '#3b2216', h: 0.1 });
  }
  return T.finish({ colNoise: 0.2, dirt: 0.8, hNoise: 0.05, normalStrength: 3 });
});
add('metalroof', () => {
  // corrugated sheet (station roof, sheds)
  const T = new TexPainter(256, 256, 2, 2, { base: '#a8acaf', baseH: 0.5, baseR: 0.45 });
  for (let x = 0; x < 2; x += 0.1) {
    const g = T.hc.createLinearGradient(T.px(x), 0, T.px(x + 0.1), 0); g.addColorStop(0, '#222'); g.addColorStop(0.5, '#ddd'); g.addColorStop(1, '#222');
    T.hc.fillStyle = g; T.hc.fillRect(T.px(x), 0, 0.1 * T.ppm, 256);
  }
  return T.finish({ colNoise: 0.08, dirt: 0.3, hNoise: 0.02, normalStrength: 2 });
});

// ---------------------------------------------------------------- station
add('granite', () => {
  // polished warm-grey granite platform tiles 600x600 (mirror-like finish, as on Pune Metro platforms)
  const T = new TexPainter(512, 512, 2.4, 2.4, { base: '#9a8f84', baseH: 0.5, baseR: 0.12 });
  const R = rng(41);
  for (let i = 0; i < 22000; i++) { const g = R() < 0.5 ? 50 + R() * 40 : 150 + R() * 70; T.rect(R() * 2.4, R() * 2.4, 0.006 + R() * 0.008, 0.006 + R() * 0.008, { col: `rgb(${g * 1.04 | 0},${g * 0.98 | 0},${g * 0.92 | 0})` }); }
  // slight tone change from tile to tile
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = R() * 0.08; T.a.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${v})`; T.a.fillRect(i * 128, j * 128, 128, 128); }
  for (let k = 0; k <= 4; k++) { T.rect(k * 0.6, 0, 0.004, 2.4, { col: '#4f4a45', h: 0.4, r: 0.5 }); T.rect(0, k * 0.6, 2.4, 0.004, { col: '#4f4a45', h: 0.4, r: 0.5 }); }
  return T.finish({ colNoise: 0.05, grain: 0.03, hNoise: 0.005, rNoise: 0.04 });
});
add('tactile', () => {
  const T = new TexPainter(256, 256, 0.6, 0.6, { base: '#d9b21f', baseH: 0.4, baseR: 0.6 });
  for (let x = 0.05; x < 0.6; x += 0.1) for (let y = 0.05; y < 0.6; y += 0.1) {
    const g = T.hc.createRadialGradient(T.px(x), T.py(y), 0, T.px(x), T.py(y), 0.035 * T.ppm); g.addColorStop(0, '#fff'); g.addColorStop(1, '#666');
    T.hc.fillStyle = g; T.hc.beginPath(); T.hc.arc(T.px(x), T.py(y), 0.035 * T.ppm, 0, 6.3); T.hc.fill();
  }
  return T.finish({ colNoise: 0.08, dirt: 0.4, normalStrength: 3 });
});
add('trackbed', () => {
  // ballastless track plinth + drainage between plinths
  const T = new TexPainter(512, 512, 4, 4, { base: '#8a8780', baseH: 0.5, baseR: 0.9 });
  const R = rng(51);
  for (let i = 0; i < 4000; i++) T.rect(R() * 4, R() * 4, 0.02, 0.02, { col: R() < 0.5 ? '#6f6c66' : '#a29e96', h: 0.5 + R() * 0.2 });
  for (let i = 0; i < 30; i++) { T.a.fillStyle = 'rgba(60,45,30,0.25)'; T.a.beginPath(); T.a.ellipse(R() * 512, R() * 512, 10 + R() * 40, 10 + R() * 30, 0, 0, 6.3); T.a.fill(); }
  return T.finish({ colNoise: 0.15, dirt: 0.6, hNoise: 0.1 });
});

// ---------------------------------------------------------------- nature
add('bark', () => {
  const T = new TexPainter(256, 512, 1, 2, { base: '#5a4c3e', baseH: 0.5, baseR: 0.95 });
  const R = rng(61);
  for (let i = 0; i < 200; i++) { const x = R(); T.rect(x, 0, 0.01 + R() * 0.03, 2, { col: R() < 0.5 ? '#3d332a' : '#76685a', h: R() < 0.5 ? 0.3 : 0.7 }); }
  for (let i = 0; i < 300; i++) T.rect(R(), R() * 2, 0.05 + R() * 0.1, 0.01, { col: '#3a3028', h: 0.3 });
  return T.finish({ colNoise: 0.2, hNoise: 0.15, normalStrength: 4 });
});
add('leaves', () => {
  // 2x2 atlas of leaf clusters with alpha: [0] rain tree/neem, [1] gulmohar, [2] ashoka, [3] coconut frond
  const S = 1024, H = 512;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const x = c.getContext('2d');
  const R = rng(71);
  const leaf = (cx, cy, len, wid, ang, col) => {
    x.save(); x.translate(cx, cy); x.rotate(ang); x.fillStyle = col;
    x.beginPath(); x.ellipse(len / 2, 0, len / 2, wid / 2, 0, 0, 6.3); x.fill(); x.restore();
  };
  const greens = (k) => `hsl(${85 + R() * 30 | 0},${35 + R() * 30 | 0}%,${(14 + R() * 18) * k | 0}%)`;
  // 0: dense round-leaf canopy cluster
  for (let i = 0; i < 2600; i++) {
    const a = R() * 6.28, r = Math.sqrt(R()) * 220;
    const cx = 256 + Math.cos(a) * r, cy = 256 + Math.sin(a) * r * 0.9;
    const shadeK = 1.25 - (cy - 36) / 440 * 0.6;
    leaf(cx, cy, 14 + R() * 12, 7 + R() * 5, R() * 6.28, greens(shadeK));
  }
  // 1: gulmohar: feathery + flame flowers
  for (let i = 0; i < 2400; i++) {
    const a = R() * 6.28, r = Math.sqrt(R()) * 220;
    const cx = 768 + Math.cos(a) * r, cy = 256 + Math.sin(a) * r * 0.85;
    if (R() < 0.3) leaf(cx, cy, 10 + R() * 8, 7, R() * 6.28, `hsl(${8 + R() * 18 | 0},${85 + R() * 10 | 0}%,${42 + R() * 12 | 0}%)`);
    else leaf(cx, cy, 8 + R() * 6, 3 + R() * 2, R() * 6.28, `hsl(${95 + R() * 20 | 0},${40 + R() * 25 | 0}%,${20 + R() * 16 | 0}%)`);
  }
  // 2: ashoka: long drooping dark leaves
  for (let i = 0; i < 1500; i++) {
    const cx = 256 + (R() - 0.5) * 360 * (0.4 + R() * 0.6), cy = 512 + 30 + R() * 440;
    leaf(cx, cy, 26 + R() * 20, 6 + R() * 3, Math.PI / 2 + (R() - 0.5) * 0.9, `hsl(${100 + R() * 25 | 0},${40 + R() * 20 | 0}%,${10 + R() * 14 | 0}%)`);
  }
  // 3: coconut frond: rib + leaflets
  x.strokeStyle = '#6b7a3a'; x.lineWidth = 6;
  x.beginPath(); x.moveTo(512 + 20, 512 + 256); x.quadraticCurveTo(768, 512 + 200, 1024 - 20, 512 + 300); x.stroke();
  for (let t = 0; t < 1; t += 0.012) {
    const px = 532 + t * 472, py = 768 - Math.sin(t * Math.PI) * 50 + t * 40;
    const L = 110 * Math.sin(Math.PI * (0.15 + t * 0.8));
    leaf(px, py, L, 6, -1.9 + t * 0.3, `hsl(${80 + R() * 20 | 0},${40 + R() * 20 | 0}%,${22 + R() * 15 | 0}%)`);
    leaf(px, py, L, 6, 1.9 - t * 0.3, `hsl(${80 + R() * 20 | 0},${40 + R() * 20 | 0}%,${18 + R() * 15 | 0}%)`);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
  return { map: t };
});
add('water', () => {
  // normal map for river surface (tileable)
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), img = x.createImageData(S, S), d = img.data;
  const h = (i, j) => nsample(i * 0.5, j * 0.5) * 0.6 + nsample(i * 2 + 40, j * 2 + 90) * 0.4;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const dx = (h(i + 1, j) - h(i - 1, j)) * 8, dy = (h(i, j + 1) - h(i, j - 1)) * 8;
    const l = Math.hypot(dx, dy, 1), q = (j * S + i) * 4;
    d[q] = (-dx / l * 0.5 + 0.5) * 255; d[q + 1] = (dy / l * 0.5 + 0.5) * 255; d[q + 2] = (1 / l * 0.5 + 0.5) * 255; d[q + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 24, 1 / 24);
  return { normalMap: t };
});

// ---------------------------------------------------------------- signage atlases
// shop sign boards: 8 x 8 atlas of 256 x 128
add('signs', () => {
  const W = 2048, H = 1024;
  const R = rng(81);
  const bgs = [['#c0392b', '#fff', '#ffe08a'], ['#f1c40f', '#1a1a1a', '#7b1d1d'], ['#1f4e9c', '#fff', '#ffd54a'], ['#0f7a4d', '#fff', '#fff3a0'], ['#fafafa', '#b3121a', '#1a3e8a'], ['#e66a1f', '#fff', '#1a1a1a'], ['#6a1b4d', '#fff', '#ffd27a'], ['#111', '#ffcc00', '#fff']];
  const tex = canvasTex(W, H, (x) => {
    for (let r = 0; r < 8; r++) for (let k = 0; k < 8; k++) {
      const X = k * 256, Y = r * 128, n = SHOP_NAMES[(r * 8 + k) % SHOP_NAMES.length], b = bgs[(r * 3 + k * 5) % bgs.length];
      const g = x.createLinearGradient(0, Y, 0, Y + 128); g.addColorStop(0, b[0]); g.addColorStop(1, shade(b[0], 0.8));
      x.fillStyle = g; x.fillRect(X, Y, 256, 128);
      x.fillStyle = b[2]; x.fillRect(X, Y + 104, 256, 4); x.fillRect(X, Y + 6, 256, 3);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = b[1]; x.font = "bold 44px 'Nirmala UI','Mangal',sans-serif"; x.fillText(n[0], X + 128, Y + 46, 236);
      x.fillStyle = b[2]; x.font = "bold 20px 'Segoe UI',Arial,sans-serif"; x.fillText(n[1], X + 128, Y + 86, 236);
      x.fillStyle = b[1]; x.font = "13px 'Segoe UI',Arial"; x.fillText('☎ 98' + String(Math.floor(R() * 1e8)).padStart(8, '0') + '  ·  पुणे', X + 128, Y + 117, 236);
      // weathering
      for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(40,30,20,0.12)'; x.fillRect(X + R() * 256, Y, 2 + R() * 6, 30 + R() * 90); }
    }
  });
  return { map: tex };
});
// hoardings / billboards: 2 x 2 atlas
add('hoardings', () => {
  const tex = canvasTex(2048, 1024, (x) => {
    const ad = (X, Y, draw) => { x.save(); x.translate(X, Y); x.beginPath(); x.rect(0, 0, 1024, 512); x.clip(); draw(); x.restore(); };
    ad(0, 0, () => { // real-estate ad
      const g = x.createLinearGradient(0, 0, 1024, 512); g.addColorStop(0, '#0d2b45'); g.addColorStop(1, '#1d6a8a'); x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
      for (let i = 0; i < 6; i++) { x.fillStyle = `rgba(255,255,255,${0.15 + i * 0.1})`; x.fillRect(620 + i * 60, 420 - (120 + i * 40), 50, 120 + i * 40); }
      x.fillStyle = '#ffcf5a'; x.font = "bold 84px 'Segoe UI'"; x.fillText('2 & 3 BHK', 50, 140);
      x.fillStyle = '#fff'; x.font = "bold 56px 'Nirmala UI'"; x.fillText('आलिशान घरे · बाणेर', 50, 230);
      x.font = "34px 'Segoe UI'"; x.fillText('Possession 2027 · Near Metro Station', 50, 300);
      x.fillStyle = '#ffcf5a'; x.fillRect(50, 360, 360, 80); x.fillStyle = '#0d2b45'; x.font = "bold 40px 'Segoe UI'"; x.fillText('Site visit today', 70, 413);
    });
    ad(1024, 0, () => { // Ganeshotsav greetings (very Pune)
      const g = x.createRadialGradient(512, 256, 50, 512, 256, 600); g.addColorStop(0, '#ffb300'); g.addColorStop(1, '#b71c1c'); x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
      x.fillStyle = 'rgba(255,255,255,0.15)'; for (let i = 0; i < 24; i++) { x.beginPath(); x.arc(512, 256, 120 + i * 22, 0, 6.3); x.lineWidth = 3; x.strokeStyle = 'rgba(255,240,200,0.12)'; x.stroke(); }
      x.textAlign = 'center'; x.fillStyle = '#fff8e1'; x.font = "bold 92px 'Nirmala UI'"; x.fillText('गणपती बाप्पा मोरया!', 512, 200);
      x.font = "bold 50px 'Nirmala UI'"; x.fillText('गणेशोत्सवाच्या हार्दिक शुभेच्छा', 512, 310);
      x.font = "30px 'Nirmala UI'"; x.fillText('सार्वजनिक गणेशोत्सव मंडळ, पुणे', 512, 400);
    });
    ad(0, 512, () => { // mobile ad
      x.fillStyle = '#f4f4f4'; x.fillRect(0, 0, 1024, 512);
      x.fillStyle = '#7b2cbf'; x.fillRect(0, 0, 1024, 90); x.fillStyle = '#fff'; x.font = "bold 50px 'Segoe UI'"; x.fillText('ZYNO 5G', 40, 64);
      x.fillStyle = '#222'; x.fillRect(640, 120, 200, 370); x.fillStyle = '#4cc9f0'; x.fillRect(652, 140, 176, 330);
      x.fillStyle = '#222'; x.font = "bold 66px 'Segoe UI'"; x.fillText('Fastest in Pune', 40, 220);
      x.fillStyle = '#7b2cbf'; x.font = "bold 90px 'Segoe UI'"; x.fillText('₹ 12,999', 40, 350); x.fillStyle = '#555'; x.font = "32px 'Segoe UI'"; x.fillText('*Offer valid till Diwali', 40, 420);
    });
    ad(1024, 512, () => { // metro PSA
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, 1024, 512);
      x.fillStyle = '#00a3e0'; x.fillRect(0, 380, 1024, 132); x.fillStyle = '#e5007d'; x.fillRect(0, 370, 1024, 10);
      x.fillStyle = '#123'; x.font = "bold 76px 'Nirmala UI'"; x.fillText('मेट्रोने प्रवास करा', 50, 130);
      x.font = "bold 52px 'Segoe UI'"; x.fillText('Beat the traffic. Ride the Metro.', 50, 220);
      x.font = "36px 'Segoe UI'"; x.fillStyle = '#456'; x.fillText('Every 10 minutes · 6 am – 11 pm', 50, 300);
      x.fillStyle = '#fff'; x.font = "bold 54px 'Segoe UI'"; x.fillText('PUNE METRO  ·  पुणे मेट्रो', 50, 465);
    });
  });
  return { map: tex };
});
add('lightpool', () => {
  const tex = canvasTex(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  });
  return { map: tex };
});
add('glow', () => {
  const tex = canvasTex(64, 64, (x) => {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  });
  return { map: tex };
});

export const TEXTURE_STEPS = steps.length;
export async function buildTextures(progress) {
  let k = 0;
  for (const [name, fn] of steps) {
    TEX[name] = fn();
    k++;
    progress && progress(k / steps.length, name);
    await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  }
  return TEX;
}
