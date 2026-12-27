// Boots the app as a phone would: touch input, no hover, a narrow viewport.
// Checks that the tutorials stay out of the way on mobile and that the
// "by Tao Mihiranga" credit is present in the UI.
import { JSDOM } from 'jsdom';

const dom = new JSDOM(`<!doctype html><html><body>
  <div id="stage"></div><div id="ui"></div>
</body></html>`, { pretendToBeVisual: true, url: 'https://localhost/' });

global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.HTMLElement = dom.window.HTMLElement;
global.HTMLCanvasElement = dom.window.HTMLCanvasElement;

// a phone: coarse pointer and a small viewport
const matchMedia = (q) => ({
  matches: /hover: none/.test(q) || /max-width: 900px/.test(q),
  media: q,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
});
global.matchMedia = matchMedia;
dom.window.matchMedia = matchMedia;
dom.window.ontouchstart = null; // 'ontouchstart' in window → true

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
  camera: new THREE.PerspectiveCamera(52, 2 / 1, 0.5, 600),
  renderer: {
    domElement: { id: 'pitch', addEventListener() {}, removeEventListener() {}, style: {} },
    shadowMap: {},
    render() {},
    setSize() {},
    setPixelRatio() {},
  },
};

const errors = [];
const check = (label, fn) => {
  try { fn(); console.log(`  ok  ${label}`); }
  catch (e) { errors.push(`${label}: ${e.stack}`); console.log(`  FAIL ${label}: ${e.message}`); }
};

let app;
check('app boots as a phone', () => {
  app = startApp(world, document.getElementById('ui'), document.getElementById('stage'));
  app.start();
  if (!app.isMobileView()) throw new Error('mobile view not detected');
  if (!app.isTouch) throw new Error('touch input not detected');
  if (!document.body.classList.contains('touch')) throw new Error('body.touch class missing');
});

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

const clickEl = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
const click = (id) => clickEl(document.getElementById(id));
const isHidden = (id) => {
  const el = document.getElementById(id);
  return !el || el.classList.contains('hidden');
};

check('menu demo runs (60 frames)', () => {
  step(60);
  if (!app.match) throw new Error('no match');
  if (app.mode !== 'menu') throw new Error(`mode ${app.mode}`);
});

check('starting a match skips the warm-up card and kicks off straight away', () => {
  click('btnStart');
  step(3);
  if (!isHidden('tutorial')) throw new Error('warm-up card opened on a phone');
  if (app.mode !== 'playing') throw new Error(`mode is ${app.mode}, expected playing`);
  if (!app.match) throw new Error('no match built');
  if (!document.getElementById('menu').classList.contains('hidden')) throw new Error('menu still over the pitch');
});

check('no key prompts are shown during the match', () => {
  // put the ball in the exact situation that fires a desktop prompt
  const m = app.match;
  const p = m.teams[0].players[2];
  p.x = 0; p.z = 0; p.grace = 4; p.vx = 0; p.vz = 0;
  m.giveBall(p, false);
  m.state = 'live';
  m.tryTimer = 0;
  m.ball.x = 0; m.ball.z = 0;
  m.controlled = p;
  app.coach.used.clear();
  for (let i = 0; i < 120; i++) {
    step(1);
    if (!isHidden('coach')) throw new Error('a key prompt appeared on a phone');
  }
});

check('the tutorials cannot reappear over a phone view', () => {
  if (!isHidden('tutorial')) throw new Error('warm-up card visible on a phone');
  if (app.ui.settings.tutorial === false) throw new Error('settings default should stay on for desktop');
});

check('the credit by Tao Mihiranga is in the UI', () => {
  const ui = document.getElementById('ui');
  if (!/by\s+Tao Mihiranga/.test(ui.textContent)) throw new Error('credit missing from the UI');
  if (!ui.querySelector('.menu-foot .by')) throw new Error('credit missing from the menu footer');
});

check('the pitch still gets touch controls', () => {
  if (!document.getElementById('btnAction')) throw new Error('no action button');
  if (!document.getElementById('stick')) throw new Error('no movement stick');
});

if (errors.length) {
  console.log(`\n${errors.length} FAILURES`);
  process.exitCode = 1;
} else {
  console.log('\nmobile boot OK');
}
