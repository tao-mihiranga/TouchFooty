import {
  HALF_L, HALF_W, TRY_END, teamDir, clamp, dist, lerpAngle,
} from './constants.js';

function steer(p, tx, tz, speed) {
  const dx = tx - p.x, dz = tz - p.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.25) { p.desVx *= 0.4; p.desVz *= 0.4; return; }
  const s = d < 1.2 ? speed * (0.45 + 0.55 * d / 1.2) : speed;
  p.desVx = (dx / d) * s;
  p.desVz = (dz / d) * s;
}

function openSpace(match, x, z, team) {
  let best = 45;
  for (const o of match.teams[1 - team].players) {
    const d = dist(o.x, o.z, x, z);
    if (d < best) best = d;
  }
  return best;
}

function nearestOpponent(match, p) {
  let best = null, bd = Infinity;
  for (const o of match.teams[1 - p.team].players) {
    const d = dist(o.x, o.z, p.x, p.z);
    if (d < bd) { bd = d; best = o; }
  }
  return { player: best, d: bd };
}

export function aiUpdate(match, p, dt) {
  if (p.stun > 0) { p.desVx = 0; p.desVz = 0; return; }
  // sold by a dummy or a step: flat-footed for a beat
  if (p.deceived > 0 && p.team !== match.possession) {
    p.desVx *= 0.62;
    p.desVz *= 0.62;
    p.sprinting = false;
    return;
  }
  const b = match.ball;
  if (p.hasBall) { carrierAI(match, p, dt); return; }
  if (b.mode === 'flight' && b.receiver === p) {
    steer(p, b.ex, b.ez, match.diff.sprint);
    p.sprinting = true;
    return;
  }
  if (p.team === match.possession) supportAI(match, p, dt);
  else {
    defenceAI(match, p, dt);
    // defenders stay square to the ball while shuffling
    const bx = b.x - p.x, bz = b.z - p.z;
    if (Math.hypot(bx, bz) > 0.7) {
      p.facing = lerpAngle(p.facing, Math.atan2(bx, bz), 1 - Math.exp(-9 * dt));
    }
  }
}

// --------------------------------------------------------------- attack

