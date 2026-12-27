import {
  HALF_L, HALF_W, TRY_END, MAX_TOUCHES, RETREAT_ROLL, RETREAT_TAP,
  TOUCH_RADIUS, SPEED, DIFFICULTY, CLUBS, MOVES, STAMINA,
  clamp, lerp, lerpAngle, dist, teamDir,
} from './constants.js';
import { aiUpdate } from './ai.js';

const LANES = [-0.92, -0.55, -0.12, 0.3, 0.68, 0.05];

export class Player {
  constructor(team, idx, lane) {
    this.id = team * 10 + idx;
    this.team = team;
    this.idx = idx;
    this.lane = lane;
    this.number = idx + 1;
    this.x = 0; this.z = 0;
    this.vx = 0; this.vz = 0;
    this.desVx = 0; this.desVz = 0;
    this.facing = 0;
    this.phase = Math.random() * 6.28;
    this.hasBall = false;
    this.isDummyHalf = false;
    this.slot = { x: 0, z: 0 };
    this.slotRole = 'support';
    this.grace = 0;
    this.stun = 0;
    this.sprinting = false;
    this.dive = 0;
    this.celebrate = 0;
    this.passAnim = 0;
    this.rollAnim = 0;
    this.receiving = 0;
    this.groundAnim = 0;
    this.aiTimer = 0;
    this.aiJitter = Math.random() * 2 - 1;
    this.lastTouchBy = null;
    // movement skills
    this.stamina = STAMINA.max;
    this.staminaMax = STAMINA.max;
    this.stepCd = 0;
    this.dummyCd = 0;
    this.stepAnim = 0;
    this.stepSide = 0;
    this.dummyAnim = 0;
    this.stepBoost = 0;
    this.deceived = 0;
    this.groundBoost = 0;
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
}

function nearestTo(list, x, z, exclude = null) {
  let best = null, bd = Infinity;
  for (const p of list) {
    if (p === exclude) continue;
    const d = dist(p.x, p.z, x, z);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export class Match {
  constructor(opts = {}) {
    this.clubs = opts.clubs ?? [CLUBS[0], CLUBS[1]];
    this.difficultyKey = opts.difficulty ?? 'normal';
    this.diff = DIFFICULTY[this.difficultyKey];
    this.halfSeconds = opts.halfSeconds ?? 240;
    this.humanTeam = opts.humanTeam ?? 0;
    this.humanControl = opts.humanControl ?? true;
    this.teams = [this.makeTeam(0), this.makeTeam(1)];
    this.score = [0, 0];
    this.touches = 0;
    this.possession = opts.firstPossession ?? 0;
    this.firstPossession = this.possession;
    this.state = 'setpiece';
    this.half = 1;
    this.timeLeft = this.halfSeconds;
    this.timeUp = false;
    this.time = 0;
    this.clock = 0;
    this.ball = {
      mode: 'dead', x: 0, y: 0.15, z: 0, carrier: null, sx: 0, sy: 0, sz: 0,
      ex: 0, ey: 0, ez: 0, t: 0, dur: 0.4, arc: 1.5, receiver: null, passer: null,
      spin: 0, lastTeam: 0,
    };
    this.setpiece = null;
    this.tryTimer = 0;
    this.tryScorer = null;
    this.tryStateTimer = 0;
    this.halfTimeTimer = 0;
    this.controlled = null;
    this.holdTime = 0;
    this.carrierChanged = false;
    this.input = { x: 0, z: 0, sprint: false };
    this.events = [];
    this.stats = {
      touches: [0, 0], tries: [0, 0], handovers: [0, 0], intercepts: [0, 0],
      passes: [0, 0], metres: [0, 0], lineBreaks: [0, 0],
    };
    this.message = '';
    this.messageTimer = 0;
    this.startHalf(1, this.possession);
  }

  makeTeam(t) {
    const club = this.clubs[t];
    return {
      index: t,
      club,
      players: LANES.map((lane, i) => new Player(t, i, lane)),
    };
  }

  allPlayers() {
    return [...this.teams[0].players, ...this.teams[1].players];
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  setMessage(text, seconds = 1.6) {
    this.message = text;
    this.messageTimer = seconds;
    this.messageSeq = (this.messageSeq || 0) + 1;
  }

  // ---------------------------------------------------------------- match flow

  startHalf(half, possession) {
    this.half = half;
    this.timeLeft = this.halfSeconds;
    this.timeUp = false;
    this.possession = possession;
    this.touches = 0;
    this.emit('half', { half });
    this.setPiece({
      type: 'tap', team: possession, mark: { x: 0, z: 0 }, reason: 'kickoff',
      duration: 1.7,
    });
  }

  endHalf() {
    if (this.half === 1) {
      this.state = 'halftime';
      this.halfTimeTimer = 2.6;
      this.emit('halftime', {});
      this.ball.mode = 'dead';
    } else {
      this.state = 'fulltime';
      this.ball.mode = 'dead';
      this.emit('fulltime', { score: [...this.score] });
    }
  }

  // ------------------------------------------------------------------ restarts

  setPiece({ type, team, mark, reason, roller = null, duration = null }) {
    // a new set of six whenever possession changes hands
    if (this.possession !== team) this.touches = 0;
    const dir = teamDir(team);
    const back = -dir;
    const atk = this.teams[team].players;
    const def = this.teams[1 - team].players;

    mark = {
      x: clamp(mark.x, -HALF_W + 1.6, HALF_W - 1.6),
      z: clamp(mark.z, -HALF_L + 1.2, HALF_L - 1.2),
    };

    // A touch within 5m of the line may be played 5m out.
    const lineDist = Math.abs(mark.z - dir * HALF_L);
    if (lineDist < 5) mark.z = dir * HALF_L - dir * 5;

    let rollerP = null;
    let dummy = null;
    let taker = null;

    if (type === 'rollball') {
      rollerP = roller && roller.team === team ? roller : nearestTo(atk, mark.x, mark.z);
      dummy = nearestTo(atk, mark.x, mark.z + back * 1.4, rollerP);
      if (!dummy) dummy = nearestTo(atk, mark.x, mark.z, rollerP);
      taker = dummy;
    } else {
      taker = nearestTo(atk, mark.x, mark.z);
      rollerP = taker;
    }

    const used = new Set([rollerP, dummy, taker].filter(Boolean));
    const rest = atk.filter((p) => !used.has(p));

    // Support runners fan out behind the ball.
    const support = [];
    const n = rest.length;
    const xs4 = [-16, -7.5, 7.5, 16];
    const xs5 = [-18.5, -9.5, 0, 9.5, 18.5];
    const backs4 = [3.4, 1.4, 1.4, 3.4];
    const backs5 = [4.2, 1.6, 3.0, 1.6, 4.2];
    const xs = n === 5 ? xs5 : n === 4 ? xs4 : xs4.slice(0, n);
    const bs = n === 5 ? backs5 : n === 4 ? backs4 : backs4.slice(0, n);
    const shuffled = [...rest].sort((a, b) => a.lane - b.lane);
    // widest lanes get widest slots
    const order = shuffled.map((p, i) => ({ p, w: Math.abs(p.lane) })).sort((a, b) => b.w - a.w);
    const slotOrder = xs.map((x, i) => ({ x, b: bs[i], w: Math.abs(x) })).sort((a, b) => b.w - a.w);
    order.forEach((o, i) => {
      const s = slotOrder[i];
      support.push({ p: o.p, x: s.x, back: s.b });
    });

    for (const p of this.allPlayers()) {
      p.hasBall = false;
      p.isDummyHalf = false;
      p.stun = 0;
      p.receiving = 0;
      p.grace = 0;
      p.dive = 0;
      p.slotRole = 'support';
    }

    const place = (p, x, z, role) => {
      p.slot.x = clamp(x, -HALF_W + 1.2, HALF_W - 1.2);
      p.slot.z = clamp(z, -TRY_END + 1.2, TRY_END - 1.2);
      p.slotRole = role;
    };

    if (type === 'rollball') {
      place(rollerP, mark.x, mark.z, 'roller');
      place(dummy, mark.x + (dummy.lane > 0 ? 0.5 : -0.5), mark.z + back * 1.15, 'dummy');
    } else {
      place(taker, mark.x, mark.z, 'taker');
    }
    for (const s of support) {
      place(s.p, mark.x + s.x, mark.z + back * s.back, 'support');
    }

    // Defensive line: 5m at a roll ball, 10m at a tap.
    const gap = type === 'rollball' ? RETREAT_ROLL : RETREAT_TAP;
    const defXs = [-21, -13.5, -5, 5, 13.5, 21];
    const lineCenter = mark.x * 0.45;
    def.forEach((p, i) => {
      let z = mark.z + dir * (gap + Math.abs(defXs[i]) * 0.05 + (i % 2) * 0.35);
      if (z * dir > HALF_L - 0.6) z = dir * (HALF_L - 0.6);
      place(p, lineCenter + defXs[i], z, 'defender');
    });

    this.possession = team;
    this.state = 'setpiece';
    this.tryTimer = 0;
    this.ball.mode = 'dead';
    this.ball.carrier = null;
    this.ball.x = mark.x;
    this.ball.z = mark.z;
    this.ball.y = 0.16;

    this.holdTime = 0;
    this.setpiece = {
      type, team, mark, reason, t: 0, duration: duration ?? (type === 'tap' ? 1.15 : 0.95),
      handAt: type === 'tap' ? 0.45 : 0.4,
      handedOver: false,
      roller: rollerP, dummy, taker,
      gap,
    };
    this.emit('setpiece', { kind: type, reason, team, mark });
    if (reason === 'kickoff' || reason === 'restart') {
      this.emit('whistle', { kind: 'long' });
    }
  }

  // ------------------------------------------------------------------- update

  update(dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    if (this.messageTimer > 0) this.messageTimer -= dt;

    for (const p of this.allPlayers()) {
      p.grace = Math.max(0, p.grace - dt);
      p.stun = Math.max(0, p.stun - dt);
      p.dive = Math.max(0, p.dive - dt * 2.2);
      p.celebrate = Math.max(0, p.celebrate - dt);
      p.passAnim = Math.max(0, p.passAnim - dt);
      p.rollAnim = Math.max(0, p.rollAnim - dt * 1.4);
      p.receiving = Math.max(0, p.receiving - dt);
      p.groundAnim = Math.max(0, p.groundAnim - dt);
      p.stepCd = Math.max(0, p.stepCd - dt);
      p.dummyCd = Math.max(0, p.dummyCd - dt);
      p.stepAnim = Math.max(0, p.stepAnim - dt * 3);
      p.dummyAnim = Math.max(0, p.dummyAnim - dt * 2.2);
      p.stepBoost = Math.max(0, p.stepBoost - dt);
      p.deceived = Math.max(0, p.deceived - dt);
      p.groundBoost = Math.max(0, p.groundBoost - dt);
    }

    switch (this.state) {
      case 'halftime':
        this.halfTimeTimer -= dt;
        if (this.halfTimeTimer <= 0) {
          const second = 1 - this.firstPossession;
          this.startHalf(2, second);
        }
        return;
      case 'fulltime':
        this.updateIdle(dt);
        return;
      case 'try':
        this.updateTry(dt);
        return;
      case 'setpiece':
        this.tickClock(dt);
        this.updateSetPiece(dt);
        return;
      case 'live':
        this.tickClock(dt);
        this.updateLive(dt);
        return;
      default:
        return;
    }
  }

  tickClock(dt) {
    if (this.timeUp) return;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.timeUp = true;
    }
  }

  updateIdle(dt) {
    for (const p of this.allPlayers()) {
      p.vx *= Math.exp(-6 * dt); p.vz *= Math.exp(-6 * dt);
      p.x += p.vx * dt; p.z += p.vz * dt;
    }
  }

  updateTry(dt) {
    this.tryStateTimer -= dt;
    for (const p of this.allPlayers()) {
      p.vx *= Math.exp(-8 * dt); p.vz *= Math.exp(-8 * dt);
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.phase += dt * 2;
    }
    if (this.tryStateTimer <= 0) {
      const conceding = 1 - this.ball.lastTeam;
      if (this.timeUp) { this.endHalf(); return; }
      this.setPiece({
        type: 'tap', team: conceding, mark: { x: 0, z: 0 }, reason: 'restart', duration: 1.6,
      });
    }
  }

  updateSetPiece(dt) {
    const sp = this.setpiece;
    if (!sp) { this.state = 'live'; return; }
    sp.t += dt;

    for (const p of this.allPlayers()) {
      const dx = p.slot.x - p.x, dz = p.slot.z - p.z;
      const d = Math.hypot(dx, dz);
      const speed = d > 3 ? 11.5 : d > 1 ? 8.5 : 5;
      if (d > 0.06) {
        const step = Math.min(d, speed * dt);
        const nx = dx / d, nz = dz / d;
        p.x += nx * step;
        p.z += nz * step;
        p.vx = nx * step / Math.max(dt, 1e-4) * 0.35;
        p.vz = nz * step / Math.max(dt, 1e-4) * 0.35;
        p.facing = lerpAngle(p.facing, Math.atan2(nx, nz), 1 - Math.exp(-14 * dt));
        p.phase += step * 1.9;
      } else {
        p.vx *= 0.7; p.vz *= 0.7;
        // face the opposition try line
        const face = teamDir(p.team);
        p.facing = lerpAngle(p.facing, Math.atan2(0, face), 1 - Math.exp(-8 * dt));
      }
    }

    // ball animation during the roll / tap
    const dir = teamDir(sp.team);
    const back = -dir;
    if (sp.t < sp.handAt) {
      if (sp.type === 'rollball') {
        const u = clamp((sp.t - 0.12) / 0.42, 0, 1);
        this.ball.x = sp.mark.x;
        this.ball.z = sp.mark.z + back * (0.35 + u * 0.95);
        this.ball.y = 0.17;
        this.ball.spin -= dt * 12 * u;
        if (sp.roller) sp.roller.rollAnim = 1;
      } else {
        this.ball.x = sp.mark.x;
        this.ball.z = sp.mark.z;
        this.ball.y = 0.17;
      }
    }

    if (!sp.handedOver && !sp.rushed && sp.team !== this.humanTeam && sp.t > 0.3) {
      sp.aiDecision = true;
      if (Math.random() < 0.02) this.rushSetPiece();
    }

    if (!sp.handedOver && sp.t >= sp.handAt) {
      sp.handedOver = true;
      const receiver = sp.type === 'rollball' ? sp.dummy : sp.taker;
      if (receiver) {
        receiver.hasBall = true;
        receiver.isDummyHalf = sp.type === 'rollball';
        receiver.grace = sp.type === 'rollball' ? 0.62 : 0.6;
        this.ball.mode = 'held';
        this.ball.carrier = receiver;
        this.ball.lastTeam = sp.team;
        if (sp.type === 'rollball') {
          this.ball.x = receiver.x; this.ball.z = receiver.z; this.ball.y = 1.02;
        }
        this.setControlledForPossession();
        this.emit('possession', { team: sp.team, type: sp.type });
      }
    }

    if (sp.t >= sp.duration) {
      if (this.timeUp) { this.endHalf(); return; }
      this.state = 'live';
      if (sp.type === 'tap') this.emit('play', {});
    }
  }

  updateLive(dt) {
    if (this.ball.mode === 'held') this.holdTime += dt; else this.holdTime = 0;
    this.applyControl();
    for (const p of this.allPlayers()) {
      if (this.humanControl && p === this.controlled) {
        this.applyHumanInput(p, dt);
      } else {
        aiUpdate(this, p, dt);
      }
    }
    this.stepPlayers(dt);
    this.updateBall(dt);
    this.checkTouch();
    this.checkTry(dt);
    this.checkOutOfPlay();
    if (this.state === 'live' && this.touches >= MAX_TOUCHES && this.ball.mode === 'held') {
      // safety net; normally handled at the touch
    }
  }

  applyControl() {
    if (!this.humanControl) { this.controlled = null; return; }
    const carrier = this.ball.carrier;
    if (this.possession === this.humanTeam) {
      this.controlled = carrier && carrier.team === this.humanTeam ? carrier : this.controlled;
      if (!this.controlled || this.controlled.team !== this.humanTeam) {
        this.controlled = carrier || this.teams[this.humanTeam].players[0];
      }
    } else {
      const mine = this.teams[this.humanTeam].players;
      // auto switch to the closest defender when possession changes / ball moves
      const nearest = nearestTo(mine, this.ball.x, this.ball.z);
      if (!this.controlled || this.controlled.team !== this.humanTeam) {
        this.controlled = nearest;
      } else if (this.carrierChanged || !this.ball.carrier) {
        this.controlled = nearest;
      }
    }
    this.carrierChanged = false;
  }

  setControlledForPossession() {
    if (!this.humanControl) return;
    if (this.possession === this.humanTeam) {
      this.controlled = this.ball.carrier;
    } else {
      this.controlled = nearestTo(this.teams[this.humanTeam].players, this.ball.x, this.ball.z);
    }
    this.carrierChanged = true;
  }

  switchDefender() {
    if (!this.humanControl) return;
    if (this.possession === this.humanTeam) return;
    const mine = this.teams[this.humanTeam].players
      .slice()
      .sort((a, b) => dist(a.x, a.z, this.ball.x, this.ball.z) - dist(b.x, b.z, this.ball.x, this.ball.z));
    const i = mine.indexOf(this.controlled);
    this.controlled = mine[(i + 1) % mine.length];
    this.emit('switch', {});
  }

  applyHumanInput(p, dt) {
    if (p.stun > 0) { p.desVx = 0; p.desVz = 0; return; }
    let mx = this.input.x, mz = this.input.z;
    const len = Math.hypot(mx, mz);
    if (len > 0.01) { mx /= len; mz /= len; } else { mx = 0; mz = 0; }
    const sprint = this.input.sprint && len > 0.01 && p.stamina > STAMINA.sprintFloor;
    p.sprinting = sprint;
    if (sprint) p.stamina = Math.max(0, p.stamina - STAMINA.drain * dt);
    else p.stamina = Math.min(p.staminaMax, p.stamina + STAMINA.regen * dt);

    let speed;
    if (p.hasBall) speed = sprint ? SPEED.humanBallSprint : SPEED.humanBall;
    else speed = sprint ? SPEED.humanSprint : SPEED.human;
    if (p.stepBoost > 0) speed *= 1.14;
    if (p.dive > 0) speed *= 0.62;
    p.desVx = mx * speed;
    p.desVz = mz * speed;
    if (p.stun > 0.1) return;
    if (p.team !== this.possession) {
      // defenders stay square to the ball while shuffling
      const bx = this.ball.x - p.x, bz = this.ball.z - p.z;
      if (Math.hypot(bx, bz) > 0.3) {
        p.facing = lerpAngle(p.facing, Math.atan2(bx, bz), 1 - Math.exp(-9 * dt));
      }
    } else if (len > 0.01) {
      const desired = Math.atan2(mx, mz);
      p.facing = lerpAngle(p.facing, desired, 1 - Math.exp(-14 * dt));
    }
  }

  stepPlayers(dt) {
    for (const p of this.allPlayers()) {
      const accel = p.hasBall ? 15 : 19;
      const k = 1 - Math.exp(-accel * dt);
      p.vx += (p.desVx - p.vx) * k;
      p.vz += (p.desVz - p.vz) * k;
      const sp = Math.hypot(p.vx, p.vz);
      const maxSp = p.hasBall ? SPEED.humanBallSprint + 0.4 : SPEED.humanSprint + 0.5;
      if (sp > maxSp) { p.vx = p.vx / sp * maxSp; p.vz = p.vz / sp * maxSp; }

      const ox = p.x, oz = p.z;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.phase += Math.hypot(p.x - ox, p.z - oz) * 2.1;

      if (!p.hasBall) {
        p.x = clamp(p.x, -HALF_W - 0.6, HALF_W + 0.6);
        p.z = clamp(p.z, -TRY_END + 0.4, TRY_END - 0.4);
      }
      if (p.hasBall) {
        const d = this.stats;
        d.metres[p.team] += Math.hypot(p.x - ox, p.z - oz);
      }
      if (p.team === this.possession) {
        // face movement direction when running
        if (Math.hypot(p.vx, p.vz) > 0.6 && !p.hasBall) {
          p.facing = lerpAngle(p.facing, Math.atan2(p.vx, p.vz), 1 - Math.exp(-10 * dt));
        }
      }
    }
    // soft separation
    const all = this.allPlayers();
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j];
        const dx = b.x - a.x, dz = b.z - a.z;
        const d2 = dx * dx + dz * dz;
        const min = 0.82;
        if (d2 > 1e-6 && d2 < min * min) {
          const d = Math.sqrt(d2);
          const push = (min - d) * 0.5;
          const nx = dx / d, nz = dz / d;
          a.x -= nx * push; a.z -= nz * push;
          b.x += nx * push; b.z += nz * push;
        }
      }
    }
  }

