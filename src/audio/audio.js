import { ANNOUNCE, ORDER, SIDE, LINE_NAMES } from './announcements.js';
import { LINES } from '../core/data.js';
// Procedural audio (no sound files): traction inverter whine, rolling & wind noise, brake squeal,
// door chimes, horn, city ambience with honking. Announcements via the OS's offline speech voices.
import { clamp } from '../core/util.js';

export class Audio {
  constructor() {
    this.ctx = null; this.muted = false; this.ready = false;
  }
  init() {
    if (this.ctx) return;
    const C = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.master = C.createGain(); this.master.gain.value = 0.7; this.master.connect(C.destination);
    // noise buffers
    const mk = (type) => {
      const b = C.createBuffer(1, C.sampleRate * 3, C.sampleRate), d = b.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
      }
      return b;
    };
    this.white = mk('white'); this.brown = mk('brown');
    const loop = (buf) => { const s = C.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
    // ---- rolling rumble
    this.roll = C.createGain(); this.roll.gain.value = 0;
    const rf = C.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 380;
    loop(this.brown).connect(rf); rf.connect(this.roll); this.roll.connect(this.master);
    this.rollF = rf;
    // ---- wind
    this.wind = C.createGain(); this.wind.gain.value = 0;
    const wf = C.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 900; wf.Q.value = 0.4;
    loop(this.white).connect(wf); wf.connect(this.wind); this.wind.connect(this.master);
    // ---- traction inverter (IGBT VVVF): two detuned saws through a resonant bandpass + carrier tone
    this.mot = C.createGain(); this.mot.gain.value = 0;
    this.motF = C.createBiquadFilter(); this.motF.type = 'bandpass'; this.motF.Q.value = 6;
    this.o1 = C.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = C.createOscillator(); this.o2.type = 'square';
    const g2 = C.createGain(); g2.gain.value = 0.25;
    this.o1.connect(this.motF); this.o2.connect(g2); g2.connect(this.motF);
    this.motF.connect(this.mot); this.mot.connect(this.master);
    this.carrier = C.createOscillator(); this.carrier.type = 'sine'; this.carrier.frequency.value = 1250;
    this.carG = C.createGain(); this.carG.gain.value = 0;
    this.carrier.connect(this.carG); this.carG.connect(this.master);
    this.o1.start(); this.o2.start(); this.carrier.start();
    // ---- brake squeal
    this.sq = C.createOscillator(); this.sq.type = 'sine'; this.sq.frequency.value = 2650;
    this.sqG = C.createGain(); this.sqG.gain.value = 0;
    this.sq.connect(this.sqG); this.sqG.connect(this.master); this.sq.start();
    // ---- horn
    this.hornG = C.createGain(); this.hornG.gain.value = 0;
    const hf = C.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1800;
    for (const f of [311, 392]) { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(hf); o.start(); }
    hf.connect(this.hornG); this.hornG.connect(this.master);
    // ---- city ambience
    this.city = C.createGain(); this.city.gain.value = 0;
    const cf = C.createBiquadFilter(); cf.type = 'lowpass'; cf.frequency.value = 700;
    loop(this.brown).connect(cf); cf.connect(this.city); this.city.connect(this.master);
    // ---- rain
    this.rain = C.createGain(); this.rain.gain.value = 0;
    const rnf = C.createBiquadFilter(); rnf.type = 'highpass'; rnf.frequency.value = 1500;
    loop(this.white).connect(rnf); rnf.connect(this.rain); this.rain.connect(this.master);
    // ---- underground: ventilation hum + tunnel rumble (replaces the street)
    this.tun = C.createGain(); this.tun.gain.value = 0;
    const tf = C.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 180;
    loop(this.brown).connect(tf); tf.connect(this.tun); this.tun.connect(this.master);
    this.honkT = 2;
    this.ready = true;
  }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.7; }
  // per-frame update
  update(dt, st) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, k = 0.08;
    const v = st.v, kmh = v * 3.6;
    const inside = st.inside ? 0.55 : 1;
    const U = clamp(st.under || 0, 0, 1); // 0 open air .. 1 underground
    // tunnel walls reflect the wheel/rail roar back at the train
    this.roll.gain.setTargetAtTime(clamp(kmh / 80, 0, 1) * 0.45 * (st.inside ? 0.8 : 1) * (1 + 0.7 * U), t, k);
    this.rollF.frequency.setTargetAtTime(160 + kmh * 6, t, k);
    this.wind.gain.setTargetAtTime(clamp((kmh / 80) ** 2, 0, 1) * 0.12 * inside, t, k);
    // motor: pitch rises with speed; louder with traction or electric braking effort
    const effort = clamp(Math.abs(st.demand), 0, 1.2);
    const f = 90 + kmh * 26;
    this.o1.frequency.setTargetAtTime(f, t, 0.05);
    this.o2.frequency.setTargetAtTime(f * 1.5, t, 0.05);
    this.motF.frequency.setTargetAtTime(f * 2.2, t, 0.05);
    this.mot.gain.setTargetAtTime(kmh > 0.5 || st.demand > 0.05 ? effort * 0.14 * inside * (kmh < 70 ? 1 : 0.7) : 0, t, 0.08);
    this.carG.gain.setTargetAtTime(kmh < 18 && effort > 0.05 ? 0.018 * effort * inside : 0, t, 0.1);
    this.carrier.frequency.setTargetAtTime(kmh < 6 ? 1050 + kmh * 40 : 1250, t, 0.1);
    // squeal near standstill under braking
    this.sqG.gain.setTargetAtTime(st.demand < -0.2 && kmh > 0.3 && kmh < 9 ? 0.02 * inside : 0, t, 0.06);
    this.sq.frequency.setTargetAtTime(2500 + Math.sin(t * 9) * 60, t, 0.05);
    this.hornG.gain.setTargetAtTime(st.horn ? 0.16 : 0, t, 0.02);
    // no street traffic below ground
    this.city.gain.setTargetAtTime((st.inside ? 0.06 : 0.22) * (st.night ? 0.5 : 1) * (1 - U), t, 0.3);
    this.tun.gain.setTargetAtTime(U * (0.05 + clamp(kmh / 80, 0, 1) * 0.12) * (st.inside ? 0.7 : 1), t, 0.3);
    this.rain.gain.setTargetAtTime(st.rain ? (st.inside ? 0.08 : 0.16) : 0, t, 0.5);
    // random honks from traffic below (very Pune)
    this.honkT -= dt;
    if (this.honkT < 0) {
      this.honkT = 0.6 + Math.random() * (st.night ? 8 : 3);
      if (U < 0.2) this.honk(st.inside ? 0.025 : 0.06);
    }
  }
  honk(vol) {
    const C = this.ctx, t = C.currentTime;
    const type = Math.random();
    const g = C.createGain(); g.gain.value = 0; g.connect(this.master);
    const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400 + Math.random() * 1500; lp.connect(g);
    const base = type < 0.4 ? 420 + Math.random() * 80 : type < 0.75 ? 600 + Math.random() * 150 : 330;
    const oscs = [base, base * 1.26].map((fq) => { const o = C.createOscillator(); o.type = type < 0.75 ? 'square' : 'sawtooth'; o.frequency.value = fq; o.connect(lp); o.start(t); return o; });
    const n = type < 0.5 ? 1 + Math.floor(Math.random() * 3) : 1;
    let tt = t;
    for (let i = 0; i < n; i++) {
      const len = 0.12 + Math.random() * (n === 1 ? 0.5 : 0.12);
      g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(vol, tt + 0.01); g.gain.setValueAtTime(vol, tt + len); g.gain.linearRampToValueAtTime(0, tt + len + 0.03);
      tt += len + 0.08;
    }
    oscs.forEach((o) => o.stop(tt + 0.1));
  }
  beep(freqs, dur = 0.18, vol = 0.12, gap = 0.04) {
    if (!this.ready) return;
    const C = this.ctx; let t = C.currentTime + 0.02;
    for (const f of freqs) {
      const o = C.createOscillator(), g = C.createGain();
      o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(this.master);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.start(t); o.stop(t + dur + 0.05); t += dur + gap;
    }
  }
  doorChime() { this.beep([988, 784, 988, 784, 988, 784], 0.16, 0.1, 0.06); }
  doorOpenChime() { this.beep([659, 880], 0.35, 0.09, 0.05); }
  ding() { this.beep([1046, 1318, 1568], 0.25, 0.08, 0.02); }
  warn() { this.beep([1400, 1400], 0.1, 0.07, 0.08); }
  hiss() {
    if (!this.ready) return;
    const C = this.ctx, t = C.currentTime;
    const s = C.createBufferSource(); s.buffer = this.white;
    const f = C.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3000;
    const g = C.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + 1.3);
  }
}