function carrierAI(match, p, dt) {
  const dir = teamDir(p.team);
  const opps = match.teams[1 - p.team].players;
  const { player: near, d: nd } = nearestOpponent(match, p);
  const lineZ = dir * HALF_L;
  const toLine = Math.abs(p.z - lineZ);
  const diff = match.diff;
  const target = match.bestPassTarget(p, 0, 0);

  // ---- dummy half: move the ball quickly ----
  if (p.isDummyHalf) {
    const canPass = target && match.holdTime > 0.14;
    if (canPass) {
      if (nd < 6.5 && Math.random() < 6.5 * diff.passRate * dt) { match.startPass(p, target); return; }
      if (match.holdTime > 1.15 && Math.random() < 2.6 * dt) { match.startPass(p, target); return; }
    }
    // no pressure: dart forward for a few metres
    let tx = p.x + (p.lane >= 0 ? 3 : -3);
    tx = clamp(tx, -HALF_W + 4, HALF_W - 4);
    p.sprinting = true;
    steer(p, tx, p.z + dir * 8, diff.speed * 0.98);
    return;
  }

  // ---- pick the most open lane ahead ----
  let bestA = 0, bestScore = -1e9;
  const reach = Math.min(12, toLine + 5);
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.25;
    const laneX = p.x + a * 6.5;
    if (Math.abs(laneX) > HALF_W - 3) continue;
    let clearance = 32;
    for (const o of opps) {
      const aheadZ = (o.z - p.z) * dir;
      if (aheadZ < -2.5 || aheadZ > 16) continue;
      for (let s = 1; s <= 3; s++) {
        const px = p.x + (laneX - p.x) * (s / 3);
        const pz = p.z + dir * reach * (s / 3);
        const dd = dist(o.x, o.z, px, pz);
        if (dd < clearance) clearance = dd;
      }
    }
    const score = clearance * 1.7 - Math.abs(a) * 1.4 - Math.abs(laneX) * 0.08;
    if (score > bestScore) { bestScore = score; bestA = a; }
  }

  let targetX = p.x + bestA * 6.5;
  if (near && nd < 3.2) {
    const away = p.x - near.x;
    const side = Math.abs(away) < 0.15 ? (p.aiJitter > 0 ? 1 : -1) : Math.sign(away);
    targetX += side * (3.2 - nd) * 2.8;
  }
  if (toLine < 8) targetX = p.x + (targetX - p.x) * 0.7;
  targetX = clamp(targetX, -HALF_W + 3.2, HALF_W - 3.2);

  const sprinting = nd < 6 || toLine < 22;
  p.sprinting = sprinting;
  const burst = toLine < 12 ? 1.07 : 1.02;
  steer(p, targetX, p.z + dir * 12, (sprinting ? diff.sprint : diff.speed) * burst);

  // ---- use the feet: a step or a dummy when a defender closes ----
  if (near && match.holdTime > 0.22) {
    const side = Math.abs(p.x - near.x) < 0.2 ? (p.aiJitter > 0 ? 1 : -1) : Math.sign(p.x - near.x);
    if (nd < 2.9 && p.stepCd <= 0 && Math.random() < 0.35 * dt) {
      match.stepPlayer(p, side, dir * 0.15);
    } else if (nd < 3.2 && p.dummyCd <= 0 && Math.random() < 0.06 * dt) {
      match.dummyPlayer(p);
    }
  }

  // ---- passing ----
  if (target && match.holdTime > 0.42) {
    const targetOpen = openSpace(match, target.x, target.z, p.team);
    const late = match.touches >= 4;
    const rate = diff.passRate;
    let chance = 0;
    if (nd < 2.6) chance += (1.5 + (late ? 1.4 : 0)) * rate;
    else if (nd < 5.0 && targetOpen > 9) chance += 1.0 * rate;
    const targetToLine = Math.abs(target.z - dir * HALF_L);
    if (toLine < 12 && targetOpen > 5 && nd < 6 && targetToLine < toLine - 1.5) chance += 1.8 * rate;
    if (late && nd < 5.0 && targetOpen > 6) chance += 2.0 * rate;
    if (toLine < 7 && targetToLine > toLine - 1) chance *= 0.15;
    // don't pass if completely clear and heading for the line
    if (nd > 7 && toLine > 25) chance *= 0.25;
    if (chance > 0 && Math.random() < chance * dt) match.startPass(p, target);
  }
}

function supportAI(match, p, dt) {
  const dir = teamDir(p.team);
  const b = match.ball;
  const carrier = b.carrier && b.carrier.team === p.team ? b.carrier : null;
  const refX = carrier ? carrier.x : b.x;
  const refZ = carrier ? carrier.z : b.z;
  const toLine = Math.abs(refZ - dir * HALF_L);
  const diff = match.diff;

  const spread = clamp(toLine / 20, 0.5, 1.15);
  let tx = refX + p.lane * 21 * spread;

  // slide into space
  const openHere = openSpace(match, tx, refZ - dir * 3, p.team);
  if (openHere < 3.5) {
    const alt = p.lane + (p.aiJitter > 0 ? 0.42 : -0.42);
    tx = refX + alt * 21 * spread;
  }

  const pressure = carrier ? nearestOpponent(match, carrier).d : 8;
  let depth = 1.25 + Math.abs(p.lane) * 1.2;
  if (pressure < 3.4) depth = 1.05 + Math.abs(p.lane) * 0.8;
  if (toLine < 14) depth = 1.0 + Math.abs(p.lane) * 0.9;
  let tz = refZ - dir * depth;
  if ((tz - refZ) * dir > -0.7) tz = refZ - dir * 0.7;
  tz = clamp(tz, -TRY_END + 1.2, TRY_END - 1.2);
  tx = clamp(tx, -HALF_W + 2.2, HALF_W - 2.2);

  p.sprinting = pressure < 5 || p.receiving > 0;
  steer(p, tx, tz, p.sprinting ? diff.speed * 1.06 : diff.speed * 0.85);
}

