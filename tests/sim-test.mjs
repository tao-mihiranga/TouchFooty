// Headless rules-engine test: plays AI-vs-AI matches and asserts invariants.
import { Match } from '../src/sim/match.js';
import { HALF_W, TRY_END, MAX_TOUCHES } from '../src/sim/constants.js';

const verbose = process.argv.includes('-v');
const matches = Number(process.argv.find((a) => a.startsWith('--n='))?.split('=')[1] ?? 3);

const problems = [];
const tally = { touches: 0, tries: 0, handovers: 0, intercepts: 0, passes: 0, setpieces: 0, restarts: 0, steps: 0, dummies: 0, quickballs: 0 };

for (let m = 0; m < matches; m++) {
  const match = new Match({
    difficulty: ['easy', 'normal', 'hard'][m % 3],
    halfSeconds: 70,
    humanControl: false,
    firstPossession: m % 2,
  });

  let steps = 0;
  let lastState = match.state;
  let stateTime = 0;
  const t0 = Date.now();
  while (match.state !== 'fulltime' && steps < 60 * 60 * 40) {
    match.update(1 / 60);
    steps++;
    stateTime += 1 / 60;
    // invariant: no NaN
    for (const p of match.allPlayers()) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) {
        problems.push(`NaN position on player ${p.id} at step ${steps}`);
        break;
      }
      if (Math.abs(p.x) > HALF_W + 1.5 || Math.abs(p.z) > TRY_END + 1.5) {
        problems.push(`player ${p.id} out of world bounds (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) at step ${steps}`);
      }
    }
    if (match.touches > MAX_TOUCHES) problems.push(`touch count ${match.touches} > 6 at step ${steps}`);
    for (const p of match.allPlayers()) {
      if (!Number.isFinite(p.stamina) || p.stamina < -0.01 || p.stamina > p.staminaMax + 0.01) {
        problems.push(`stamina out of range on ${p.id}: ${p.stamina}`);
        break;
      }
    }
    if (match.state !== lastState) {
      if (lastState === 'setpiece' && stateTime > 4) {
        problems.push(`set piece stuck for ${stateTime.toFixed(1)}s (${match.setpiece?.reason})`);
      }
      lastState = match.state;
      stateTime = 0;
    }
    // a set piece should always resolve
    if (match.state === 'setpiece' && match.setpiece && match.setpiece.t > match.setpiece.duration + 1) {
      problems.push('set piece did not finish');
      match.state = 'live';
    }
    const evs = match.drainEvents();
    for (const e of evs) {
      if (e.type === 'touch') tally.touches++;
      if (e.type === 'try') {
        tally.tries++;
        if (verbose) console.log(`  TRY ${match.clubs[e.team].short} by #${match.teams[e.team].players.find((p) => p.id === e.playerId)?.number} (${match.score.join('-')})`);
      }
      if (e.type === 'handover') tally.handovers++;
      if (e.type === 'intercept') tally.intercepts++;
      if (e.type === 'pass') tally.passes++;
      if (e.type === 'step') tally.steps++;
      if (e.type === 'dummy') tally.dummies++;
      if (e.type === 'quickball') tally.quickballs++;
      if (e.type === 'setpiece') {
        tally.setpieces++;
        if (e.reason === 'restart' || e.reason === 'kickoff') tally.restarts++;
      }
      if (verbose && !['pass', 'catch', 'possession', 'setpiece', 'rollball'].includes(e.type)) {
        console.log(`  [${(match.clock).toFixed(1)}] ${e.type} ${JSON.stringify(e).slice(0, 110)}`);
      }
    }
    match.clock += 1 / 60;
  }

  const secs = (Date.now() - t0) / 1000;
  if (match.state !== 'fulltime') problems.push(`match did not finish (state ${match.state}, ${steps} steps)`);
  if (match.score[0] + match.score[1] === 0) console.log('  (note: scoreless match — acceptable variance)');
  console.log(
    `Match ${m + 1} [${match.difficultyKey}]: ${match.clubs[0].short} ${match.score[0]} - ${match.score[1]} ${match.clubs[1].short}` +
    ` | touches ${match.stats.touches.join('/')} | handovers ${match.stats.handovers.join('/')}` +
    ` | passes ${match.stats.passes.join('/')} | intercepts ${match.stats.intercepts.join('/')}` +
    ` | metres ${match.stats.metres.map((v) => v.toFixed(0)).join('/')}` +
    ` | ${steps} steps in ${secs.toFixed(1)}s`,
  );
}

console.log('\ntotals:', tally);
if (tally.tries < matches) problems.push(`too few tries overall (${tally.tries} in ${matches} matches)`);
if (tally.touches < matches * 4) problems.push(`too few touches overall (${tally.touches})`);
if (tally.handovers < matches) problems.push(`too few handovers overall (${tally.handovers})`);
if (tally.steps < matches) problems.push(`the AI never used a sidestep (${tally.steps})`);
if (tally.dummies < 1) problems.push(`the AI never sold a dummy (${tally.dummies})`);
if (tally.quickballs < 1) problems.push(`no quick play-the-balls in ${matches} matches`);
if (problems.length) {
  console.log(`\n${problems.length} PROBLEMS:`);
  const uniq = [...new Set(problems)];
  console.log(uniq.slice(0, 15).join('\n'));
  process.exitCode = 1;
} else {
  console.log('\nall invariants OK');
}
