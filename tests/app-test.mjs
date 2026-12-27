// Boots the real app (src/app.js) under jsdom with a stub renderer, then plays
// through menu -> match -> try -> pause -> full time to catch runtime errors.
import { JSDOM } from 'jsdom';

const dom = new JSDOM(`<!doctype html><html><body>
  <div id="stage"></div><div id="ui"></div>
</body></html>`, { pretendToBeVisual: true, url: 'https://localhost/' });

global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.HTMLElement = dom.window.HTMLElement;
global.HTMLCanvasElement = dom.window.HTMLCanvasElement;
global.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });

function makeCtx() {
  const grad = { addColorStop() {} };
  const noop = () => {};
  return new Proxy({
    canvas: { width: 256, height: 256 },
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText: () => ({ width: 10 }),
  }, {
    get: (t, p) => (p in t ? t[p] : noop),
    set: () => true,
  });
}
dom.window.HTMLCanvasElement.prototype.getContext = (type) => (type === '2d' ? makeCtx() : null);

let rafCb = null;
global.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
dom.window.requestAnimationFrame = global.requestAnimationFrame;

const THREE = await import('three');
const { startApp } = await import('../src/app.js');

const world = {
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(44, 16 / 9, 0.5, 600),
  renderer: {
    domElement: { id: 'pitch' },
    shadowMap: {},
    render() {},
    setSize() {},
    setPixelRatio() {},
  },
};

let errors = [];
const check = (label, fn) => {
  try { fn(); console.log(`  ok  ${label}`); }
  catch (e) { errors.push(`${label}: ${e.stack}`); console.log(`  FAIL ${label}: ${e.message}`); }
};

let app;
check('app boots', () => { app = startApp(world, document.getElementById('ui'), document.getElementById('stage')); app.start(); });

let t = 1000;
function step(frames = 1) {
  for (let i = 0; i < frames; i++) {
    t += 16.7;
    const cb = rafCb;
    rafCb = null;
    if (!cb) throw new Error('render loop stopped scheduling frames');
    cb(t);
  }
}

check('menu demo runs (60 frames)', () => {
  step(60);
  if (!app.match) throw new Error('no match');
  if (app.mode !== 'menu') throw new Error(`mode ${app.mode}`);
});

check('start match from menu', () => {
  document.getElementById('btnStart').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  step(5);
  if (app.mode !== 'playing') throw new Error(`mode is ${app.mode}`);
  if (!document.getElementById('menu').classList.contains('hidden')) throw new Error('menu still visible');
  if (document.getElementById('hud').classList.contains('hidden')) throw new Error('hud hidden');
});

const press = (code) => dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { code, bubbles: true }));
const release = (code) => dom.window.dispatchEvent(new dom.window.KeyboardEvent('keyup', { code, bubbles: true }));

check('keyboard play: 400 frames of running + passing', () => {
  press('KeyW'); press('ShiftLeft');
  for (let i = 0; i < 400; i++) {
    if (i % 37 === 0) { press('Space'); }
    if (i % 53 === 0) { press('KeyC'); }
    step(1);
    if (i % 37 === 5) release('Space');
  }
  const m = app.match;
  if (!Number.isFinite(m.ball.x)) throw new Error('ball position NaN');
  if (!document.getElementById('clock').textContent.match(/\d/)) throw new Error('clock not updating');
});

check('human can pass: SPACE releases the ball', () => {
  const m = app.match;
  const p = m.teams[0].players[2];
  m.giveBall(p, false);
  m.state = 'live';
  m.tryTimer = 0;
  m.touches = 0;
  p.x = 0; p.z = 0; p.grace = 3; p.vx = 0; p.vz = 0;
  m.ball.x = 0; m.ball.z = 0;
  const mate = m.teams[0].players[4];
  mate.x = 2; mate.z = 7; mate.grace = 0.5;
  const before = m.stats.passes[0];
  press('Space');
  step(2);
  release('Space');
  if (m.stats.passes[0] <= before) throw new Error('SPACE did not produce a pass');
  if (m.ball.mode !== 'flight' && !m.ball.carrier) throw new Error('ball vanished after the pass');
  step(45);
});

