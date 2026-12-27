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

check('keyboard play: 400 frames of running + passing', () => {
  const press = (code) => dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { code, bubbles: true }));
  const release = (code) => dom.window.dispatchEvent(new dom.window.KeyboardEvent('keyup', { code, bubbles: true }));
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