  // ------------------------------------------------------------------ the ball

  updateBall(dt) {
    const b = this.ball;
    if (b.mode === 'held' && b.carrier) {
      b.x = b.carrier.x; b.z = b.carrier.z; b.y = 1.0;
    } else if (b.mode === 'flight') {
      b.t += dt;
      const u = clamp(b.t / b.dur, 0, 1);
      b.x = lerp(b.sx, b.ex, u);
      b.z = lerp(b.sz, b.ez, u);
      b.y = lerp(b.sy, b.ey, u) + Math.sin(u * Math.PI) * b.arc;
      b.spin += dt * 18;

      // interception window
      if (u > 0.08 && u < 0.95 && b.y < 2.5) {
        const defTeam = 1 - b.passer.team;
        for (const d of this.teams[defTeam].players) {
          const dd = dist(d.x, d.z, b.x, b.z);
          if (dd < 1.0) {
            const rate = 3.2 * this.diff.interceptRate * (1 - dd / 1.0);
            if (Math.random() < 1 - Math.exp(-rate * dt)) {
              this.intercept(d);
              return;
            }
          }
        }
      }

      if (u >= 1) {
        const rec = b.receiver;
        const dropDist = rec ? dist(rec.x, rec.z, b.ex, b.ez) : 99;
        if (rec && dropDist < 4.2) {
          this.giveBall(rec, false);
          rec.receiving = 0;
          rec.grace = 0.4;
          rec.passAnim = 0.15;
          this.emit('catch', { playerId: rec.id });
        } else {
          // ball to ground = change of possession
          const other = 1 - b.passer.team;
          this.turnover(other, 'dropped', { x: b.ex, z: b.ez });
        }
      }
    } else if (b.mode === 'loose') {
      b.y = Math.max(0.16, b.y - dt * 9);
    }
  }

