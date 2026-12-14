// Shared PBR materials. Static world geometry uses vertex colours as a tint over textures.
import * as THREE from 'three';
import { TEX } from './textures.js';

export const MAT = {};
export const NIGHT = []; // [material, dayIntensity, nightIntensity]
export const WET = [];   // [material, dryRough, wetRough]

function std(key, o, tex) {
  const m = new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 1, metalness: 0 }, o));
  if (tex) {
    if (tex.map) m.map = tex.map;
    if (tex.normalMap) { m.normalMap = tex.normalMap; m.normalScale = new THREE.Vector2(1, 1); }
    if (tex.roughnessMap) m.roughnessMap = tex.roughnessMap;
    if (tex.emissiveMap) { m.emissiveMap = tex.emissiveMap; m.emissive = new THREE.Color(0xffffff); m.emissiveIntensity = 0; }
  }
  m.name = key;
  MAT[key] = m;
  return m;
}

export function buildMaterials() {
  const T = TEX;
  std('concrete', {}, T.concrete);
  std('warli', {}, T.warli);
  std('road', {}, T.road); WET.push([MAT.road, 1, 0.28]);
  std('asphalt', {}, T.asphalt); WET.push([MAT.asphalt, 1, 0.3]);
  std('paver', {}, T.paver); WET.push([MAT.paver, 1, 0.4]);
  std('curb', {}, T.curb);
  std('median', {}, T.median);
  std('ground', {}, T.ground);
  std('compound', {}, T.compound); WET.push([MAT.compound, 1, 0.45]);
  for (const k of ['fac_apt', 'fac_apt2', 'fac_old', 'fac_glass', 'fac_tower', 'fac_peth']) {
    std(k, { envMapIntensity: k === 'fac_glass' ? 1.4 : 1 }, T[k]);
    NIGHT.push([MAT[k], 0, k === 'fac_glass' ? 1.6 : 2.2]);
  }
  MAT.fac_glass.metalness = 0.35;
  std('shops', {}, T.shops); NIGHT.push([MAT.shops, 0.05, 2.0]);
  std('roof', {}, T.roof);
  std('tiles', {}, T.tiles);
  std('metalroof', { metalness: 0.6 }, T.metalroof);
  std('granite', { envMapIntensity: 1.6 }, T.granite);
  std('tactile', {}, T.tactile);
  std('trackbed', {}, T.trackbed);
  std('bark', {}, T.bark);
  std('leaves', { alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }, T.leaves);
  std('signs', { emissiveMap: T.signs.map, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, roughness: 0.6 }, { map: T.signs.map });
  NIGHT.push([MAT.signs, 0, 0.8]);
  std('hoardings', { emissiveMap: T.hoardings.map, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, roughness: 0.7 }, { map: T.hoardings.map });
  NIGHT.push([MAT.hoardings, 0, 0.9]);
  // plain materials
  std('paint', { roughness: 0.75 });
  std('plastic', { roughness: 0.5 });
  std('metal', { roughness: 0.4, metalness: 0.85 });
  MAT.clips = MAT.metal; // fastening clips: own mesh so they can be culled with distance
  std('steel', { roughness: 0.28, metalness: 1.0, color: 0xb8bcc0 });
  std('rust', { roughness: 0.7, metalness: 0.5 });
  std('wire', { roughness: 0.6, metalness: 0.4, color: 0x262626 });
  std('darkglass', { roughness: 0.05, metalness: 0.4, color: 0x9ab0b8, envMapIntensity: 1.5 });
  std('glass', { roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false, envMapIntensity: 1.6 });
  emissiveVC(std('lamp', { emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, roughness: 0.3 }));
  emissiveVC(std('signal', { emissive: new THREE.Color(0xffffff), emissiveIntensity: 2.2, roughness: 0.3 }));
  NIGHT.push([MAT.lamp, 0.0, 3.5]);
  emissiveVC(std('stationlamp', { emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.6, roughness: 0.3 }));
  NIGHT.push([MAT.stationlamp, 0.8, 3.0]);
  // additive pools of light on the ground at night (cheap fake local lights)
  MAT.lightpool = new THREE.MeshBasicMaterial({ map: T.lightpool.map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true, opacity: 0, fog: true, polygonOffset: true, polygonOffsetFactor: -4 });
  MAT.glow = new THREE.MeshBasicMaterial({ map: T.glow.map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true, opacity: 0 });
  // river: dark, murky-green, glossy with moving normals
  MAT.water = new THREE.MeshStandardMaterial({ color: 0x2c3a2c, roughness: 0.12, metalness: 0.2, normalMap: T.water.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.1 });
  MAT.hyacinth = new THREE.MeshStandardMaterial({ color: 0x3f6b2a, roughness: 0.9, vertexColors: true });
  return MAT;
}

// emissive colour taken from the vertex colour (coloured lamps / signals in one material)
function emissiveVC(m) {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#ifdef USE_COLOR
 totalEmissiveRadiance *= vColor.rgb;
#endif`);
  };
  return m;
}

export function setNightFactor(f, rain) {
  for (const [m, d, n] of NIGHT) m.emissiveIntensity = d + (n - d) * f;
  MAT.lightpool.opacity = f * 0.85;
  MAT.glow.opacity = f;
}
export function setWet(w) {
  for (const [m, d, wet] of WET) m.roughness = d + (wet - d) * w;
}
