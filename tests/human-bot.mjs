import { Match } from '../src/sim/match.js';
function run(passChance, label) {
  const m = new Match({ difficulty: 'normal', halfSeconds: 60, humanControl: true, humanTeam: 0 });
  let t = 0;
  while (m.state !== 'fulltime' && t < 300) {
    const c = m.controlled;
    if (c && c.hasBall) {
      let near = null, nd = 99;
      for (const o of m.teams[1 - c.team].players) { const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < nd) { nd = d; near = o; } }
      m.input.x = near && nd < 5 ? (c.x - near.x >= 0 ? 0.8 : -0.8) : 0;
      m.input.z = -1;
      m.input.sprint = true;
      if (nd < 2.2 && Math.random() < passChance) m.humanPass();
    } else if (c) {
      const b = m.ball;
      m.input.x = Math.max(-1, Math.min(1, (b.x - c.x) * 0.3));
      m.input.z = Math.max(-1, Math.min(1, (b.z - c.z) * 0.3));
      m.input.sprint = true;
      if (Math.hypot(b.x - c.x, b.z - c.z) < 2.6 && Math.random() < 0.08) m.humanDive();
    }
    m.update(1 / 60); m.drainEvents(); t += 1 / 60;
  }
  console.log(`${label}: ${m.score.join('-')} | metres ${m.stats.metres.map(v=>v.toFixed(0)).join('/')} | touches ${m.stats.touches.join('/')} | intercepts ${m.stats.intercepts.join('/')}`);
}
run(0, 'no passing');
run(0.01, 'pass 1%/frame when close');
run(0.05, 'pass 5%/frame when close');