  giveBall(p, isDummyHalf) {
    this.holdTime = 0;
    for (const q of this.allPlayers()) q.hasBall = false;
    p.hasBall = true;
    p.isDummyHalf = !!isDummyHalf;
    this.ball.mode = 'held';
    this.ball.carrier = p;
    this.ball.lastTeam = p.team;
    this.ball.x = p.x; this.ball.z = p.z; this.ball.y = 1.0;
    this.possession = p.team;
    if (this.humanControl && p.team === this.humanTeam) {
      this.controlled = p;
    }
  }

  startPass(passer, target) {
    if (!passer.hasBall || this.ball.mode !== 'held') return false;
    const dir = teamDir(passer.team);
    // a pass must go backwards: (target.z - passer.z)*dir <= 0
    if ((target.z - passer.z) * dir > 0.35) {
      this.setMessage('Pass must go backwards', 1.2);
      return false;
    }
    const lead = 0.28;
    const ex = clamp(target.x + target.vx * lead, -HALF_W + 0.5, HALF_W - 0.5);
    const ez = clamp(target.z + target.vz * lead, -TRY_END + 0.4, TRY_END - 0.4);
    const d = dist(passer.x, passer.z, ex, ez);
    const b = this.ball;
    b.mode = 'flight';
    b.carrier = null;
    b.passer = passer;
    b.receiver = target;
    b.sx = passer.x; b.sy = 1.15; b.sz = passer.z;
    b.ex = ex; b.ey = 1.0; b.ez = ez;
    b.t = 0;
    b.dur = clamp(d / 19 + 0.18, 0.22, 0.85);
    b.arc = clamp(0.5 + d * 0.075, 0.6, 3.0);
    b.x = b.sx; b.y = b.sy; b.z = b.sz;
    passer.hasBall = false;
    passer.passAnim = 0.3;
    // dummy-half status ends once the ball is passed
    passer.isDummyHalf = false;
    target.receiving = 0.9;
    this.stats.passes[passer.team]++;
    this.emit('pass', { from: passer.id, to: target.id });
    this.carrierChanged = true;
    return true;
  }