check('move set: Q step, E dummy, J long pass, K dive', () => {
  const m = app.match;
  const p = m.teams[0].players[3];
  m.giveBall(p, false);
  m.state = 'live';
  m.tryTimer = 0;
  p.x = 0; p.z = 0; p.grace = 4; p.vx = 0; p.vz = 0; p.stepCd = 0; p.dummyCd = 0;
  m.ball.x = 0; m.ball.z = 0;
  const mate = m.teams[0].players[5];
  mate.x = 4; mate.z = 9; mate.grace = 0.5;

  press('KeyQ'); step(1); release('KeyQ');
  if (!(p.stepCd > 0)) throw new Error('Q did not trigger a sidestep');
  if (!(Math.hypot(p.vx, p.vz) > 0.5)) throw new Error('sidestep gave no burst');

  const cd = p.dummyCd;
  press('KeyE'); step(1); release('KeyE');
  if (p.dummyCd === cd) throw new Error('E did not trigger a dummy');

  const passes = m.stats.passes[0];
  press('KeyJ'); step(2); release('KeyJ');
  if (m.stats.passes[0] <= passes) throw new Error('J did not throw a long pass');

  step(30);
  const q = m.controlled;
  q.grace = 4;
  press('KeyK'); step(1); release('KeyK');
  if (!(q.dive > 0)) throw new Error('K did not dive');
  step(40);
});

check('six camera rigs cycle with V and digits', () => {
  const seen = [];
  for (let i = 0; i < 6; i++) {
    press('KeyV');
    step(3);
    release('KeyV');
    const label = document.getElementById('camLabel').textContent;
    if (!label) throw new Error('camera label empty');
    seen.push(label);
    const c = app.camera;
    if (!Number.isFinite(c.position.x) || !Number.isFinite(c.position.y) || !Number.isFinite(c.position.z)) {
      throw new Error(`camera ${label} has NaN position`);
    }
    if (c.position.y < 1.2) throw new Error(`camera ${label} is under the turf (y=${c.position.y.toFixed(2)})`);
  }
  if (new Set(seen).size !== 6) throw new Error(`expected 6 distinct cameras, got ${JSON.stringify(seen)}`);
  if (app.cameras.length !== 6) throw new Error('camera list length wrong');
  press('Digit4'); step(3); release('Digit4');
  if (document.getElementById('camLabel').textContent !== 'High wide') throw new Error('Digit4 did not select High wide');
});

check('every camera keeps the ball in frame', () => {
  const m = app.match;
  m.giveBall(m.teams[0].players[0], false);
  m.state = 'live';
  m.tryTimer = 0;
  step(30);
  const cam = app.camera;
  const v = new THREE.Vector3();
  for (let i = 0; i < app.cameras.length; i++) {
    app.setCamera(i);
    step(6);
    cam.updateMatrixWorld(true);
    v.set(m.ball.x, 1.0, m.ball.z).project(cam);
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) throw new Error(`${app.cameraName()}: projection NaN`);
    if (v.z > 1) throw new Error(`${app.cameraName()}: ball is behind the camera`);
    if (Math.abs(v.x) > 1.12 || Math.abs(v.y) > 1.12) {
      throw new Error(`${app.cameraName()}: ball off screen at ndc(${v.x.toFixed(2)}, ${v.y.toFixed(2)})`);
    }
  }
  app.setCamera(0);
  step(4);
});

check('stamina drains on sprint and the HUD bar follows', () => {
  const m = app.match;
  const p = m.teams[0].players[1];
  m.giveBall(p, false);
  m.state = 'live';
  m.tryTimer = 0;
  p.x = 0; p.z = 0; p.grace = 12; p.vx = 0; p.vz = 0;
  m.ball.x = 0; m.ball.z = 0;
  const s0 = p.stamina;
  press('KeyW'); press('ShiftLeft');
  step(90);
  release('ShiftLeft'); release('KeyW');
  if (!(p.stamina < s0 - 1)) throw new Error(`stamina did not drain (${s0} -> ${p.stamina})`);
  const w = parseFloat(document.getElementById('stamBar').style.width);
  if (!(w >= 0 && w <= 100)) throw new Error(`stamina bar width ${w}`);
  if (!(w < 100)) throw new Error('stamina bar did not move');
});