// --------------------------------------------------------------- defence

function defenceAI(match, p, dt) {
  const oppTeam = 1 - p.team;
  const b = match.ball;
  const carrier = b.carrier && b.carrier.team === oppTeam ? b.carrier : null;
  const attDir = teamDir(oppTeam);
  const diff = match.diff;
  const mates = match.teams[p.team].players;

  const ranked = mates
    .slice()
    .sort((a, c) => dist(a.x, a.z, b.x, b.z) - dist(c.x, c.z, b.x, b.z));
  const rank = ranked.indexOf(p);
  const isDummy = !!(carrier && carrier.isDummyHalf);
  const pressers = match.touches >= 5 ? 3 : 2;
  const isChaser = rank < pressers;

  if (b.mode === 'flight' && rank === 0) {
    steer(p, b.ex, b.ez, diff.sprint * 0.92);
    p.sprinting = true;
    return;
  }

  const ballX = carrier ? carrier.x : b.x;
  const ballZ = carrier ? carrier.z : b.z;

  if (isChaser) {
    const lead = 0.22;
    p.aiTimer2 = (p.aiTimer2 ?? 0) - dt;
    if (p.aiTimer2 <= 0) {
      p.chaseX = carrier ? carrier.x + carrier.vx * lead : b.x;
      p.chaseZ = carrier ? carrier.z + carrier.vz * lead : b.z;
      p.aiTimer2 = 0.09 + Math.random() * 0.07;
    }
    steer(p, p.chaseX ?? b.x, p.chaseZ ?? b.z, diff.sprint * 0.86);
    p.sprinting = true;
    return;
  }

  // ---- defensive line ----
  const idx = p.idx;
  const jitter = (idx % 2 ? 1.7 : -1.3) + (p.aiJitter * 0.8);
  const offset = (idx - 2.5) * 8.2 + jitter;
  const lineCenter = ballX * 0.6;

  // mark the nearest support runner, staying in the line
  let mark = null, md = Infinity;
  for (const a of match.teams[oppTeam].players) {
    if (a === carrier) continue;
    const lateral = Math.abs(a.x - (lineCenter + offset));
    if (lateral < md) { md = lateral; mark = a; }
  }
  let tx = lineCenter + offset;
  if (mark && md < 8) tx += (mark.x - tx) * 0.32;
  tx = clamp(tx, -HALF_W + 1.8, HALF_W - 1.8);

  const ownLine = -teamDir(p.team) * HALF_L;
  const toOwnLine = Math.abs(b.z - ownLine);
  // The line sweeps up past the ball as a unit, meeting the attack head-on.
  const commit = match.touches >= 4 ? 1.4 : 1.0;
  let tz = ballZ - attDir * commit;
  if ((tz - ownLine) * attDir > -0.4) tz = ownLine + attDir * 0.4;

  // reaction lag keeps the line beatable
  p.aiTimer -= dt;
  if (p.aiTimer <= 0) {
    p.aiTargetX = tx;
    p.aiTargetZ = tz;
    p.aiTimer = diff.react * (0.7 + Math.random() * 0.6);
  }
  const db = dist(p.x, p.z, ballX, ballZ);
  let speed = diff.speed * diff.lineSpeed * (db < 8 ? 1 : 0.9);
  // defenders may only move once the half has taken the ball at a roll ball
  if (isDummy && match.holdTime < 0.3) speed *= 0.25;
  steer(p, p.aiTargetX ?? tx, p.aiTargetZ ?? tz, speed);
  p.sprinting = db < 14;
}
