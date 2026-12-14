// Streams detailed corridor chunks (viaduct + street + buildings) and stations around the player.
import * as THREE from 'three';
import { Batch } from '../core/geom.js';
import { MAT } from '../render/materials.js';
import { buildViaduct } from './viaduct.js';
import { buildCity } from './city.js';
import { buildStation, drawPIDS } from './station.js';

export const CHUNK = 210;
const DETAIL = new Set(['metal', 'steel', 'plastic', 'rust', 'wire']);

export class World {
  constructor(scene, route, line, quality) {
    this.scene = scene; this.route = route; this.line = line; this.q = quality;
    this.qKey = quality.key;
    this.chunks = new Map();
    this.stations = new Map();
    this.root = new THREE.Group();
    scene.add(this.root);
    this.stationZones = route.allStations.map((st) => [st.p0 - 10, st.p1 + 10]);
    this.queue = [];
    this.detailDist = { low: 520, medium: 760, high: 1100, ultra: 1600 }[quality.key] || 760;
  }
  chunkIdxRange(s) {
    const a = Math.floor((s - 450) / CHUNK), b = Math.floor((s + this.q.chunkAhead) / CHUNK);
    return [Math.max(0, a), Math.min(Math.floor(this.route.N / CHUNK), b)];
  }
  buildChunk(i) {
    const s0 = i * CHUNK, s1 = Math.min(this.route.N - 1, (i + 1) * CHUNK);
    const batch = new Batch();
    buildViaduct(batch, this.route, s0, s1, { stationZones: this.stationZones, quality: this.qKey });
    buildCity(batch, this.route, s0, s1, i, { quality: this.qKey });
    const g = batch.toGroup(MAT, { noCast: ['lightpool', 'wire', 'paint', 'signs', 'trackbed', 'road', 'asphalt', 'paver', 'compound', 'median', 'curb', 'glass', 'clips'] });
    g.userData.mid = (s0 + s1) / 2;
    g.userData.idx = i;
    this.root.add(g);
    this.chunks.set(i, g);
  }
  disposeGroup(g) {
    g.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    g.removeFromParent();
  }
  // focusS: chainage of interest (train), budgetMs: time allowed this frame
  update(focusS, budgetMs = 6, all = false) {
    const [a, b] = this.chunkIdxRange(focusS);
    // drop far chunks
    for (const [i, g] of this.chunks) if (i < a - 1 || i > b + 1) { this.disposeGroup(g); this.chunks.delete(i); }
    // build missing, nearest first
    const need = [];
    for (let i = a; i <= b; i++) if (!this.chunks.has(i)) need.push(i);
    need.sort((p, q) => Math.abs(p * CHUNK + CHUNK / 2 - focusS) - Math.abs(q * CHUNK + CHUNK / 2 - focusS));
    const t0 = performance.now();
    for (const i of need) {
      this.buildChunk(i);
      if (!all && performance.now() - t0 > budgetMs) break;
    }
    // distance LOD: tiny parts vanish on far chunks (saves most of the triangles and draw calls)
    for (const g of this.chunks.values()) {
      const d = Math.abs(g.userData.mid - focusS);
      for (const m of g.children) {
        if (m.name === 'clips') m.visible = d < 230;
        else if (DETAIL.has(m.name)) m.visible = d < this.detailDist;
      }
    }
    // stations
    for (const st of this.route.allStations) {
      const near = st.s > focusS - 600 && st.s < focusS + this.q.chunkAhead + 300;
      const has = this.stations.has(st.idx);
      if (near && !has && (all || performance.now() - t0 < budgetMs * 2)) {
        const g = buildStation(this.route, st, this.line, this.qKey);
        this.root.add(g);
        this.stations.set(st.idx, g);
      } else if (!near && has) {
        const g = this.stations.get(st.idx);
        this.disposeGroup(g);
        this.stations.delete(st.idx);
      }
    }
    return need.length;
  }
  setNight(f) {
    for (const g of this.stations.values()) {
      const [brand, name] = g.userData.signMats;
      brand.emissiveIntensity = f * 0.9; name.emissiveIntensity = 0.25 + f * 0.8;
    }
  }
  updatePIDS(game, clock) {
    for (const [idx, g] of this.stations) {
      const st = this.route.stations.find((x) => x.idx === idx);
      if (!st) continue; // not in service yet
      const pids = g.userData.pids;
      if (!pids || (pids.last && performance.now() - pids.last < 1000)) continue;
      pids.last = performance.now();
      const term = this.route.stations[this.route.stations.length - 1];
      const eta = game.etaTo(st);
      const txt = eta === null ? 'Departed' : eta < 45 ? 'Arriving' : `${Math.ceil(eta / 60)} min`;
      drawPIDS(pids, [term.en, txt, `${term.mr} कडे · 3 डबे`], clock);
    }
  }
}
