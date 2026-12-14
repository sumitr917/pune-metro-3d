// Train dynamics + CBTC-style ATP supervision + ATO autopilot + door interlocks.
import { clamp } from '../core/util.js';
import { TRAIN_LEN } from '../world/route.js';

export const NOTCH = { '-8': 'EB', '-7': 'B7', '-6': 'B6', '-5': 'B5', '-4': 'B4', '-3': 'B3', '-2': 'B2', '-1': 'B1', 0: 'C', 1: 'P1', 2: 'P2', 3: 'P3', 4: 'P4' };
const G = 9.81;

export class TrainPhysics {
  constructor(route) {
    this.route = route;
    this.s = route.startS;
    this.v = 0; this.a = 0; this.jerk = 0;
    this.notch = -7;
    this.demand = -1; // m/s^2 (+ traction, - brake), jerk limited
    this.eb = false; this.ebReason = '';
    this.ato = false;
    this.doors = { L: 0, R: 0, cmdL: false, cmdR: false };
    this.mass = 128000; // 3 cars + ~250 passengers
    this.pax = 140;
    this.atp = { vPermit: 0, vTarget: 0, dTarget: 0, warn: false };
    this.events = [];
    this.odo = 0;
    this.energy = 0;
  }
  emit(t, d) { this.events.push([t, d]); }
  get doorsClosed() { return !this.doors.cmdL && !this.doors.cmdR && this.doors.L < 0.001 && this.doors.R < 0.001; }
  get kmh() { return this.v * 3.6; }
  setNotch(n) {
    n = clamp(Math.round(n), -8, 4);
    if (n !== this.notch) { this.notch = n; this.emit('notch', n); if (this.ato && n !== 0) { this.ato = false; this.emit('msg', 'ATO disengaged by driver'); } }
  }
  emergency(reason) { if (!this.eb) { this.eb = true; this.ebReason = reason; this.ato = false; this.emit('eb', reason); } }
  resetEB() {
    if (!this.eb) return;
    if (this.v > 0.05) { this.emit('msg', 'EB can only be reset at standstill'); return; }
    this.eb = false; this.ebReason = ''; this.notch = -7; this.emit('msg', 'Emergency brake released');
  }
  nextStop() {
    // the game tells us which platform we are running to (so the target never jumps while braking into it)
    if (this.target && this.target.stopS > this.s - 30) return this.target;
    for (const st of this.route.stations) if (st.stopS > this.s + 1.5) return st;
    return null;
  }
  atStation() {
    for (const st of this.route.stations) if (Math.abs(this.s - st.stopS) < 1.2) return st;
    return null;
  }
  // permitted speed incl. braking curves (m/s)
  computeATP() {
    const r = this.route;
    const bSafe = 0.75;
    let vp = r.limAt(this.s) / 3.6;
    let vt = vp, dt = 0;
    // look ahead for lower limits
    for (let q = Math.ceil(this.s) + 5; q < Math.min(r.N - 1, this.s + 1200); q += 5) {
      const lim = r.LIM[q] / 3.6;
      if (lim < vp) {
        const d = q - this.s;
        const curve = Math.sqrt(lim * lim + 2 * bSafe * d);
        if (curve < vp) vp = curve;
        if (lim < vt) { vt = lim; dt = d; }
      }
    }
    // end of authority: next station stop point (+ 4 m overrun), or end of line
    const st = this.nextStop();
    const eoa = st ? st.stopS + 4 : r.endS + 8;
    const d = Math.max(0, eoa - this.s);
    const curve = Math.sqrt(2 * bSafe * d);
    if (curve < vp) { vp = curve; vt = 0; dt = d; }
    this.atp.vPermit = vp; this.atp.vTarget = vt; this.atp.dTarget = dt;
    return vp;
  }
  update(dt) {
    const r = this.route;
    // ---- doors
    for (const sd of ['L', 'R']) {
      const cmd = sd === 'L' ? this.doors.cmdL : this.doors.cmdR;
      const tgt = cmd ? 1 : 0;
      const sp = cmd ? 1 / 2.6 : 1 / 3.2;
      const prev = this.doors[sd];
      this.doors[sd] = clamp(prev + Math.sign(tgt - prev) * sp * dt, 0, 1);
      if (prev < 1 && this.doors[sd] === 1) this.emit('doorsOpen', sd);
      if (prev > 0 && this.doors[sd] === 0) this.emit('doorsClosed', sd);
    }
    // ---- ATP
    const vp = this.computeATP();
    const over = this.v - vp;
    this.atp.warn = over > 0.4;
    if (over > 1.6 && !this.eb) this.emergency(`Overspeed: ${Math.round(this.kmh)} > ${Math.round(vp * 3.6)} km/h`);
    if (!this.doorsClosed && this.v > 0.3) this.emergency('Train moving with doors open');
    if (this.s > r.endS + 12 && !this.eb) this.emergency('End of line overrun');

    // ---- ATO controller
    let want; // requested acceleration m/s^2
    if (this.ato && !this.eb) {
      const st = this.nextStop();
      const dist = st ? st.stopS - this.s : r.endS - this.s;
      const vLim = Math.min(r.limAt(this.s) / 3.6 - 0.8, this.atp.vPermit - 0.9);
      const vStop = Math.sqrt(Math.max(0, 2 * 0.62 * Math.max(0, dist - 1.25)));
      const vRef = Math.max(0, Math.min(vLim, vStop));
      if (!this.doorsClosed || this.atoHold) want = -1;
      else if (dist < 0.25 && this.v < 0.5) want = -1.0;
      else want = clamp((vRef - this.v) * 0.9, -1.0, 0.95);
      if (dist < 6 && this.v < 0.2 && dist > 0.25) want = 0.25;
      this.notch = want > 0.05 ? Math.min(4, Math.ceil(want / 0.25)) : want < -0.05 ? -Math.min(7, Math.ceil(-want / 0.15)) : 0;
    } else {
      const n = this.notch;
      if (n === -8) want = -1.3;
      else if (n < 0) want = (n / 7) * 1.1;
      else if (n > 0) want = [0, 0.3, 0.55, 0.8, 1.0][n];
      else want = 0;
    }
    if (this.eb) want = -1.35;
    if (!this.doorsClosed) want = Math.min(want, -0.5); // holding brake with doors open
    // jerk limit (passenger comfort): 0.8 m/s^3 normally
    const jl = this.eb ? 4 : 0.9;
    const prevD = this.demand;
    this.demand += clamp(want - this.demand, -jl * dt, jl * dt);

    // ---- forces
    let aTr = 0, aBr = 0;
    if (this.demand > 0) {
      // constant torque up to 36 km/h then constant power
      const vb = 10;
      aTr = this.demand * Math.min(1, vb / Math.max(this.v, 0.01));
    } else aBr = -this.demand;
    const aRes = 0.0085 + 0.00045 * this.v + 0.000055 * this.v * this.v;
    const grade = r.G[Math.round(r.clampS(this.s))] || 0;
    let a = aTr - G * grade - (this.v > 0.001 ? aRes : 0);
    // brakes oppose motion only
    if (this.v > 0.001) a -= aBr;
    else if (a < aBr) a = Math.max(0, a - aBr); // held stationary
    const v0 = this.v;
    this.v = Math.max(0, this.v + a * dt);
    if (v0 > 0 && this.v === 0) this.emit('stopped');
    this.jerk = (a - this.a) / Math.max(dt, 1e-3);
    this.a = this.v > 0 || a > 0 ? a : 0;
    const ds = (v0 + this.v) / 2 * dt;
    this.s += ds;
    this.odo += ds;
    if (aTr > 0) this.energy += aTr * this.mass * ds / 3.6e6; // kWh
    void prevD;
  }
  // door commands from the driver
  openDoors(side) {
    const st = this.atStation();
    if (this.v > 0.05) { this.emit('msg', 'Doors locked: train moving'); return false; }
    if (!st) {
      // within platform but off the mark?
      for (const s of this.route.stations) if (this.s > s.p0 && this.s < s.p1 + TRAIN_LEN) { this.emit('msg', `Not at the stop mark (${(this.s - s.stopS).toFixed(1)} m) – doors stay locked`); return false; }
      this.emit('msg', 'No platform here – doors locked');
      return false;
    }
    if (side === 'R') { this.emit('msg', 'Wrong side! Platform is on the LEFT'); return false; }
    this.doors.cmdL = true;
    this.emit('doorsOpening', 'L');
    return true;
  }
  closeDoors() {
    if (this.doors.cmdL || this.doors.cmdR) { this.doors.cmdL = this.doors.cmdR = false; this.emit('doorsClosing'); }
  }
}