  intercept(defender) {
    const b = this.ball;
    const passerTeam = b.passer.team;
    this.giveBall(defender, false);
    this.touches = 0;
    this.stats.intercepts[defender.team]++;
    this.setMessage('INTERCEPT! Six fresh touches', 2.2);
    this.emit('intercept', { playerId: defender.id, team: defender.team });
    this.emit('whistle', { kind: 'short' });
    this.carrierChanged = true;
    this.possession = 1 - passerTeam;
    if (this.humanControl) {
      this.controlled = defender.team === this.humanTeam ? defender
        : nearestTo(this.teams[this.humanTeam].players, this.ball.x, this.ball.z);
    }
    defender.grace = 0.3;
  }

  bestPassTarget(carrier, dirX = 0, dirZ = 0, longBall = false) {
    if (!carrier) return null;
    const dir = teamDir(carrier.team);
    const mates = this.teams[carrier.team].players;
    const opps = this.teams[1 - carrier.team].players;
    let best = null, bestScore = -Infinity;
    const wantsDir = Math.hypot(dirX, dirZ) > 0.2;
    for (const m of mates) {
      if (m === carrier || m.hasBall || m.stun > 0) continue;
      const dz = (m.z - carrier.z) * dir; // >0 means ahead (illegal)
      if (dz > -0.25) continue;
      const behind = -dz;
      const dx = m.x - carrier.x;
      const d = Math.hypot(dx, dz);
      if (d < 1.2 || d > 34) continue;
      let open = 40;
      for (const o of opps) open = Math.min(open, dist(o.x, o.z, m.x, m.z));
      // prefer support that is open, close-ish, and not too far behind
      let score = open * 1.35 - behind * 0.32 - d * 0.12;
      // a cut-out ball deliberately looks for the far man
      if (longBall) score += d * MOVES.longPassBonus - (open < 4 ? 25 : 0);
      if (wantsDir) {
        const il = 1 / Math.max(d, 0.001);
        const align = (dx * il) * dirX + (dz * il) * dirZ;
        score += align * 16;
        if (align < -0.35) score -= 10;
      }
      // near the line: reward a target that can get to the line
      const spaceToLine = Math.abs(m.z - dir * HALF_L);
      if (spaceToLine < 14) score += 3 + open * 0.25;
      if (m.receiving > 0) score -= 8;
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return best;
  }

  // ---- sidestep: a sharp cut that wrong-foots the nearest defender ----
  stepPlayer(p, dirX = 0, dirZ = 0) {
    if (!p || p.stun > 0 || p.stepCd > 0) return false;
    if (p.stamina < 8) return false;
    let dx = dirX, dz = dirZ;
    if (Math.hypot(dx, dz) < 0.2) {
      // default to stepping off the right foot
      dx = Math.cos(p.facing);
      dz = -Math.sin(p.facing);
    }
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    p.vx += dx * MOVES.stepImpulse;
    p.vz += dz * MOVES.stepImpulse;
    p.stepCd = MOVES.stepCooldown;
    p.stepAnim = 1;
    p.stepSide = Math.sign(dx * Math.cos(p.facing) - dz * Math.sin(p.facing)) || 1;
    p.stepBoost = MOVES.stepBoost;
    p.stamina = Math.max(0, p.stamina - MOVES.stepStamina);
    let near = null, nd = 3.4;
    for (const d of this.teams[1 - p.team].players) {
      const dd = dist(d.x, d.z, p.x, p.z);
      if (dd < nd) { nd = dd; near = d; }
    }
    if (near) near.deceived = Math.max(near.deceived, 0.24);
    this.emit('step', { playerId: p.id, x: p.x, z: p.z, team: p.team });
    return true;
  }

  // ---- dummy: show the ball to freeze the defence ----
  dummyPlayer(p) {
    if (!p || !p.hasBall || p.dummyCd > 0) return false;
    p.dummyCd = MOVES.dummyCooldown;
    p.dummyAnim = 1;
    const fx = Math.sin(p.facing), fz = Math.cos(p.facing);
    let fooled = 0;
    for (const d of this.teams[1 - p.team].players) {
      const dx = d.x - p.x, dz = d.z - p.z;
      const dd = Math.hypot(dx, dz);
      if (dd > MOVES.dummyRadius || dd < 0.01) continue;
      if ((dx / dd) * fx + (dz / dd) * fz < 0.05) continue; // only in front
      d.deceived = Math.max(d.deceived, MOVES.dummyFool);
      fooled++;
    }
    this.dummyCount = (this.dummyCount || 0) + 1;
    this.emit('dummy', { playerId: p.id, team: p.team, fooled });
    return true;
  }

  humanStep() {
    if (!this.humanControl) return;
    this.stepPlayer(this.controlled, this.input.x, this.input.z);
  }

  humanDummy() {
    if (!this.humanControl) return;
    this.dummyPlayer(this.controlled);
  }

  // ---- dive: lunge at the line with the ball, or at the carrier without it ----
  humanDive() {
    if (!this.humanControl) return;
    const p = this.controlled;
    if (!p || p.stun > 0) return;
    if (p.hasBall) {
      if (p.dive > 0.2) return;
      const dir = teamDir(p.team);
      p.dive = 1;
      p.groundBoost = 0.55;
      p.vz += dir * MOVES.diveImpulse;
      p.vx += (p.vx > 0 ? 1 : -1) * 0.4;
      this.emit('dive', { playerId: p.id, withBall: true });
      return;
    }
    if (p.dive > 0.2) return;
    p.dive = 1;
    const dx = this.ball.x - p.x, dz = this.ball.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    p.vx += (dx / d) * 3.6;
    p.vz += (dz / d) * 3.6;
    p.desVx = (dx / d) * SPEED.humanSprint;
    p.desVz = (dz / d) * SPEED.humanSprint;
    this.emit('dive', { playerId: p.id, withBall: false });
  }

  // ---- quick play-the-ball: rush the restart and catch the defence napping ----
  rushSetPiece() {
    const sp = this.setpiece;
    if (this.state !== 'setpiece' || !sp || sp.rushed || sp.t < 0.08) return false;
    sp.rushed = true;
    sp.handAt = Math.min(sp.handAt, sp.t + 0.04);
    sp.duration = Math.min(sp.duration, sp.t + 0.16);
    let caught = 0;
    for (const d of this.teams[1 - sp.team].players) {
      if (Math.hypot(d.x - d.slot.x, d.z - d.slot.z) > 0.9) {
        d.deceived = Math.max(d.deceived, 0.4);
        caught++;
      }
    }
    this.emit('quickball', { team: sp.team, caught });
    return true;
  }

  humanPass(longBall = false) {
    if (!this.humanControl) return;
    const p = this.controlled;
    if (!p || !p.hasBall) return;
    const t = this.bestPassTarget(p, this.input.x, this.input.z, longBall);
    if (!t) { this.emit('nopass', {}); return; }
    this.startPass(p, t);
  }

  // -------------------------------------------------------------------- rules

  checkTouch() {
    const b = this.ball;
    if (b.mode !== 'held') return;
    const carrier = b.carrier;
    if (!carrier || carrier.grace > 0) return;
    const defs = this.teams[1 - carrier.team].players;
    const defTeam = 1 - carrier.team;
    const humanDefending = this.humanControl && defTeam === this.humanTeam;
    const reach = humanDefending ? TOUCH_RADIUS : this.diff.touchReach;
    let toucher = null, best = reach;
    for (const d of defs) {
      if (d.stun > 0) continue;
      const dd = dist(d.x, d.z, carrier.x, carrier.z);
      const r = reach + (d.dive > 0 ? 0.45 : 0);
      if (dd < r && dd < best + 0.45) { best = dd; toucher = d; }
    }
    if (toucher) this.registerTouch(toucher, carrier);
  }

  registerTouch(toucher, carrier) {
    carrier.stun = 0.35;
    toucher.stun = 0.18;
    toucher.dive = 1;
    carrier.lastTouchBy = toucher.id;
    const dir = teamDir(carrier.team);
    const mark = {
      x: clamp(carrier.x, -HALF_W + 1.4, HALF_W - 1.4),
      z: clamp(carrier.z, -HALF_L + 0.4, HALF_L - 0.4),
    };
    this.emit('touch', {
      touches: this.touches + 1, playerId: toucher.id, team: carrier.team,
      x: mark.x, z: mark.z,
    });
    this.emit('whistle', { kind: 'short' });

    // Dummy half caught with the ball = immediate handover.
    if (carrier.isDummyHalf) {
      carrier.isDummyHalf = false;
      this.setMessage('DUMMY HALF TOUCHED — HANDOVER', 2.0);
      this.turnover(1 - carrier.team, 'dummyhalf', mark);
      return;
    }

    this.touches++;
    this.stats.touches[carrier.team]++;
    this.ball.mode = 'dead';
    this.ball.carrier = null;
    carrier.hasBall = false;

    if (this.touches >= MAX_TOUCHES) {
      this.setMessage(`SIXTH TOUCH — HANDOVER`, 2.0);
      this.stats.handovers[carrier.team]++;
      this.emit('sixth', { team: carrier.team });
      this.turnover(1 - carrier.team, 'sixth', mark);
      return;
    }

    this.setPiece({
      type: 'rollball', team: carrier.team, mark, reason: 'touch', roller: carrier,
    });
    this.emit('rollball', { team: carrier.team, touches: this.touches });
  }

  turnover(toTeam, reason, mark) {
    const m = { x: clamp(mark.x, -HALF_W + 1.5, HALF_W - 1.5), z: clamp(mark.z, -HALF_L + 0.6, HALF_L - 0.6) };
    this.touches = 0;
    this.stats.handovers[1 - toTeam]++;
    this.emit('handover', { to: toTeam, reason, mark: m });
    this.setPiece({ type: 'rollball', team: toTeam, mark: m, reason });
    this.setMessage(handoverText(reason), 2.0);
  }

  checkTry(dt) {
    const b = this.ball;
    if (b.mode !== 'held' || !b.carrier) { this.tryTimer = 0; return; }
    const c = b.carrier;
    const dir = teamDir(c.team);
    const into = c.z * dir - HALF_L;
    if (into > -0.1) {
      if (c.isDummyHalf) {
        this.setMessage('DUMMY HALF CANNOT SCORE — HANDOVER', 2.2);
        this.turnover(1 - c.team, 'dummyhalfscore', { x: 0, z: dir * (HALF_L - 5) });
        return;
      }
      // in the act of grounding the ball: a touch now cannot deny the try
      if (this.tryTimer === 0) {
        const quick = c.groundBoost > 0;
        this.tryTimer = quick ? 0.1 : 0.24;
        c.grace = this.tryTimer;
        c.dive = 1;
        this.emit('grounding', { playerId: c.id, team: c.team });
      }
      this.tryTimer -= dt;
      if (this.tryTimer <= 0) this.scoreTry(c);
    } else {
      this.tryTimer = 0;
    }
  }

  scoreTry(scorer) {
    const t = scorer.team;
    this.score[t] += 1;
    this.stats.tries[t]++;
    this.ball.lastTeam = t;
    scorer.celebrate = 2.2;
    scorer.groundAnim = 1;
    this.tryScorer = scorer;
    this.state = 'try';
    this.tryStateTimer = 1.65;
    this.tryTimer = 0;
    this.ball.mode = 'dead';
    this.ball.carrier = null;
    this.emit('try', { team: t, playerId: scorer.id, score: [...this.score] });
    this.emit('whistle', { kind: 'long' });
    this.setMessage('TRY!', 2.0);
  }

  checkOutOfPlay() {
    const b = this.ball;
    if (b.mode === 'held' && b.carrier) {
      const c = b.carrier;
      if (Math.abs(c.x) > HALF_W - 0.15) {
        const side = Math.sign(c.x);
        this.setMessage('INTO TOUCH — HANDOVER', 2.0);
        this.turnover(1 - c.team, 'sideline', {
          x: side * (HALF_W - 5), z: clamp(c.z, -HALF_L + 1, HALF_L - 1),
        });
        return;
      }
      if (c.z < -TRY_END + 0.6 && teamDir(c.team) === -1) {
        // ran dead past the try zone without grounding (rare)
        this.turnover(1 - c.team, 'deadball', { x: 0, z: teamDir(c.team) * (HALF_L - 5) });
      } else if (c.z > TRY_END - 0.6 && teamDir(c.team) === 1) {
        this.turnover(1 - c.team, 'deadball', { x: 0, z: teamDir(c.team) * (HALF_L - 5) });
      }
    } else if (b.mode === 'flight') {
      if (Math.abs(b.x) > HALF_W || Math.abs(b.z) > TRY_END - 0.3) {
        this.turnover(1 - b.passer.team, 'sideline', { x: Math.sign(b.x) * (HALF_W - 5), z: clamp(b.z, -HALF_L + 1, HALF_L - 1) });
      }
    }
  }
}

function handoverText(reason) {
  switch (reason) {
    case 'sixth': return 'SIXTH TOUCH — HANDOVER';
    case 'dummyhalf': return 'DUMMY HALF TOUCHED — HANDOVER';
    case 'dummyhalfscore': return 'DUMMY HALF CANNOT SCORE — HANDOVER';
    case 'sideline': return 'INTO TOUCH — HANDOVER';
    case 'dropped': return 'BALL TO GROUND — HANDOVER';
    case 'intercept': return 'INTERCEPTED!';
    default: return 'HANDOVER';
  }
}
