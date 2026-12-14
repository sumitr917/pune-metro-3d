// Heads-up display (DOM) + the driver's DMI screen drawn onto the cab canvas.
import { NOTCH } from '../train/physics.js';
import { fmtTime, clamp } from '../core/util.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor(line, route) {
    this.line = line; this.route = route;
    this.el = $('hud');
    document.documentElement.style.setProperty('--line', line.color);
    $('lineBadge').textContent = `${line.number} · ${line.name}`;
    this.buildStrip();
    this.visible = true;
  }
  show(v) { this.el.style.display = v ? 'block' : 'none'; }
  toggle() { this.visible = !this.visible; this.el.classList.toggle('min', !this.visible); }
  buildStrip() {
    const s = $('strip');
    s.innerHTML = '';
    this.route.stations.forEach((st, i) => {
      const d = document.createElement('div');
      d.className = 'stn'; d.id = 'stn' + i;
      d.innerHTML = `<span class="dot"></span><span class="nm">${st.en}<small>${st.mr}</small></span><span class="tt" id="tt${i}"></span>`;
      s.appendChild(d);
    });
  }
  toast(msg, kind = 'info', ms = 4000) {
    const t = document.createElement('div');
    t.className = 'toast ' + kind; t.textContent = msg;
    $('toasts').prepend(t);
    while ($('toasts').children.length > 4) $('toasts').lastChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 700); }, ms);
  }
  stopReport(st, err, late, pts) {
    const el = $('stopRep');
    const cm = Math.round(err * 100);
    el.innerHTML = `<div class="sr1">${st.en} <span class="dev">${st.mr}</span></div>
      <div class="sr2"><b>${cm > 0 ? '+' : ''}${cm} cm</b> from mark · ${late > 0 ? '+' : ''}${Math.round(late)} s vs timetable</div>
      <div class="sr3">+${pts} points</div>`;
    el.classList.add('on');
    clearTimeout(this._sr); this._sr = setTimeout(() => el.classList.remove('on'), 6500);
  }
  update(game, atm) {
    const P = game.phys, r = this.route;
    const run = game.state === 'run';
    const nxt = run ? game.station : P.nextStop() || game.station;
    const here = run ? null : game.station;
    const show = here || nxt;
    $('nextEn').textContent = show ? show.en : '—';
    $('nextMr').textContent = show ? show.mr : '';
    const d = nxt ? nxt.stopS - P.s : 0;
    const dTxt = Math.abs(d) < 1000 ? `${d.toFixed(Math.abs(d) < 20 ? 1 : 0)} m` : `${(d / 1000).toFixed(2)} km`;
    if (run) $('nextDist').textContent = dTxt;
    else {
      const sc = game.sched[game.stopIdx];
      $('nextDist').textContent = sc && sc.dep != null ? `dep ${fmtTime(sc.dep / 3600).slice(0, 5)}` : 'terminus';
    }
    $('nextLbl').textContent = run ? 'NEXT STATION · पुढील स्थानक' : game.state === 'boarding' ? 'AT STATION · DOORS OPEN' : 'AT STATION · स्थानक';
    $('clock').textContent = fmtTime(game.clock / 3600);
    const sd = game.schedDelta();
    const sEl = $('sched');
    sEl.textContent = Math.abs(sd) <= 20 ? 'On time' : sd > 0 ? `+${fmtMin(sd)} late` : `${fmtMin(-sd)} early`;
    sEl.className = Math.abs(sd) <= 20 ? 'ok' : sd > 0 ? 'late' : 'early';
    $('score').textContent = game.score;
    $('speedBig').textContent = Math.round(P.kmh);
    $('limBig').textContent = Math.round(P.atp.vPermit * 3.6);
    $('speedPanel').classList.toggle('warn', P.atp.warn);
    const n = P.notch;
    $('notch').textContent = P.ato ? 'ATO' : NOTCH[n];
    $('notch').className = P.ato ? 'ato' : n > 0 ? 'pw' : n < 0 ? 'br' : '';
    // notch bar
    const bar = $('notchBar');
    const f = clamp(P.demand, -1.35, 1);
    bar.style.left = f >= 0 ? '50%' : `${50 + (f / 1.35) * 50}%`;
    bar.style.width = `${Math.abs(f >= 0 ? f * 50 : (f / 1.35) * 50)}%`;
    bar.className = f >= 0 ? 'pw' : 'br';
    $('ind-ato').classList.toggle('on', P.ato);
    $('ind-eb').classList.toggle('on', P.eb);
    $('ind-door').classList.toggle('on', !P.doorsClosed);
    $('ind-ovs').classList.toggle('on', P.atp.warn);
    // touch buttons mirror the train state
    const eb = $('tb-eb');
    if (eb) {
      $('tb-ato').classList.toggle('on', P.ato);
      $('tb-door').classList.toggle('on', !P.doorsClosed);
      eb.classList.toggle('reset', P.eb);
      eb.firstChild.textContent = P.eb ? 'RESET' : 'EMERG';
    }
    $('pax').textContent = P.pax;
    // station strip progress
    r.stations.forEach((st, i) => {
      const el = $('stn' + i);
      const passed = st.stopS < P.s - 3;
      const here = Math.abs(st.stopS - P.s) <= 3;
      el.className = 'stn' + (passed ? ' passed' : '') + (here ? ' here' : '') + (st === nxt && !here ? ' next' : '');
      const sc = game.sched[i];
      $('tt' + i).textContent = sc ? fmtTime(((sc.arr ?? sc.dep) / 3600)).slice(0, 5) : '';
    });
    // auto scroll strip to the next station
    const ns = $('stn' + Math.max(0, game.stopIdx - 1));
    if (ns && this._lastIdx !== game.stopIdx) { this._lastIdx = game.stopIdx; ns.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    $('weatherLbl').textContent = `${atm.weather === 'monsoon' ? '🌧 Monsoon' : atm.weather === 'haze' ? '🌫 Haze' : '☀ Clear'}`;
  }
  results(game) {
    const el = $('results');
    const stops = game.log.filter((l) => l.t === 'stop');
    const avgErr = stops.length ? stops.reduce((a, l) => a + Math.abs(l.err), 0) / stops.length : 0;
    const rows = game.log.map((l) => l.t === 'stop' ? `<tr><td>${l.st}</td><td>${Math.round(l.err * 100)} cm</td><td>${l.late > 0 ? '+' : ''}${Math.round(l.late)} s</td><td>${l.pts}</td></tr>`
      : l.t === 'miss' ? `<tr class="bad"><td>${l.st}</td><td colspan="2">missed</td><td>−200</td></tr>` : `<tr class="bad"><td colspan="3">Emergency brake: ${l.d}</td><td>−150</td></tr>`).join('');
    el.innerHTML = `<div class="resBox"><h2>Journey complete · प्रवास पूर्ण</h2>
      <div class="big">${game.score} <small>points</small></div>
      <p>${stops.length} station stops · average stop accuracy ${Math.round(avgErr * 100)} cm · energy ${game.phys.energy.toFixed(1)} kWh</p>
      <table><tr><th>Station</th><th>Stop error</th><th>Timetable</th><th>Points</th></tr>${rows}</table>
      <div class="row" style="justify-content:center"><button class="primary" onclick="pm3dRestart()">↻ Drive again</button><button onclick="pm3dMenu()">⌂ Back to menu</button></div></div>`;
    el.style.display = 'flex';
  }
}
function fmtMin(s) { s = Math.round(s); return s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s` : `${s}s`; }

// Driver Machine Interface on the cab desk (canvas)
export function drawDMI(x, W, H, game) {
  const P = game.phys;
  x.fillStyle = '#0a0d12'; x.fillRect(0, 0, W, H);
  const cx = 150, cy = 170, R = 125;
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, vmax = 100;
  const ang = (v) => a0 + (a1 - a0) * clamp(v / vmax, 0, 1);
  // permitted speed arc
  x.lineWidth = 12;
  x.strokeStyle = '#2a3442'; x.beginPath(); x.arc(cx, cy, R, a0, a1); x.stroke();
  x.strokeStyle = P.atp.warn ? '#ff9f1a' : '#35d07f'; x.beginPath(); x.arc(cx, cy, R, a0, ang(P.atp.vPermit * 3.6)); x.stroke();
  x.strokeStyle = '#ffd23f'; x.lineWidth = 6; x.beginPath(); x.arc(cx, cy, R - 12, ang(P.atp.vTarget * 3.6) - 0.02, ang(P.atp.vTarget * 3.6) + 0.02); x.stroke();
  // ticks
  x.fillStyle = '#9fb0c2'; x.font = '15px Segoe UI'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let v = 0; v <= vmax; v += 10) {
    const a = ang(v);
    x.strokeStyle = '#9fb0c2'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(cx + Math.cos(a) * (R - 22), cy + Math.sin(a) * (R - 22)); x.lineTo(cx + Math.cos(a) * (R - 32), cy + Math.sin(a) * (R - 32)); x.stroke();
    if (v % 20 === 0) x.fillText(v, cx + Math.cos(a) * (R - 46), cy + Math.sin(a) * (R - 46));
  }
  // needle
  const a = ang(P.kmh);
  x.strokeStyle = '#fff'; x.lineWidth = 4; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * (R - 20), cy + Math.sin(a) * (R - 20)); x.stroke();
  x.fillStyle = P.atp.warn ? '#ff9f1a' : '#fff'; x.beginPath(); x.arc(cx, cy, 34, 0, 6.3); x.fill();
  x.fillStyle = '#0a0d12'; x.font = 'bold 30px Segoe UI'; x.fillText(Math.round(P.kmh), cx, cy + 1);
  // target distance bar
  const dT = P.atp.dTarget;
  x.fillStyle = '#9fb0c2'; x.font = '14px Segoe UI'; x.textAlign = 'left';
  x.fillText('TARGET', 300, 40);
  x.fillStyle = '#fff'; x.font = 'bold 26px Segoe UI'; x.fillText(`${Math.round(P.atp.vTarget * 3.6)} km/h`, 300, 70);
  x.fillStyle = '#9fb0c2'; x.font = '18px Segoe UI'; x.fillText(`in ${dT < 1000 ? Math.round(dT) + ' m' : (dT / 1000).toFixed(1) + ' km'}`, 300, 98);
  const bh = clamp(dT / 1000, 0, 1) * 150;
  x.fillStyle = '#1c2633'; x.fillRect(460, 30, 26, 150); x.fillStyle = '#ffd23f'; x.fillRect(460, 180 - bh, 26, bh);
  // mode / notch / doors
  x.font = 'bold 22px Segoe UI';
  x.fillStyle = P.ato ? '#35d07f' : '#7fdcff'; x.fillText(P.ato ? 'ATO' : 'ATP / CM', 300, 150);
  x.fillStyle = P.notch > 0 ? '#35d07f' : P.notch < 0 ? '#ff6a5a' : '#ddd'; x.fillText(P.ato ? '' : `MC: ${NOTCH[P.notch]}`, 300, 182);
  x.fillStyle = P.doorsClosed ? '#35d07f' : '#ffb020'; x.font = 'bold 20px Segoe UI';
  x.fillText(P.doorsClosed ? 'DOORS CLOSED & LOCKED' : 'DOORS OPEN', 20, 330);
  if (P.eb) { x.fillStyle = '#ff3b30'; x.fillRect(300, 210, 190, 40); x.fillStyle = '#fff'; x.fillText('EMERGENCY BRAKE', 308, 231); }
  x.fillStyle = '#9fb0c2'; x.font = '16px Segoe UI';
  const st = game.station;
  x.fillText(`Next: ${st ? st.en : '-'}`, 20, 300);
  x.textAlign = 'right'; x.fillText(fmtTime(game.clock / 3600), W - 16, 330);
}
