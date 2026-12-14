// Atmosphere: physically based sky (Preetham) with clouds, sun & moon, image based lighting, haze.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { clamp, smoothstep, lerp } from '../core/util.js';
import { setNightFactor, setWet } from './materials.js';

export class Atmosphere {
  constructor(renderer, scene, quality) {
    this.renderer = renderer; this.scene = scene; this.q = quality;
    this.sky = new Sky();
    this.sky.scale.setScalar(40000);
    this.sky.material.fog = false;
    scene.add(this.sky);
    // second sky in its own scene, used to bake the environment map (IBL)
    this.envScene = new THREE.Scene();
    this.envSky = new Sky(); this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);
    this.envGround = new THREE.Mesh(new THREE.CircleGeometry(900, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x6b6052 }));
    this.envGround.position.y = -5;
    this.envScene.add(this.envGround);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = quality.shadow > 0;
    const sz = quality.shadow >= 4096 ? 140 : 110;
    Object.assign(this.sun.shadow.camera, { left: -sz, right: sz, top: sz, bottom: -sz, near: 1, far: 900 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.mapSize.set(quality.shadow || 512, quality.shadow || 512);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.06;
    this.shadowSize = sz;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd4ff, 0x6a5a48, 0.6);
    scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xc8c4b8, 0.00028);

    this.hour = 9;
    this.weather = 'clear'; // clear | haze | monsoon
    this.lastEnvHour = -99; this.lastEnvWeather = '';
    this.sunDir = new THREE.Vector3();
    this.night = 0;
    this.wet = 0;
    this.under = 0; // 0 = open air, 1 = camera in a tunnel / underground station
    this.envI = 0.12;
  }

  // Pune in December: sun rises ESE, passes south at ~48 deg, sets WSW
  sunPosition(h) {
    const rise = 6.95, set = 17.95;
    const t = (h - rise) / (set - rise);
    const elev = 48 * Math.sin(Math.PI * t); // negative at night
    const az = 112 + t * 136;
    const e = THREE.MathUtils.degToRad(elev), a = THREE.MathUtils.degToRad(az);
    return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  }

  update(dt, camPos, focus) {
    const h = this.hour;
    const dir = this.sunPosition(h);
    this.sunDir.copy(dir);
    const elev = dir.y;
    const mon = this.weather === 'monsoon', haze = this.weather === 'haze';
    const day = smoothstep(-0.12, 0.12, elev);
    this.night = 1 - smoothstep(-0.16, 0.04, elev);
    const golden = smoothstep(0.35, 0.05, elev) * day;

    // sky parameters
    for (const s of [this.sky, this.envSky]) {
      const u = s.material.uniforms;
      u.sunPosition.value.copy(dir);
      u.turbidity.value = mon ? 12 : haze ? 9 : 5.5;
      u.rayleigh.value = mon ? 0.6 : lerp(1.4, 2.6, golden);
      u.mieCoefficient.value = mon ? 0.02 : haze ? 0.012 : 0.006;
      u.mieDirectionalG.value = 0.82;
      if (u.cloudCoverage) {
        u.cloudCoverage.value = mon ? 0.92 : haze ? 0.35 : 0.42;
        u.cloudDensity.value = mon ? 0.9 : 0.45;
        u.cloudScale.value = 0.00025;
        u.cloudSpeed.value = mon ? 0.00006 : 0.00002;
        u.time.value += dt * 0.5;
      }
      u.showSunDisc && (u.showSunDisc.value = mon ? 0 : 1);
    }

    // sun light colour: white at noon, amber at golden hour, cold moonlight at night
    const sunCol = new THREE.Color().setRGB(1, lerp(0.97, 0.62, golden), lerp(0.92, 0.38, golden));
    let sunI = day * lerp(4.2, 2.4, golden) * (mon ? 0.18 : haze ? 0.7 : 1);
    if (this.night > 0.5) {
      // moon (opposite side, dim and blue)
      this.sun.color.setRGB(0.55, 0.65, 0.95);
      this.sun.intensity = 0.12 * (mon ? 0.3 : 1);
      this.sun.position.copy(dir).multiplyScalar(-1);
      this.sun.position.y = Math.abs(this.sun.position.y) + 0.5;
    } else {
      this.sun.color.copy(sunCol);
      this.sun.intensity = sunI;
      this.sun.position.copy(dir);
      if (this.sun.position.y < 0.05) this.sun.position.y = 0.05;
    }
    const U = this.under;
    this.sun.intensity *= 1 - U;
    // shadow box follows the camera focus, snapped to texels to avoid shimmering
    const f = focus || camPos;
    const texel = (this.shadowSize * 2) / this.sun.shadow.mapSize.x;
    const fx = Math.round(f.x / texel) * texel, fz = Math.round(f.z / texel) * texel;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.normalize().multiplyScalar(400).add(this.sun.target.position);
    this.sun.target.updateMatrixWorld();

    // ambient sky/ground light
    this.hemi.intensity = lerp(0.16, mon ? 0.42 : 0.2, day); // night: sodium/LED sky glow of the city
    this.hemi.color.setRGB(lerp(0.3, 0.72, day), lerp(0.28, 0.8, day), lerp(0.36, 1, day));
    this.hemi.groundColor.setRGB(lerp(0.22, 0.42, day), lerp(0.14, 0.36, day), lerp(0.08, 0.3, day));
    if (U > 0) { // fluorescent fill light underground
      this.hemi.intensity = lerp(this.hemi.intensity, 0.2, U);
      this.hemi.color.lerp(new THREE.Color(0.9, 0.92, 0.95), U); this.hemi.groundColor.lerp(new THREE.Color(0.35, 0.33, 0.3), U);
    }

    // haze / fog colour roughly matches the horizon
    const fogCol = new THREE.Color();
    if (mon) fogCol.setRGB(0.36, 0.39, 0.41).multiplyScalar(lerp(0.08, 1, day));
    else fogCol.setRGB(lerp(0.78, 0.95, golden), lerp(0.8, 0.74, golden), lerp(0.82, 0.58, golden)).multiplyScalar(lerp(0.06, 1, day));
    this.scene.fog.color.copy(fogCol);
    // monsoon: a uniform low overcast replaces the clear sky (sky dome hidden, background = haze)
    this.sky.visible = !mon; this.envSky.visible = !mon;
    this.scene.background = mon ? fogCol.clone() : null;
    this.envScene.background = mon ? fogCol.clone().multiplyScalar(1.3) : null;
    this.scene.fog.density = mon ? 0.0011 : haze ? 0.00055 : 0.00026 + golden * 0.00008;
    if (U > 0) { this.scene.fog.color.lerp(new THREE.Color(0.025, 0.026, 0.03), U); this.scene.fog.density = lerp(this.scene.fog.density, 0.0035, U); }
    this.envGround.material.color.setRGB(0.42, 0.37, 0.31).multiplyScalar(lerp(0.05, 1, day));

    // environment map refresh (expensive - only when lighting really changed)
    if (Math.abs(h - this.lastEnvHour) > 0.25 || this.weather !== this.lastEnvWeather) {
      this.lastEnvHour = h; this.lastEnvWeather = this.weather;
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 2000);
      this.scene.environment = this.envRT.texture;
      this.envI = lerp(0.04, mon ? 0.3 : 0.12, day);
    }
    this.scene.environmentIntensity = lerp(this.envI, 0.04, U);
    // wetness eases in/out
    const wetTarget = mon ? 1 : 0;
    this.wet += clamp(wetTarget - this.wet, -dt * 0.05, dt * 0.05);
    setWet(this.wet);
    setNightFactor(Math.max(U, clamp(this.night + (mon ? 0.25 * day : 0), 0, 1)), mon);
    return { day, night: this.night, golden };
  }
  exposure() {
    const mon = this.weather === 'monsoon';
    const e = lerp(0.75, mon ? 0.72 : 0.62, smoothstep(-0.15, 0.2, this.sunDir.y)) * (this.night > 0.6 ? 1.6 : 1);
    return lerp(e, 1.25, this.under);
  }
}
