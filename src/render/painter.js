// TexPainter: draws PBR texture sets (albedo + height->normal + roughness + optional emissive) in METRE units.
// Shapes are drawn into several canvases at once so colour, relief and gloss always line up.
import * as THREE from 'three';
import { tfbm, hash2 } from '../core/util.js';

// shared tileable noise field (256 x 256, period 256)
const NS = 256;
let NF = null;
function noiseField() {
  if (NF) return NF;
  NF = new Float32Array(NS * NS);
  for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) NF[y * NS + x] = tfbm(x / 32, y / 32, 8, 5);
  return NF;
}
// bilinear wrap sample
export function nsample(x, y) {
  const F = noiseField();
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const x0 = xi & 255, y0 = yi & 255, x1 = (x0 + 1) & 255, y1 = (y0 + 1) & 255;
  const a = F[y0 * NS + x0], b = F[y0 * NS + x1], c = F[y1 * NS + x0], d = F[y1 * NS + x1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export let ANISO = 8;
export function setAniso(a) { ANISO = a; }

export class TexPainter {
  // w,h pixels; mw,mh metres covered
  constructor(w, h, mw, mh, opts = {}) {
    this.w = w; this.h = h; this.mw = mw; this.mh = mh;
    this.ppm = w / mw;
    const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    this.A = mk(); this.H = mk(); this.R = mk();
    this.a = this.A.getContext('2d', { willReadFrequently: true });
    this.hc = this.H.getContext('2d', { willReadFrequently: true });
    this.r = this.R.getContext('2d', { willReadFrequently: true });
    this.a.fillStyle = opts.base || '#808080'; this.a.fillRect(0, 0, w, h);
    this.hc.fillStyle = gray(opts.baseH ?? 0.5); this.hc.fillRect(0, 0, w, h);
    this.r.fillStyle = gray(opts.baseR ?? 0.85); this.r.fillRect(0, 0, w, h);
    if (opts.emissive) {
      this.E = mk(); this.e = this.E.getContext('2d');
      this.e.fillStyle = '#000'; this.e.fillRect(0, 0, w, h);
    }
  }
  // metre -> pixel (y measured from the BOTTOM of the texture)
  px(x) { return x * this.ppm; }
  py(y) { return this.h - y * this.ppm; }
  // rectangle with x,y = bottom-left in metres
  rect(x, y, w, h, s) {
    const X = this.px(x), Y = this.py(y + h), W = w * this.ppm, H = h * this.ppm;
    if (s.col) { this.a.fillStyle = s.col; this.a.fillRect(X, Y, W, H); }
    if (s.h !== undefined) { this.hc.fillStyle = gray(s.h); this.hc.fillRect(X, Y, W, H); }
    if (s.r !== undefined) { this.r.fillStyle = gray(s.r); this.r.fillRect(X, Y, W, H); }
    if (s.e && this.e) { this.e.fillStyle = s.e; this.e.fillRect(X, Y, W, H); }
  }
  // frame (outline) rectangle of thickness t metres
  frame(x, y, w, h, t, s) {
    this.rect(x, y, w, t, s); this.rect(x, y + h - t, w, t, s);
    this.rect(x, y, t, h, s); this.rect(x + w - t, y, t, h, s);
  }
  // vertical gradient (alpha streak) in albedo only, e.g. rain stains
  streak(x, y, w, len, col, alpha) {
    const X = this.px(x), Y = this.py(y), W = w * this.ppm, L = len * this.ppm;
    const g = this.a.createLinearGradient(0, Y, 0, Y + L);
    g.addColorStop(0, rgba(col, alpha)); g.addColorStop(1, rgba(col, 0));
    this.a.fillStyle = g; this.a.fillRect(X, Y, W, L);
  }
  text(str, x, y, size, s) {
    const fnt = `${s.weight || 700} ${size * this.ppm}px ${s.font || "'Nirmala UI','Mangal','Segoe UI',Arial,sans-serif"}`;
    for (const [ctx, st] of [[this.a, s.col], [this.e, s.e]]) {
      if (!ctx || !st) continue;
      ctx.font = fnt; ctx.textAlign = s.align || 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = st;
      ctx.fillText(str, this.px(x), this.py(y), s.maxW ? s.maxW * this.ppm : undefined);
    }
    if (s.h !== undefined) { this.hc.font = fnt; this.hc.textAlign = s.align || 'center'; this.hc.textBaseline = 'middle'; this.hc.fillStyle = gray(s.h); this.hc.fillText(str, this.px(x), this.py(y), s.maxW ? s.maxW * this.ppm : undefined); }
  }
  // per-pixel finishing: colour noise, grime, height noise, AO darkening of recesses
  finish(o = {}) {
    const w = this.w, h = this.h;
    const A = this.a.getImageData(0, 0, w, h), Hd = this.hc.getImageData(0, 0, w, h), Rd = this.r.getImageData(0, 0, w, h);
    const ad = A.data, hd = Hd.data, rd = Rd.data;
    const hf = new Float32Array(w * h);
    const cs = (o.colScale || 1) * 256 / w; // noise cycles
    const gs = o.grainScale || 3;
    const cn = o.colNoise ?? 0.18, hn = o.hNoise ?? 0.08, grain = o.grain ?? 0.06, rn = o.rNoise ?? 0.1;
    const dirt = o.dirt || 0; // top-down grime amount
    const seed = o.seed || 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k = y * w + x, q = k * 4;
        const n1 = nsample(x * cs + seed, y * cs + seed * 1.7);
        const n2 = nsample(x * cs * 4 + 31 + seed, y * cs * 4 + 17);
        const g = hash2(x * 7 + seed, y * 13) - 0.5;
        let m = 1 + (n1 - 0.5) * 2 * cn + (n2 - 0.5) * cn + g * grain;
        if (dirt) m *= 1 - dirt * Math.max(0, nsample(x * cs * 0.5 + 99, y * cs * 2) - 0.45) * 1.6;
        ad[q] = clamp255(ad[q] * m); ad[q + 1] = clamp255(ad[q + 1] * m); ad[q + 2] = clamp255(ad[q + 2] * m * (o.blueLoss ? 0.97 : 1));
        hf[k] = hd[q] / 255 + (n2 - 0.5) * hn + g * hn * 0.6 * gs / 3;
        rd[q] = rd[q + 1] = rd[q + 2] = clamp255(rd[q] + (n1 - 0.5) * 255 * rn + g * 40 * rn);
      }
    }
    this.a.putImageData(A, 0, 0);
    this.r.putImageData(Rd, 0, 0);
    // normal map from height (wrap-around sobel)
    const N = this.hc.createImageData(w, h), nd = N.data;
    const str = (o.normalStrength ?? 2.5) * (w / 512);
    for (let y = 0; y < h; y++) {
      const ym = ((y - 1 + h) % h) * w, yp = ((y + 1) % h) * w, y0 = y * w;
      for (let x = 0; x < w; x++) {
        const xm = (x - 1 + w) % w, xp = (x + 1) % w;
        const dx = (hf[y0 + xp] - hf[y0 + xm]) * str;
        const dy = (hf[yp + x] - hf[ym + x]) * str;
        let nx = -dx, ny = dy, nz = 1;
        const l = Math.hypot(nx, ny, nz);
        const q = (y0 + x) * 4;
        nd[q] = (nx / l * 0.5 + 0.5) * 255; nd[q + 1] = (ny / l * 0.5 + 0.5) * 255; nd[q + 2] = (nz / l * 0.5 + 0.5) * 255; nd[q + 3] = 255;
      }
    }
    this.hc.putImageData(N, 0, 0);
    const mk = (c, srgb) => {
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = ANISO;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.repeat.set(1 / this.mw, 1 / this.mh);
      return t;
    };
    const set = { map: mk(this.A, true), normalMap: mk(this.H, false), roughnessMap: mk(this.R, false) };
    if (this.E) set.emissiveMap = mk(this.E, true);
    return set;
  }
}

function clamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
export function gray(v) { const c = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgb(${c},${c},${c})`; }
export function rgba(hex, a) {
  const c = new THREE.Color(hex);
  return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
}

// simple canvas texture (UI-like content: signs, screens)
export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = ANISO;
  return t;
}