check('pause panel lists cameras and a controls sheet', () => {
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
  if (app.mode !== 'paused') throw new Error('pause did not open');
  const btns = document.querySelectorAll('#segCam button');
  if (btns.length !== 6) throw new Error(`camera buttons in pause: ${btns.length}`);
  if (!document.querySelector('.key-list')) throw new Error('controls sheet missing');
  btns[2].dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  if (app.cameraName() !== 'Chase cam') throw new Error(`pause camera pick failed (${app.cameraName()})`);
  document.getElementById('btnResume').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  if (app.mode !== 'playing') throw new Error('did not resume after camera pick');
  app.setCamera(0);
  step(3);
});

check('try + celebration + tap restart', () => {
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keyup', { code: 'KeyW', bubbles: true }));
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keyup', { code: 'ShiftLeft', bubbles: true }));
  const m = app.match;
  // give the human team the ball on their own attacking line
  const p = m.teams[0].players[3];
  m.giveBall(p, false);
  m.state = 'live';
  m.tryTimer = 0;
  p.x = 1; p.z = -35.3; p.grace = 2; p.vx = 0; p.vz = -1;
  m.ball.x = 1; m.ball.z = -35.3;
  const before = m.score[0];
  let scored = false;
  for (let i = 0; i < 120 && !scored; i++) { step(1); if (m.score[0] > before) scored = true; }
  if (!scored) throw new Error('try was not awarded on the line');
  for (let i = 0; i < 240; i++) step(1); // celebration -> tap restart
  if (m.state === 'try') throw new Error('stuck in try state');
  if (!document.getElementById('flash').className.includes('flash')) throw new Error('flash element broken');
});

check('pause + resume', () => {
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
  if (app.mode !== 'paused') throw new Error(`mode ${app.mode}`);
  if (document.getElementById('pause').classList.contains('hidden')) throw new Error('pause overlay hidden');
  step(3);
  document.getElementById('btnResume').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  if (app.mode !== 'playing') throw new Error('did not resume');
  step(3);
});

check('full time panel + play again', () => {
  const m = app.match;
  for (let i = 0; i < 4000 && app.mode === 'playing'; i++) {
    if (m.timeLeft > 0.1 && (m.state === 'live' || m.state === 'setpiece')) m.timeLeft = 0.05;
    step(1);
  }
  if (app.mode !== 'over') throw new Error(`expected over, got ${app.mode}`);
  if (document.getElementById('fulltime').classList.contains('hidden')) throw new Error('fulltime panel hidden');
  document.getElementById('btnAgain').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  step(5);
  if (app.mode !== 'playing') throw new Error(`restart failed (${app.mode})`);
});

check('mid-match club/opponent change works', () => {
  // exercise the menu -> change setup -> start path
  const m = app.match;
  for (let i = 0; i < 4000 && app.mode === 'playing'; i++) {
    if (m.timeLeft > 0.1 && (m.state === 'live' || m.state === 'setpiece')) m.timeLeft = 0.05;
    step(1);
  }
  if (app.mode !== 'over') throw new Error('did not reach full time');
  document.getElementById('btnMenu').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  step(5);
  if (app.mode !== 'menu') throw new Error('did not return to menu');
  const card = document.querySelectorAll('.club-card')[2];
  card.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  document.getElementById('btnStart').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  step(20);
  if (app.mode !== 'playing') throw new Error('did not restart from menu');
});

console.log(`\nfinal mode: ${app.mode}, score ${app.match.score.join('-')}, half ${app.match.half}`);
if (errors.length) {
  console.log(`\n${errors.length} FAILURES`);
  console.log(errors.join('\n\n').slice(0, 4000));
  process.exitCode = 1;
} else {
  console.log('\napp boot + gameplay loop OK');
}
