// Pune Metro 3D - boot, menu, cameras, input, main loop
import * as THREE from 'three';
import { LINES } from './core/data.js';
import { Renderer, QUALITY } from './render/renderer.js';
import { buildTextures } from './render/textures.js';
import { buildMaterials, MAT } from './render/materials.js';
import { Atmosphere } from './render/sky.js';
import { Route } from './world/route.js';
import { World } from './world/world.js';
import { prepareOSM } from './world/osmcity.js';
import { buildTerrain } from './world/terrain.js';
import { People } from './world/people.js';
import { Traffic } from './world/traffic.js';
import { TrainModel, CAR_LEN, drawDest } from './train/trainModel.js';
import { Game } from './game/game.js';
import { HUD, drawDMI } from './ui/hud.js';
import { Audio, Announcer } from './audio/audio.js';
import { PLAT_H, PLAT_OUT } from './world/station.js';
import { FP } from './world/city.js';
import { clamp, lerp, fmtTime } from './core/util.js';

const $ = (id) => document.getElementById(id);
const S = { line: 'aqua', dir: 0 };
// touch screen (phones, tablets); '#touch' in the URL forces the touch layout for testing on a desktop
const TOUCH = matchMedia('(pointer: coarse)').matches || /[#,]touch\b/.test(location.hash);
document.documentElement.classList.toggle('touch', TOUCH);

// ------------------------------------------------------------------ menu
function gpuName() {
  try {
    const c = document.createElement('canvas').getContext('webgl2');
    const ext = c.getExtension('WEBGL_debug_renderer_info');
    return ext ? c.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'WebGL2';
  } catch (e) { return ''; }
}
function setupMenu() {
  const cards = $('lineCards');
  for (const id of Object.keys(LINES)) {
    const L = LINES[id];
    const d = document.createElement('div');
    d.className = 'card' + (id === S.line ? ' sel' : '');
    d.style.setProperty('--lc', L.color);
    d.innerHTML = `<div class="t"><i></i>${L.number} · ${L.name}</div><p>${L.desc}</p>`;
    d.onclick = () => { S.line = id; [...cards.children].forEach((c) => c.classList.remove('sel')); d.classList.add('sel'); fillDir(); };
    cards.appendChild(d);
  }
  const fillDir = () => {
    const L = LINES[S.line], a = L.stations[0].en, b = L.stations[L.stations.length - 1].en;
    $('optDir').innerHTML = `<option value="0">${a} → ${b}</option><option value="1">${b} → ${a}</option>`;
  };
  fillDir();
  const g = gpuName();
  const weak = /intel|iris|uhd|hd graphics|mali|adreno|apple m1/i.test(g);
  const def = TOUCH ? 'low' : weak ? 'medium' : 'high';
  $('optQ').innerHTML = Object.entries(QUALITY).map(([k, q]) => `<option value="${k}" ${k === def ? 'selected' : ''}>${q.label}</option>`).join('');
  $('gpuInfo').textContent = g ? `GPU: ${g.replace(/ANGLE \(|\)$/g, '')}` : '';
  $('startBtn').onclick = () => {
    // phones: go fullscreen and hold landscape where the browser allows it (Android Chrome; iOS ignores this)
    if (TOUCH) {
      const d = document.documentElement;
      Promise.resolve(d.requestFullscreen?.({ navigationUI: 'hide' })).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
    }
    startGame();
  };
  const startGame = () => start({
    line: LINES[S.line], reversed: $('optDir').value === '1', hour: parseFloat($('optTime').value), weather: $('optWeather').value,
    q: $('optQ').value, ato: $('optAto').checked, voice: $('optVoice').checked,
  });
}

// ------------------------------------------------------------------ rain particles
class Rain {
  constructor(scene) {
    this.n = 5000;
    const pos = new Float32Array(this.n * 6);
    this.p = new Float32Array(this.n * 3);
    for (let i = 0; i < this.n; i++) { this.p[i * 3] = (Math.random() - 0.5) * 70; this.p[i * 3 + 1] = Math.random() * 40; this.p[i * 3 + 2] = (Math.random() - 0.5) * 70; }
    this.g = new THREE.BufferGeometry();
    this.g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.mesh = new THREE.LineSegments(this.g, new THREE.LineBasicMaterial({ color: 0xaab4bc, transparent: true, opacity: 0.32, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  // roof: { cx, cz, tx, tz, half, wide, top } - drops inside this covered box are not drawn (station roofs)
  update(dt, cam, on, roof) {
    this.mesh.visible = on;
    if (!on) return;
    const a = this.g.attributes.position.array, p = this.p;
    for (let i = 0; i < this.n; i++) {
      p[i * 3 + 1] -= 11 * dt; p[i * 3] += 1.2 * dt;
      if (p[i * 3 + 1] < -2) { p[i * 3 + 1] += 40; p[i * 3] = (Math.random() - 0.5) * 70; p[i * 3 + 2] = (Math.random() - 0.5) * 70; }
      const x = cam.x + p[i * 3], z = cam.z + p[i * 3 + 2];
      let y = cam.y - 15 + p[i * 3 + 1];
      if (y < 0) y = -100; // never below the street
      if (roof && y < roof.top) {
        const dx = x - roof.cx, dz = z - roof.cz;
        if (Math.abs(dx * roof.tx + dz * roof.tz) < roof.half && Math.abs(-dx * roof.tz + dz * roof.tx) < roof.wide) y = -100;
      }
      a[i * 6] = x; a[i * 6 + 1] = y; a[i * 6 + 2] = z;
      a[i * 6 + 3] = x - 0.08; a[i * 6 + 4] = y + 0.7; a[i * 6 + 5] = z;
    }
    this.g.attributes.position.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ boot a run
let G = null;
const setLoad = (f, t) => { $('loadBar').style.width = `${Math.round(f * 100)}%`; $('loadTxt').textContent = t; };
// yield to the browser so the loading bar repaints (MessageChannel is not throttled in background tabs)
const _mc = new MessageChannel(); const _yq = [];
_mc.port1.onmessage = () => { const r = _yq.shift(); r && r(); };
export const frame = () => new Promise((r) => { _yq.push(r); _mc.port2.postMessage(0); });

async function start(o) {
  try { sessionStorage.setItem(LAST, JSON.stringify({ ...o, line: Object.keys(LINES).find((k) => LINES[k] === o.line) })); } catch (_) { /* storage blocked */ }
  $('menu').style.display = 'none';
  $('loading').style.display = 'flex';
  try {
    await frame();
    const q = Object.assign({ key: o.q }, QUALITY[o.q]);
    const R = new Renderer($('app'), o.q);
    await buildTextures((f, name) => setLoad(f * 0.45, `Painting textures · ${name}`));
    buildMaterials();
    setLoad(0.48, 'Surveying the alignment'); await frame();
    const route = new Route(o.line, o.reversed);
    setLoad(0.51, 'Reading the map'); await frame();
    route.osm = prepareOSM(route);
    const scene = R.scene;
    const atm = new Atmosphere(R.r, scene, q);
    atm.hour = o.hour; atm.weather = o.weather;
    setLoad(0.55, 'Raising hills, rivers & the skyline'); await frame();
    const terrain = buildTerrain(scene, route, o.q);
    setLoad(0.7, 'Building streets, viaduct & stations'); await frame();
    const world = new World(scene, route, o.line, q);
    world.update(route.startS, 0, true);
    setLoad(0.84, 'Rolling out the train'); await frame();
    const uTime = { value: 0 };
    const train = new TrainModel(o.line, scene);
    const term = route.stations[route.stations.length - 1];
    drawDest(train.dest, term.en, term.mr);
    const people = new People(scene, route, q, uTime);
    const traffic = new Traffic(scene, route, q);
    const audio = new Audio();
    const announcer = new Announcer(); announcer.enabled = o.voice;
    const hud = new HUD(o.line, route);
    const game = new Game(route, { train, people, audio, announcer, hud, atmosphere: atm, ato: o.ato, startHour: o.hour });
    const rain = new Rain(scene);
    // station lighting after dark: a few real lights follow the station nearest the camera
    const stLights = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xfff0dc, 0, 60, 2); scene.add(l); stLights.push(l); }
    G = { R, route, scene, atm, terrain, world, train, people, traffic, audio, announcer, hud, game, rain, stLights, uTime, q, o,
      cam: { mode: 'cab', yaw: 0, pitch: -0.06, oy: 2.5, op: 0.32, dist: 42, track: null, fov: 62 }, keys: {}, paused: false, timeOff: 0, last: performance.now(),
      fpsAcc: 0, fpsN: 0, prBase: R.r.getPixelRatio(), pr: R.r.getPixelRatio() };
    window.__G = G; window.__THREE = THREE;
    train.place(route, game.phys.s, game.lat, 0);
    people.populate(game.phys.s, game.phys.s, game);
    traffic.update(0.016, game.phys.s);
    setLoad(0.92, 'Compiling shaders'); await frame();
    atm.update(0.016, R.camera.position);
    updateCamera(0.016);
    R.r.compile(scene, R.camera);
    setLoad(1, 'Ready'); await frame();
    $('loading').style.display = 'none';
    hud.show(true);
    setupInput();
    train.setCabView(true);
    hud.toast(o.ato ? 'ATO engaged – the train will depart on schedule.' : TOUCH ? 'Release the brake: hold POWER ▲. Drive to the next station.' : 'Release the brake: press W for power. Drive to the next station.', 'info', 7000);
    R.r.setAnimationLoop(loop);
  } catch (e) {
    console.error(e);
    $('err').innerHTML = 'Could not start: ' + (e && e.message ? e.message : e) + '<br><small>Try a lower graphics quality.</small>';
  }
}

// ------------------------------------------------------------------ input
function setupInput() {
  const k = G.keys;
  addEventListener('keydown', (e) => {
    if (e.repeat && !['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'].includes(e.code)) return;
    k[e.code] = true;
    if (act(e.code, e.repeat)) e.preventDefault();
  });
  addEventListener('keyup', (e) => { k[e.code] = false; if (e.code === 'Space') G.game.horn = false; G._rep = 0; });
  setupMouse();
  setupTouch();
  setupPause();
}

// one action per key; the touch buttons call the same codes
function act(code, repeat = false) {
  if (finished()) return false;
  // while paused only the pause, help and mute keys work
  if (G.paused && !['KeyP', 'Escape', 'KeyH', 'KeyM'].includes(code)) return false;
  if (!G.paused) { G.audio.init(); G.audio.resume(); }
  const ph = G.game.phys;
  {
    switch (code) {
      case 'KeyW': case 'ArrowUp': if (!repeat || (G._rep = (G._rep || 0) + 1) % 4 === 0) { ph.setNotch(ph.notch === -8 ? -7 : ph.notch + 1); } return true;
      case 'KeyS': case 'ArrowDown': if (!repeat || (G._rep = (G._rep || 0) + 1) % 4 === 0) ph.setNotch(ph.notch - 1); return true;
      case 'KeyC': ph.setNotch(0); break;
      case 'KeyE': ph.setNotch(-8); ph.emergency('Driver emergency brake'); break;
      case 'KeyQ': ph.resetEB(); break;
      case 'KeyA':
        if (ph.eb) { G.hud.toast(TOUCH ? 'Reset the emergency brake first (RESET button)' : 'Reset the emergency brake first (Q)', 'warn'); break; }
        ph.ato = !ph.ato; ph.notch = 0;
        G.hud.toast(ph.ato ? 'ATO engaged' : 'ATO off – manual driving (ATP supervised)', 'info'); break;
      case 'KeyO': ph.openDoors('L'); break;
      case 'KeyX': ph.closeDoors(); break;
      case 'Space': G.game.horn = true; return true;
      case 'Digit1': setCam('cab'); break;
      case 'Digit2': setCam('chase'); break;
      case 'Digit3': setCam('orbit'); break;
      case 'Digit4': setCam('track'); break;
      case 'Digit5': setCam('platform'); break;
      case 'KeyT': {
        const presets = [7.4, 9.2, 13, 17.35, 18.3, 21];
        const cur = (G.game.clock / 3600 + G.timeOff) % 24;
        const nx = presets.find((p) => p > cur + 0.05) ?? presets[0];
        G.timeOff += ((nx - cur) + 24) % 24;
        G.hud.toast(`Time: ${fmtTime(nx)}`, 'info', 2000); break;
      }
      case 'BracketLeft': G.timeOff -= 0.5; break;
      case 'BracketRight': G.timeOff += 0.5; break;
      case 'KeyN': {
        const w = ['clear', 'haze', 'monsoon'];
        G.atm.weather = w[(w.indexOf(G.atm.weather) + 1) % 3];
        G.hud.toast(`Weather: ${G.atm.weather}`, 'info', 2000); break;
      }
      case 'KeyH': { const h = $('help'); h.style.display = h.style.display === 'flex' ? 'none' : 'flex'; break; }
      case 'Tab': G.hud.toggle(); return true;
      case 'Cam': { const m = ['cab', 'chase', 'orbit', 'track', 'platform']; setCam(m[(m.indexOf(G.cam.mode) + 1) % m.length]); break; }
      case 'KeyM': G.audio.setMuted(!G.audio.muted); soundLabel(); if (!G.paused) G.hud.toast(G.audio.muted ? 'Sound off' : 'Sound on', 'info', 1200); break;
      case 'KeyP': case 'Escape':
        if ($('help').style.display === 'flex') { $('help').style.display = 'none'; break; }
        if (G.paused && $('pConfirm').style.display !== 'none') { pauseView(false); break; }
        setPaused(!G.paused); break;
    }
  }
  return false;
}

// ------------------------------------------------------------------ pause menu
const LAST = 'pm3d.last', RESTART = 'pm3d.restart';
const finished = () => $('results').style.display === 'flex';
function setPaused(p) {
  if (!G || p === G.paused || (p && finished())) return;
  G.paused = p;
  G.game.horn = false;
  for (const k in G.keys) G.keys[k] = false;
  const ctx = G.audio.ctx;
  if (ctx) { if (p) ctx.suspend(); else ctx.resume(); }
  if ('speechSynthesis' in window) { if (p) speechSynthesis.pause(); else speechSynthesis.resume(); }
  if (p) {
    const g = G.game, L = G.route.line || {}, nx = G.route.stations[g.stopIdx];
    $('pauseInfo').innerHTML = `${L.number ? L.number + ' · ' + L.name : ''}${nx ? ` · station: <b style="color:#fff">${nx.en}</b>` : ''}<br>Score <b style="color:#fff">${g.score}</b> · ${fmtTime((g.clock / 3600 + G.timeOff) % 24).slice(0, 5)}`;
    soundLabel(); pauseView(false);
  }
  $('pause').style.display = p ? 'flex' : 'none';
}
function soundLabel() { $('pSound').textContent = G.audio.muted ? 'Sound: off' : 'Sound: on'; }
// false = the main buttons, otherwise ask to confirm leaving the run
function pauseView(what) {
  $('pMain').style.display = what ? 'none' : '';
  $('pConfirm').style.display = what ? '' : 'none';
  if (what) {
    $('pConfirmTxt').textContent = what === 'menu' ? 'Leave this journey and go back to the menu? Your score so far will be lost.' : 'Start this journey again from the first station? Your score so far will be lost.';
    $('pYes').textContent = what === 'menu' ? '⌂ Back to menu' : '↻ Restart';
    $('pYes').onclick = what === 'menu' ? backToMenu : restartRun;
  }
}
// leaving a run reloads the page: it frees the whole city from GPU memory in one go
function reloadTo(hash) {
  history.replaceState(null, '', location.pathname + location.search + hash);
  location.reload();
}
function backToMenu() { reloadTo(/[#,]touch\b/.test(location.hash) ? '#touch' : ''); }
function restartRun() { try { sessionStorage.setItem(RESTART, '1'); } catch (_) { /* storage blocked */ } backToMenu(); }
window.pm3dMenu = backToMenu; window.pm3dRestart = restartRun;
function setupPause() {
  for (const b of document.querySelectorAll('#pause [data-p]')) {
    b.onclick = () => {
      switch (b.dataset.p) {
        case 'resume': setPaused(false); break;
        case 'restart': pauseView('restart'); break;
        case 'menu': pauseView('menu'); break;
        case 'cancel': pauseView(false); break;
        case 'help': $('help').style.display = 'flex'; break;
        case 'sound': G.audio.setMuted(!G.audio.muted); soundLabel(); break;
      }
    };
  }
  $('pauseBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); setPaused(true); });
  // pause when the player switches app or tab (phone call, notification, alt-tab)
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
}

function setupMouse() {
  const cv = G.R.r.domElement;
  let drag = false, lx = 0, ly = 0;
  cv.addEventListener('mousedown', (e) => { drag = true; lx = e.clientX; ly = e.clientY; G.audio.init(); G.audio.resume(); });
  addEventListener('mouseup', () => { drag = false; });
  addEventListener('mousemove', (e) => {
    if (!drag) return;
    const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
    look(dx, dy);
  });
  cv.addEventListener('wheel', (e) => zoom(e.deltaY > 0 ? 1.12 : 0.89), { passive: true });
  cv.addEventListener('dblclick', resetLook);
}
function look(dx, dy) {
  const c = G.cam;
  if (c.mode === 'cab') { c.yaw = clamp(c.yaw - dx * 0.004, -2.2, 2.2); c.pitch = clamp(c.pitch - dy * 0.004, -0.9, 0.6); }
  else { c.oy -= dx * 0.006; c.op = clamp(c.op + dy * 0.004, -0.05, 1.45); }
}
// f > 1 zooms out
function zoom(f) {
  const c = G.cam;
  if (c.mode === 'cab') c.fov = clamp(c.fov * Math.pow(f, 1.1), 30, 80);
  else c.dist = clamp(c.dist * f, 8, 400);
}
function resetLook() { G.cam.yaw = 0; G.cam.pitch = -0.06; }

// ------------------------------------------------------------------ touch
// on-screen driver controls (shown on touch screens) + one-finger look, pinch zoom, double-tap to reset
function setupTouch() {
  for (const b of document.querySelectorAll('#touch [data-k]')) {
    const code = b.dataset.k, hold = b.hasAttribute('data-hold'), rep = b.hasAttribute('data-rep');
    let t1 = 0, t2 = 0;
    const up = () => {
      clearTimeout(t1); clearInterval(t2); b.classList.remove('dn');
      if (hold && code === 'Space') G.game.horn = false;
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_) { /* synthetic or already released */ } b.classList.add('dn');
      navigator.vibrate?.(8);
      // the emergency button turns into "reset" while the emergency brake is on
      const c = code === 'KeyE' && G.game.phys.eb ? 'KeyQ' : code;
      act(c);
      if (rep) t1 = setTimeout(() => { t2 = setInterval(() => act(c), 140); }, 380);
    });
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  const cv = G.R.r.domElement;
  let pts = new Map(), pinch = 0, lastTap = 0, tapX = 0, tapY = 0, moved = 0;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  cv.addEventListener('touchstart', (e) => {
    e.preventDefault(); G.audio.init(); G.audio.resume();
    for (const t of e.changedTouches) pts.set(t.identifier, { x: t.clientX, y: t.clientY });
    if (pts.size === 2) pinch = dist();
    if (pts.size === 1) { moved = 0; tapX = e.changedTouches[0].clientX; tapY = e.changedTouches[0].clientY; }
  }, { passive: false });
  cv.addEventListener('touchmove', (e) => {
    e.preventDefault();
    if (pts.size === 1) {
      const t = e.changedTouches[0], p = pts.get(t.identifier);
      if (!p) return;
      const dx = t.clientX - p.x, dy = t.clientY - p.y;
      moved += Math.abs(dx) + Math.abs(dy);
      look(dx * 1.4, dy * 1.4);
    }
    for (const t of e.changedTouches) if (pts.has(t.identifier)) pts.set(t.identifier, { x: t.clientX, y: t.clientY });
    if (pts.size === 2) { const d = dist(); if (pinch > 0 && d > 0) zoom(pinch / d); pinch = d; }
  }, { passive: false });
  const end = (e) => {
    for (const t of e.changedTouches) pts.delete(t.identifier);
    if (pts.size < 2) pinch = 0;
    if (e.type === 'touchend' && pts.size === 0 && moved < 12) {
      const now = performance.now(), t = e.changedTouches[0];
      if (now - lastTap < 320 && Math.hypot(t.clientX - tapX, t.clientY - tapY) < 40) { resetLook(); lastTap = 0; } else lastTap = now;
    }
  };
  cv.addEventListener('touchend', end);
  cv.addEventListener('touchcancel', end);
}
function setCam(m) {
  const c = G.cam;
  c.mode = m; c.track = null;
  G.train.setCabView(m === 'cab');
  G.hud.toast({ cab: 'Cab view', chase: 'Chase camera', orbit: 'Orbit camera (drag / wheel)', track: 'Trackside cinematic', platform: 'Platform camera' }[m], 'info', 1500);
}

// ------------------------------------------------------------------ cameras
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
function updateCamera(dt) {
  const { R, train, route, game } = G, c = G.cam, cam = R.camera;
  const lead = train.cars[0];
  lead.updateMatrixWorld();
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(lead.quaternion);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(lead.quaternion);
  let fov = 55, near = 0.3;
  if (c.mode === 'cab') {
    // slight sway with track irregularities & speed
    const t = performance.now() / 1000, v = game.phys.v;
    const sway = Math.min(1, v / 20);
    const E = G.train.eye;
    _v.set(E.x + Math.sin(t * 1.7) * 0.006 * sway, E.y + Math.sin(t * 3.1) * 0.008 * sway, E.z).applyMatrix4(lead.matrixWorld);
    cam.position.copy(_v);
    _e.set(c.pitch + game.phys.a * 0.004, c.yaw, Math.sin(t * 2.3) * 0.002 * sway, 'YXZ');
    cam.quaternion.copy(lead.quaternion).multiply(_q.setFromEuler(_e));
    fov = c.fov; near = 0.12;
  } else if ((c.mode === 'chase' || c.mode === 'orbit') && route.underground(game.phys.s + 20)) {
    // no room for an outside camera in a tunnel: look back at the train from the track ahead
    const s = game.phys.s + 24, f = route.frame(s, {});
    cam.position.set(f.x + f.rx * -3.2, f.y + 3.4, f.z + f.rz * -3.2);
    cam.lookAt(lead.position.clone().add(new THREE.Vector3(0, 1.6, 0)));
    c.inited = false;
  } else if (c.mode === 'chase') {
    const tgt = lead.position.clone().addScaledVector(fwd, 8).add(new THREE.Vector3(0, 2.5, 0));
    const want = lead.position.clone().addScaledVector(fwd, -c.dist * 0.6).addScaledVector(right, -c.dist * 0.25).add(new THREE.Vector3(0, c.dist * 0.22 + 3, 0));
    if (!c.inited) { cam.position.copy(want); c.inited = true; }
    cam.position.lerp(want, 1 - Math.exp(-dt * 3));
    cam.lookAt(tgt);
  } else if (c.mode === 'orbit') {
    const mid = train.cars[1].position.clone().add(new THREE.Vector3(0, 2, 0));
    const yaw = Math.atan2(-fwd.x, -fwd.z) + c.oy;
    cam.position.set(mid.x + Math.sin(yaw) * Math.cos(c.op) * c.dist, mid.y + Math.sin(c.op) * c.dist, mid.z + Math.cos(yaw) * Math.cos(c.op) * c.dist);
    if (cam.position.y < 1.5) cam.position.y = 1.5;
    cam.lookAt(mid);
  } else if (c.mode === 'track') {
    const s = game.phys.s;
    if (!c.track || s > c.track.s + 60 || c.track.s - s > 600) {
      const ts = clamp(s + 260 + Math.random() * 120, 0, route.N - 1);
      const side = Math.random() < 0.5 ? -1 : 1;
      const low = Math.random() < 0.6;
      const p = route.point(ts, side * (low ? FP + 1.5 : 16 + Math.random() * 30), low ? 1.65 : 18 + Math.random() * 20);
      if (route.riverAt(ts) < 30) p.y = 4;
      // in a tunnel: stand on the emergency walkway beside the track
      if (route.underground(ts)) route.point(ts, -4.1, route.frame(ts, {}).y + 2.1, p);
      c.track = { s: ts, p };
    }
    cam.position.copy(c.track.p);
    cam.lookAt(lead.position.clone().addScaledVector(fwd, -6).add(new THREE.Vector3(0, 2, 0)));
    fov = 42;
  } else if (c.mode === 'platform') {
    const st = game.station;
    const p = route.point(st.stopS + 12, -(PLAT_OUT - 1.4));
    p.y += PLAT_H + 1.62;
    cam.position.copy(p);
    const lookS = Math.min(game.phys.s - 10, st.stopS - 20);
    cam.lookAt(route.point(lookS, -2.1, route.frame(lookS, {}).y + 2.2));
    fov = 50;
  }
  if (Math.abs(cam.fov - fov) > 0.01 || cam.near !== near) { cam.fov = fov; cam.near = near; cam.far = 40000; cam.updateProjectionMatrix(); }
}

// ------------------------------------------------------------------ loop
let dmiT = 0, hudT = 0;
function loop() {
  const now = performance.now();
  const rdt = Math.min(0.1, (now - G.last) / 1000); G.last = now;
  const dt = G.paused ? 0 : rdt;
  const { R, game, train, route, world, people, traffic, atm, audio, uTime } = G;
  uTime.value += dt;
  if (dt > 0) {
    const n = Math.ceil(dt / (1 / 60));
    for (let i = 0; i < n; i++) game.update(dt / n);
    train.doorOpen.L = game.phys.doors.L; train.doorOpen.R = game.phys.doors.R;
  }
  train.place(route, game.phys.s, game.lat, game.wheelRot);
  // handle
  const h = train.cab.userData.handle;
  h.rotation.x = -game.phys.notch * 0.09;
  updateCamera(rdt);
  const cam = R.camera;
  const camS = G.cam.mode === 'cab' || G.cam.mode === 'chase' || G.cam.mode === 'orbit' ? game.phys.s : route.project(cam.position.x, cam.position.z, Math.round(game.phys.s));
  world.update(Math.min(game.phys.s, camS), 5);
  people.populate(game.phys.s, camS, game);
  people.update(dt, uTime.value, R.camera.position);
  traffic.update(dt, camS);
  // atmosphere / lighting
  atm.hour = ((game.clock / 3600 + G.timeOff) % 24 + 24) % 24;
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); fwd.y = 0; fwd.normalize();
  const focus = cam.position.clone().addScaledVector(fwd, atm.shadowSize * 0.55); focus.y = 0;
  // underground: daylight fades out, tunnel lighting takes over
  const camUnder = route.underground(camS) && cam.position.y < -3 ? 1 : 0;
  atm.under += (camUnder - atm.under) * (1 - Math.exp(-rdt * 5));
  const L = atm.update(dt || 0.016, cam.position, focus);
  R.r.toneMappingExposure = lerp(R.r.toneMappingExposure, atm.exposure(), 0.05);
  let nearSt = route.allStations[0];
  for (const st of route.allStations) if (Math.abs(st.s - camS) < Math.abs(nearSt.s - camS)) nearSt = st;
  G.stLights.forEach((l, i) => {
    route.point(lerp(nearSt.p0 + 22, nearSt.p1 - 22, i / 2), 0, undefined, l.position);
    l.position.y += PLAT_H + (nearSt.ug ? 3.9 : 5.2);
    l.intensity = (nearSt.ug ? 1 : atm.night) * 140;
  });
  train.setNight(clamp(atm.night * 1.2, 0, 1));
  const glow = Math.max(atm.night, atm.under);
  if (R.bloom) { R.bloom.enabled = G.q.key === 'high' || G.q.key === 'ultra' || glow > 0.02; R.bloom.threshold = lerp(14, 2.6, glow); R.bloom.strength = lerp(0.12, 0.22, glow); }
  world.setNight(atm.night);
  const fogC = R.scene.fog.color;
  const fm = G.terrain.userData.farMat;
  if (fm) fm.color.setRGB(lerp(0.33, fogC.r, 0.62), lerp(0.37, fogC.g, 0.62), lerp(0.35, fogC.b, 0.62));
  if (MAT.water.normalMap) { MAT.water.normalMap.offset.x += dt * 0.004; MAT.water.normalMap.offset.y += dt * 0.002; }
  const rainy = atm.weather === 'monsoon';
  // rain: none underground, none under the roof of the nearest elevated station
  const roof = nearSt.ug ? null : (() => { const f = route.frame(nearSt.s, {}); return { cx: f.x, cz: f.z, tx: f.tx, tz: f.tz, half: (nearSt.p1 - nearSt.p0) / 2 + 14, wide: 11.4, top: f.y + PLAT_H + 9.5 }; })();
  G.rain.update(dt, cam.position, rainy && atm.under < 0.5, roof);
  const frontS = game.phys.s, stF = route.stationAt(frontS, 10);
  const frontCovered = route.underground(frontS) || (stF && !stF.ug && frontS > stF.p0 - 12 && frontS < stF.p1 + 12);
  R.grade.uniforms.uRain.value = rainy && G.cam.mode === 'cab' && !frontCovered ? 1 : 0;
  R.grade.uniforms.uWarm.value = L.golden;
  // wiper in the rain
  const wp = train.cab.userData.wiper;
  wp.rotation.z = rainy && atm.under < 0.5 ? Math.sin(uTime.value * 2.2) * 0.75 - 0.75 : -1.5;
  // audio
  audio.update(rdt, { v: game.phys.v, demand: game.phys.demand, horn: game.horn, inside: G.cam.mode === 'cab', night: atm.night > 0.5, rain: rainy && atm.under < 0.5, under: route.underground(camS) && cam.position.y < 0 ? 1 : 0 });
  // HUD + DMI + PIDS at ~10 Hz
  hudT -= rdt; dmiT -= rdt;
  if (hudT <= 0) { hudT = 0.1; G.hud.update(game, atm); world.updatePIDS(game, fmtTime(game.clock / 3600).slice(0, 5)); }
  if (dmiT <= 0 && G.cam.mode === 'cab') { dmiT = 0.12; train.drawDMI((x, w, hh) => drawDMI(x, w, hh, game)); train.drawTCMS(game); }
  R.render(rdt);
  adaptResolution(rdt);
}

// dynamic resolution keeps integrated GPUs smooth
function adaptResolution(dt) {
  G.fpsAcc += dt; G.fpsN++;
  if (G.fpsAcc < 2.5) return;
  const fps = G.fpsN / G.fpsAcc;
  G.fpsAcc = 0; G.fpsN = 0;
  let pr = G.pr;
  if (fps < 26 && pr > 0.6) pr = Math.max(0.6, pr - 0.1);
  else if (fps > 50 && pr < G.prBase) pr = Math.min(G.prBase, pr + 0.1);
  if (pr !== G.pr) {
    G.pr = pr;
    G.R.r.setPixelRatio(pr);
    G.R.composer.setPixelRatio(pr);
    G.R.resize();
  }
}

setupMenu();
restoreMenu();
function restoreMenu() {
  let o = null, again = false;
  try { o = JSON.parse(sessionStorage.getItem(LAST) || 'null'); again = sessionStorage.getItem(RESTART) === '1'; sessionStorage.removeItem(RESTART); } catch (_) { return; }
  if (!o || !LINES[o.line]) return;
  if (again && !location.hash.startsWith('#auto')) { start({ ...o, line: LINES[o.line] }); return; }
  const card = [...$('lineCards').children][Object.keys(LINES).indexOf(o.line)];
  card?.onclick();
  $('optDir').value = o.reversed ? '1' : '0';
  for (const [id, v] of [['optTime', String(o.hour)], ['optWeather', o.weather], ['optQ', o.q]]) if ([...$(id).options].some((x) => x.value === v)) $(id).value = v;
  $('optAto').checked = !!o.ato; $('optVoice').checked = !!o.voice;
}
// quick start for testing: PuneMetro3D.html#auto[,q=low][,t=17.35][,w=monsoon][,ato]
if (location.hash.startsWith('#auto')) {
  const h = Object.fromEntries(location.hash.slice(1).split(',').map((kv) => kv.split('=')));
  start({ line: LINES[h.line || 'aqua'], reversed: 'rev' in h, hour: parseFloat(h.t || '9.2'), weather: h.w || 'clear', q: h.q || 'medium', ato: 'ato' in h, voice: false });
}