// Station announcements in Marathi / Hindi / English using installed (offline) voices
export class Announcer {
  constructor() {
    this.ok = 'speechSynthesis' in window;
    this.voices = [];
    this.enabled = true;
    if (this.ok) {
      const load = () => { this.voices = speechSynthesis.getVoices(); };
      load(); speechSynthesis.onvoiceschanged = load;
    }
  }
  voice(langs) {
    for (const l of langs) {
      const v = this.voices.find((x) => x.lang && x.lang.toLowerCase().startsWith(l) && x.localService !== false);
      if (v) return v;
    }
    return null;
  }
  // parts: [[text, lang], ...] spoken in sequence after the chime
  say(parts, delay = 0.9) {
    if (!this.ok || !this.enabled) return;
    speechSynthesis.cancel();
    clearTimeout(this._t);
    const voices = { mr: ['mr', 'hi'], hi: ['hi', 'mr'], en: ['en-in', 'en-gb', 'en'] };
    this._t = setTimeout(() => {
      for (const [text, lang] of parts) {
        if (!text) continue;
        const u = new SpeechSynthesisUtterance(text);
        const v = this.voice(voices[lang]);
        if (!v && lang !== 'en') continue; // no Indian voice installed: skip rather than mispronounce
        if (v) { u.voice = v; u.lang = v.lang; }
        u.rate = lang === 'en' ? 0.92 : 0.88; u.volume = 0.85;
        speechSynthesis.speak(u);
      }
    }, delay * 1000);
  }
  // build the three-language message from the templates in announcements.js
  play(key, vars = {}, extraKey) {
    const T = ANNOUNCE[key]; if (!T) return;
    const parts = ORDER.map((lang) => {
      const fill = (tpl) => (tpl || '').replace(/\{(\w+)\}/g, (_, k) => {
        if (k === 'side') return SIDE[lang];
        const v = vars[k];
        return v == null ? '' : typeof v === 'object' ? v[lang] ?? v.en : v;
      });
      let t = fill(T[lang]);
      if (extraKey && ANNOUNCE[extraKey]) t += ' ' + fill(ANNOUNCE[extraKey][lang]);
      return [t.trim(), lang];
    });
    this.say(parts);
  }
  // station in a language: Devanagari name for Marathi + Hindi
  static stName(st) { return { mr: st.mr, hi: st.mr, en: st.en }; }
  next(st, interchange, lines) { this.play('next', { st: Announcer.stName(st), lines }, interchange ? 'interchange' : null); }
  arriving(st) { this.play('arriving', { st: Announcer.stName(st) }); }
  arrived(st, terminal) { if (terminal) this.play('terminus', { st: Announcer.stName(st) }); }
  departure(term) { this.play('departure', { term: Announcer.stName(term) }); }
  closing() { this.play('closing', {}); }
}

// other lines serving a station with the same name (interchanges), as language-keyed text
export function interchangeLines(lineId, st) {
  const ids = Object.keys(LINES).filter((id) => id !== lineId && LINES[id].stations.some((x) => x.en === st.en && !x.uc));
  const out = {};
  for (const lang of ORDER) out[lang] = ids.map((id) => LINE_NAMES[id][lang]).join(lang === 'en' ? ' and ' : lang === 'mr' ? ' आणि ' : ' और ');
  return ids.length ? out : null;
}
