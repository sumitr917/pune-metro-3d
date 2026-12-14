// WebGL renderer + post-processing chain: MSAA HDR -> GTAO -> bloom -> tone map -> grade (vignette, grain, rain lens)
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { setAniso } from './painter.js';

export const QUALITY = {
  low: { label: 'Low (integrated GPU, smooth)', pr: 0.8, shadow: 1024, msaa: 0, fxaa: true, ao: false, bloom: true, viewDist: 1400, chunkAhead: 1100, traffic: 0.6, people: 0.6 },
  medium: { label: 'Medium', pr: 1.0, shadow: 2048, msaa: 4, fxaa: false, ao: false, bloom: true, viewDist: 2200, chunkAhead: 1500, traffic: 1, people: 1 },
  high: { label: 'High (ambient occlusion)', pr: 1.0, shadow: 2048, msaa: 4, fxaa: false, ao: true, bloom: true, viewDist: 3000, chunkAhead: 1900, traffic: 1.2, people: 1.2 },
  ultra: { label: 'Ultra (dedicated GPU)', pr: 1.5, shadow: 4096, msaa: 4, fxaa: false, ao: true, bloom: true, viewDist: 4000, chunkAhead: 2400, traffic: 1.4, people: 1.4 },
};

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.32 },
    uGrain: { value: 0.035 },
    uRain: { value: 0 },
    uWarm: { value: 0.0 },
    uSat: { value: 1.08 },
    uContrast: { value: 1.05 },
    uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uVignette, uGrain, uRain, uWarm, uSat, uContrast; uniform vec2 uRes;
    varying vec2 vUv;
    float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
    // drops sliding on the windscreen/lens in the monsoon
    vec2 drops(vec2 uv, float t, float sc){
      vec2 a = vec2(uRes.x/uRes.y, 1.0);
      vec2 st = uv*sc*a; vec2 id = floor(st); vec2 f = fract(st)-0.5;
      float n = h21(id);
      float y = fract(t*0.08*(0.4+n) + n);
      vec2 p = vec2((n-0.5)*0.6, 0.5 - y);
      float d = length((f-p)*vec2(1.0,1.6));
      float m = smoothstep(0.12, 0.0, d) * step(0.55, n);
      return (f-p)*m*0.5;
    }
    void main(){
      vec2 uv = vUv;
      if (uRain > 0.0) {
        vec2 o = drops(uv, uTime, 9.0) + drops(uv*1.7+3.1, uTime*1.3, 14.0)*0.7;
        uv += o * uRain * 0.6;
      }
      vec3 c = texture2D(tDiffuse, uv).rgb;
      // grading: gentle contrast S-curve, saturation, warmth
      float l = dot(c, vec3(0.2126,0.7152,0.0722));
      c = mix(vec3(l), c, uSat);
      c = (c-0.5)*uContrast + 0.5;
      c *= vec3(1.0+uWarm*0.06, 1.0+uWarm*0.015, 1.0-uWarm*0.06);
      // vignette
      vec2 q = vUv - 0.5; c *= 1.0 - uVignette * dot(q,q) * 1.6;
      // film grain
      c += (h21(vUv*uRes + fract(uTime)*100.0) - 0.5) * uGrain;
      gl_FragColor = vec4(clamp(c,0.0,1.0), 1.0);
    }`,
};

export class Renderer {
  constructor(container, qualityKey) {
    this.qKey = qualityKey; this.q = QUALITY[qualityKey];
    const r = (this.r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.q.pr));
    r.setSize(innerWidth, innerHeight);
    r.toneMapping = THREE.AgXToneMapping;
    r.toneMappingExposure = 0.6;
    r.shadowMap.enabled = this.q.shadow > 0;
    r.shadowMap.type = THREE.PCFShadowMap;
    // on integrated GPUs the shadow map is refreshed every other frame (static world, slow sun)
    r.shadowMap.autoUpdate = false;
    this.shadowEvery = this.q.shadow >= 4096 || qualityKey === 'high' ? 1 : 2;
    this.frameN = 0;
    setAniso(Math.min(8, r.capabilities.getMaxAnisotropy()));
    container.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.08, 60000);
    this.build();
    addEventListener('resize', () => this.resize());
  }
  build() {
    const r = this.r, q = this.q, w = innerWidth, h = innerHeight, pr = r.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: q.msaa });
    const c = (this.composer = new EffectComposer(r, rt));
    c.setPixelRatio(pr);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (q.ao) {
      this.ao = new GTAOPass(this.scene, this.camera, w * pr * 0.5, h * pr * 0.5);
      this.ao.output = GTAOPass.OUTPUT.Default;
      this.ao.blendIntensity = 0.9;
      this.ao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.5, thickness: 2.0, scale: 1.0, samples: 12 });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      c.addPass(this.ao);
    }
    // sanitise HDR: tiny glossy highlights from nearby point lights can overflow half floats (Inf/NaN),
    // which bloom would smear over the whole screen
    c.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c.rgb)) || any(isinf(c.rgb))) c.rgb = vec3(0.0); gl_FragColor = vec4(min(c.rgb, vec3(400.0)), 1.0); }',
    }));
    if (q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.12, 0.4, 14); c.addPass(this.bloom); }
    c.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.grade.uniforms.uRes.value.set(w * pr, h * pr);
    c.addPass(this.grade);
    if (q.fxaa) c.addPass(new FXAAPass());
  }
  resize() {
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.r.setSize(innerWidth, innerHeight);
    this.composer.setSize(innerWidth, innerHeight);
    const pr = this.r.getPixelRatio();
    this.grade.uniforms.uRes.value.set(innerWidth * pr, innerHeight * pr);
    if (this.ao) this.ao.setSize(innerWidth * pr * 0.5, innerHeight * pr * 0.5);
  }
  render(dt) {
    this.grade.uniforms.uTime.value += dt;
    if (this.frameN++ % this.shadowEvery === 0) this.r.shadowMap.needsUpdate = true;
    this.composer.render(dt);
  }
}
