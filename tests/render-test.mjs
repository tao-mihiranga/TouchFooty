// DOM smoke test: builds the 3D scene graph, avatars and HUD in jsdom,
// then runs a scripted "human" match to exercise the player-controlled paths.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="stage"></div><div id="ui"></div></body></html>', {
  pretendToBeVisual: true,
  url: 'https://localhost/',
});
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.HTMLElement = dom.window.HTMLElement;
global.HTMLCanvasElement = dom.window.HTMLCanvasElement;
global.requestAnimationFrame = () => 0;
global.performance = dom.window.performance || { now: () => Date.now() };
global.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });

function makeCtx() {
  const grad = { addColorStop() {} };
  const noop = () => {};
  return new Proxy({
    canvas: { width: 256, height: 256 },
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText: () => ({ width: 10 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return noop;
    },
    set() { return true; },
  });
}
dom.window.HTMLCanvasElement.prototype.getContext = function (type) {
  return type === '2d' ? makeCtx() : null;
};

const errors = [];
const check = (label, fn) => {
  try { fn(); console.log(`  ok  ${label}`); }
  catch (e) { errors.push(`${label}: ${e.stack}`); console.log(`  FAIL ${label}: ${e.message}`); }
};

const THREE = await import('three');
const { buildScene } = await import('../src/render/world.js');
const { createAvatar, updateAvatar, getHandPosition } = await import('../src/render/avatar.js');
const { UI } = await import('../src/ui/ui.js');
const { Match } = await import('../src/sim/match.js');
const { CLUBS } = await import('../src/sim/constants.js');

let world;
check('scene builds', () => { world = buildScene(); });
check('scene has field + crowd', () => {
  let meshes = 0, instanced = 0;
  world.scene.traverse((o) => { if (o.isMesh) meshes++; if (o.isInstancedMesh) instanced++; });
  if (meshes < 100) throw new Error(`only ${meshes} meshes`);
  if (instanced < 1) throw new Error('no crowd instances');
  console.log(`      ${meshes} meshes, ${instanced} instanced, ${world.scene.children.length} roots`);
});

check('scene is detailed: crowd, sky, props, shadows', () => {
  let instanced = 0;
  let crowd = 0;
  let shaders = 0;
  let sprites = 0;
  let casters = 0;
  world.scene.traverse((o) => {
    if (o.isInstancedMesh) { instanced++; crowd += o.count; }
    if (o.material && o.material.isShaderMaterial) shaders++;
    if (o.isSprite) sprites++;
    if (o.castShadow) casters++;
  });
  if (instanced < 2) throw new Error('crowd should be at least body + head instances');
  if (crowd < 2000) throw new Error(`only ${crowd} crowd instances`);
  if (shaders < 1) throw new Error('no sky shader');
  if (sprites < 4) throw new Error(`only ${sprites} light glows`);
  if (casters < 40) throw new Error(`only ${casters} shadow casters`);
  if (!world.ballBlob) throw new Error('no ball contact shadow');
  console.log(`      crowd ${crowd} instances, ${sprites} sprites, ${casters} casters`);
});

const match = new Match({ difficulty: 'normal', halfSeconds: 60, humanControl: true, humanTeam: 0 });
let avatars = new Map();
check('avatars build', () => {
  for (const team of match.teams) {
    for (const p of team.players) {
      const av = createAvatar(team.club, p.number, p.id);
      world.scene.add(av.group);
      avatars.set(p.id, av);
    }
  }
});
check('avatar is a detailed humanoid', () => {
  const av = createAvatar(CLUBS[2], 9, 4);
  let meshes = 0;
  av.group.traverse((o) => { if (o.isMesh) meshes++; });
  if (meshes < 30) throw new Error(`only ${meshes} meshes on a player`);
  const bb = new THREE.Box3().setFromObject(av.group);
  const size = bb.getSize(new THREE.Vector3());
  if (size.y < 1.75 || size.y > 2.05) throw new Error(`player is ${size.y.toFixed(2)} m tall`);
  if (Math.abs(bb.min.y) > 0.08) throw new Error(`player is ${bb.min.y.toFixed(2)} m off the ground`);
  if (!av.knees || av.knees.length !== 2) throw new Error('no knee joints');
  if (!av.forearms || av.forearms.length !== 2) throw new Error('no elbow joints');
  console.log(`      ${meshes} meshes, ${size.y.toFixed(2)} m tall`);
});

check('avatar animates', () => {
  const p = match.teams[0].players[0];
  p.vx = 6; p.vz = 2; p.phase = 3.2;
  for (let i = 0; i < 10; i++) updateAvatar(avatars.get(p.id), p, 1 / 60, i / 60);
  const hand = new THREE.Vector3();
  getHandPosition(avatars.get(p.id), hand);
  if (!Number.isFinite(hand.x)) throw new Error('bad hand position');
  console.log(`      hand at ${hand.x.toFixed(2)}, ${hand.y.toFixed(2)}, ${hand.z.toFixed(2)}`);
});

check('HUD builds', () => { ui = new UI(document.getElementById('ui')); });
var ui;
check('HUD updates', () => {
  for (let i = 0; i < 5; i++) { match.update(1 / 60); match.drainEvents(); }
  ui.update(match, 1 / 60);
  if (!ui.root.querySelector('#clock').textContent.match(/\d/)) throw new Error('no clock');
});
check('menu renders + club select works', () => {
  const cards = ui.root.querySelectorAll('.club-card');
  if (cards.length !== 12) throw new Error(`expected 12 club cards, got ${cards.length}`);
  cards[4].dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  if (ui.settings.club !== 4) throw new Error(`club select failed (${ui.settings.club})`);
});
check('flash + ticker', () => { ui.flash('TRY!', 'Sydney Sabres', 'try'); ui.tick('Touch 3'); });
check('fulltime panel', () => {
  ui.showFullTime(match, { again() {}, menu() {} });
  if (ui.fullEl.classList.contains('hidden')) throw new Error('fulltime not shown');
  ui.hideFullTime();
});

// ---- scripted human plays a whole match with keyboard-ish input
check('human-controlled match runs', () => {
  const m = new Match({ difficulty: 'normal', halfSeconds: 60, humanControl: true, humanTeam: 0 });
  let t = 0, passes = 0, dives = 0;
  const keys = new Set();
  while (m.state !== 'fulltime' && t < 400) {
    // crude bot: run at the try line, pass when pressured, dive on defence
    keys.clear();
    keys.add('KeyW');
    if (Math.random() < 0.5) keys.add('ShiftLeft');
    let x = 0, z = 0;
    if (keys.has('KeyA')) x -= 1;
    if (keys.has('KeyD')) x += 1;
    if (keys.has('KeyW')) z -= 1;
    m.input.x = x; m.input.z = z; m.input.sprint = keys.has('ShiftLeft');
    const c = m.controlled;
    if (c && c.hasBall) {
      const dir = -1;
      const toLine = Math.abs(c.z + 35);
      // pick a lane away from the nearest defender
      let near = null, nd = 99;
      for (const o of m.teams[1 - c.team].players) {
        const d = Math.hypot(o.x - c.x, o.z - c.z);
        if (d < nd) { nd = d; near = o; }
      }
      let tx = c.x;
      if (near && nd < 5) tx += (c.x - near.x >= 0 ? 1 : -1) * 6;
      m.input.x = Math.max(-1, Math.min(1, (tx - c.x) * 0.4));
      m.input.z = dir;
      m.input.sprint = toLine > 4;
      if (nd < 3.6 && Math.random() < 0.14) { m.humanPass(); passes++; }
      if (toLine < 3) { m.input.z = dir; m.input.x = 0; }
    } else if (c && m.possession !== m.humanTeam) {
      // chase the ball carrier
      const b = m.ball;
      m.input.x = Math.max(-1, Math.min(1, (b.x - c.x) * 0.3));
      m.input.z = Math.max(-1, Math.min(1, (b.z - c.z) * 0.3));
      m.input.sprint = true;
      if (Math.hypot(b.x - c.x, b.z - c.z) < 3 && Math.random() < 0.06) { m.humanDive(); dives++; }
      if (Math.hypot(b.x - c.x, b.z - c.z) > 14 && Math.random() < 0.02) m.switchDefender();
    }
    m.update(1 / 60);
    m.drainEvents();
    t += 1 / 60;
    if (m.state === 'setpiece' && m.setpiece && m.setpiece.duration > 3) throw new Error('stuck set piece');
  }
  if (m.state !== 'fulltime') throw new Error(`match did not finish (${m.state})`);
  console.log(`      human bot: ${m.score.join('-')} | metres ${m.stats.metres.map((v) => v.toFixed(0)).join('/')} | passes ${passes} dives ${dives} | touches ${m.stats.touches.join('/')} | intercepts ${m.stats.intercepts.join('/')}`);
  if (m.score[0] === 0) console.log('      note: human bot scored 0 (bot is very dumb, acceptable)');
});

if (errors.length) {
  console.log(`\n${errors.length} FAILURES`);
  console.log(errors[0].slice(0, 2000));
  process.exitCode = 1;
} else {
  console.log('\nrender + human smoke tests OK');
}
