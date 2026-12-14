import { interchangeLines } from '../audio/audio.js';
// Game rules: timetable, station stops, passenger exchange, scoring, announcements.
import * as THREE from 'three';
import { TrainPhysics } from '../train/physics.js';
import { CAR_LEN, CAR_GAP, DOORS } from '../train/trainModel.js';
import { TRACK_OFFSET } from '../world/route.js';
import { clamp } from '../core/util.js';

export class Game {
  constructor(route, ctx) {
    this.route = route;
    this.ctx = ctx; // { train, people, audio, announcer, hud, atmosphere }
    this.phys = new TrainPhysics(route);
    this.phys.ato = !!ctx.ato;
    this.lat = -TRACK_OFFSET;
    this.clock = ctx.startHour * 3600; // seconds of day
    this.score = 0;
    this.log = [];
    this.stopIdx = 0; // index of the station we are serving / heading to
    this.state = 'dwell'; // at first station with doors closed waiting to depart
    this.dwellT = 0;
    this.maxJerk = 0; this.maxDecel = 0;
    this.overspeed = 0;
    this.horn = false;
    this.finished = false;
    this.announcedNext = -1; this.announcedArr = -1;
    this.wheelRot = 0;
    // timetable: 30 s dwell + running time at ~34 km/h average
    const st = route.stations;
    this.sched = [];
    let t = this.clock + 60;
    for (let i = 0; i < st.length; i++) {
      if (i > 0) t += (st[i].stopS - st[i - 1].stopS) / 9.2 + 6;
      this.sched.push({ arr: i === 0 ? null : t, dep: i === st.length - 1 ? null : t + (i === 0 ? 0 : 30) });
      if (i > 0) t += 30;
    }
    this.firstDep = this.sched[0].dep;
    this.boardTarget = 0;
    this.doorPts = [];
  }
  get station() { return this.route.stations[this.stopIdx]; }
  etaTo(st) {
    const d = st.stopS - this.phys.s;
    if (d < -5) return null;
    if (Math.abs(d) < 5 && this.phys.v < 0.5) return 0;
    return d / Math.max(8, this.phys.v) + 5;
  }
  doorWorldPoints() {
    const pts = [];
    const tr = this.ctx.train;
    for (let c = 0; c < 3; c++) {
      const car = tr.cars[c];
      for (const d0 of DOORS) {
        const d = car.userData.isTail ? -d0 : d0;
        const p = new THREE.Vector3(-1.9, 1.13, d).applyMatrix4(car.matrix);
        pts.push(p);
      }
    }
    return pts;
  }
  toast(msg, kind = 'info', ms = 4000) { this.ctx.hud.toast(msg, kind, ms); }
  update(dt) {
    const P = this.phys, A = this.ctx.audio;
    this.clock += dt;
    P.update(dt);
    this.wheelRot -= (P.v * dt) / 0.43;
    // comfort tracking during the run
    if (P.v > 0.3) { this.maxJerk = Math.max(this.maxJerk, Math.abs(P.jerk) * (P.eb ? 0 : 1)); this.maxDecel = Math.max(this.maxDecel, -P.a); }
    if (P.atp.warn) { this.overspeed += dt; if (!this._ow) { A.warn(); this._ow = true; } } else this._ow = false;

    for (const [type, data] of P.events) {
      if (type === 'eb') { this.toast(`EMERGENCY BRAKE – ${data}`, 'bad', 6000); this.score -= 150; this.log.push({ t: 'eb', d: data }); A.warn(); }
      else if (type === 'msg') this.toast(data, 'warn');
      else if (type === 'doorsOpen') this.onDoorsOpen();
      else if (type === 'doorsClosed') { A.hiss(); if (this.state === 'closing') this.onDoorsClosed(); }
      else if (type === 'doorsOpening') A.doorOpenChime();
      else if (type === 'doorsClosing') { A.doorChime(); this.ctx.announcer.closing(); }
      else if (type === 'stopped') this.onStopped();
    }
    P.events.length = 0;

    const st = this.station;
    const last = this.stopIdx === this.route.stations.length - 1;
    // departure gate at the first station
    if (this.state === 'dwell' && this.stopIdx === 0 && !this.announcedDep && this.sched[0] && this.clock > this.sched[0].dep - 25) {
      this.announcedDep = true; A.ding(); this.ctx.announcer.departure(this.route.stations[this.route.stations.length - 1]);
    }
    if (this.state === 'dwell' && this.stopIdx === 0) {
      if (P.s > st.stopS + 3) { this.state = 'run'; this.stopIdx = 1; this.resetRun(); }
    }
    if (this.state === 'run') {
      const target = this.station;
      // announcements
      const prevSt = this.route.stations[this.stopIdx - 1];
      const lastStop = this.stopIdx === this.route.stations.length - 1;
      if (this.announcedNext !== this.stopIdx && P.v > 4 && (!prevSt || P.s > prevSt.stopS + 60)) {
        this.announcedNext = this.stopIdx; A.ding();
        this.ctx.announcer.next(target, target.interchange, interchangeLines(this.route.line.id, target));
      }
      if (this.announcedArr !== this.stopIdx && !lastStop && target.stopS - P.s < 260 && P.v > 2) { this.announcedArr = this.stopIdx; A.ding(); this.ctx.announcer.arriving(target); }
      // passed the stop mark without stopping
      if (P.s > target.stopS + 6 && P.v > 0.5) {
        this.toast(`Missed ${target.en}! (overran the platform)`, 'bad', 6000);
        this.score -= 200; this.log.push({ t: 'miss', st: target.en });
        if (this.stopIdx < this.route.stations.length - 1) { this.stopIdx++; this.resetRun(); } else this.finish();
      }
    }
    if (this.state === 'boarding') {
      this.dwellT += dt;
      const pp = this.ctx.people;
      // when the exchange is done, ATO closes doors automatically after min dwell
      if (P.ato && this.dwellT > 18 && P.doors.cmdL) { P.closeDoors(); this.state = 'closing'; }
      if (!P.doors.cmdL && P.doors.L < 1 && this.state === 'boarding') this.state = 'closing';
      void pp;
    }
    if (this.state === 'dwell' && this.stopIdx > 0 && !last) {
      // doors closed after service - waiting for departure
      if (P.s > st.stopS + 3) { this.stopIdx++; this.state = 'run'; this.resetRun(); }
    }
    // ATO opens doors itself
    if (P.ato && this.state === 'atStop' && P.v === 0) { this._atoT = (this._atoT || 0) + dt; if (this._atoT > 1.2) { this._atoT = 0; P.openDoors('L'); } }
    // ATO holds the train until the timetable departure
    const sc = this.sched[this.stopIdx];
    const depOk = this.state === 'dwell' && P.doorsClosed && sc && sc.dep !== null && this.clock >= sc.dep - 2;
    P.atoHold = this.finished || !(this.state === 'run' || depOk);
    P.target = this.state === 'run' ? this.station : null;
  }
  resetRun() { this.maxJerk = 0; this.maxDecel = 0; this.overspeed = 0; }
  onStopped() {
    const P = this.phys, st = this.station;
    if (this.state !== 'run') return;
    const err = P.s - st.stopS;
    if (Math.abs(err) <= 1.2) {
      this.state = 'atStop';
      const sch = this.sched[this.stopIdx];
      const late = this.clock - sch.arr;
      // scoring
      const acc = Math.max(0, 100 - Math.abs(err) * 70);
      const time = Math.abs(late) < 30 ? 60 : Math.max(0, 60 - (Math.abs(late) - 30) * 0.5);
      const comfort = Math.max(0, 50 - Math.max(0, this.maxDecel - 1.15) * 120 - this.overspeed * 3);
      const pts = Math.round(acc + time + comfort);
      this.score += pts;
      this.log.push({ t: 'stop', st: st.en, err, late, pts, acc, time, comfort });
      this.ctx.hud.stopReport(st, err, late, pts);
      this.ctx.announcer.arrived(st, this.stopIdx === this.route.stations.length - 1);
      this.ctx.audio.ding();
      if (!P.ato) this.toast('Open the doors: press O (platform on the LEFT)', 'info', 5000);
    } else if (err < -1.2 && err > -60) {
      this.toast(`Stopped ${(-err).toFixed(1)} m short of the stop mark – creep forward`, 'warn');
    }
  }
  onDoorsOpen() {
    const st = this.station;
    if (this.state !== 'atStop') return;
    this.state = 'boarding'; this.dwellT = 0;
    const people = this.ctx.people;
    const pts = this.doorWorldPoints();
    const last = this.stopIdx === this.route.stations.length - 1;
    const waiting = people.waitingAt(st);
    const nBoard = last ? 0 : Math.floor(waiting * 0.85);
    people.board(st, pts, nBoard);
    const nAl = last ? Math.min(140, this.phys.pax) : Math.floor(this.phys.pax * (0.15 + Math.random() * 0.25));
    people.alight(st, pts, nAl);
    this.phys.pax += nBoard - nAl;
    this.phys.mass = 112000 + this.phys.pax * 68;
    this.toast(`${nAl} alighting · ${nBoard} boarding. Close doors with X when ready${this.phys.ato ? '' : ''}.`, 'ok', 6000);
    if (last) setTimeout(() => this.finish(), 9000);
  }
  onDoorsClosed() {
    this.state = 'dwell';
    const P = this.phys;
    const dep = this.sched[this.stopIdx].dep;
    if (dep !== null) {
      const d = Math.round(this.clock - dep);
      this.toast(d > 20 ? `Doors closed – ${d}s behind schedule. Depart!` : 'Doors closed – clear to depart', d > 20 ? 'warn' : 'ok');
    }
    void P;
  }
  finish() {
    if (this.finished) return;
    this.finished = true;
    this.ctx.hud.results(this);
  }
  schedDelta() {
    // + = late (s) relative to the next timetable event
    const i = this.stopIdx;
    const sc = this.sched[i];
    if (!sc) return 0;
    if (this.state === 'run') return Math.round(this.clock + (this.station.stopS - this.phys.s) / Math.max(9, this.phys.v) - sc.arr);
    if (sc.dep) return Math.round(this.clock - sc.dep);
    return 0;
  }
}
export { CAR_LEN, CAR_GAP, clamp };
