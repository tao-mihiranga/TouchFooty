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
// a desktop: mouse, keyboard, wide screen
const desktopMedia = (q) => ({ matches: false, media: q, addListener() {}, removeListener() {} });
global.matchMedia = desktopMedia;
dom.window.matchMedia = desktopMedia;
delete dom.window.ontouchstart; // jsdom fakes touch support; this suite is the keyboard path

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

const clickEl = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
const click = (id) => clickEl(document.getElementById(id));
const typeInto = (el, value) => {
  el.value = value;
  el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
};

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

// pressing "Tap off" opens the warm-up card; this clicks through it
const startMatch = () => {
  click('btnStart');
  step(2);
  const tut = document.getElementById('tutorial');
  if (tut && !tut.classList.contains('hidden')) { click('btnTutGo'); step(3); }
};

check('menu demo runs (60 frames)', () => {
  step(60);
  if (!app.match) throw new Error('no match');
  if (app.mode !== 'menu') throw new Error(`mode ${app.mode}`);
});

check('typing in a name field keeps spaces and does not fire game keys', () => {
  const input = document.getElementById('nameHome');
  if (!input) throw new Error('team name field missing');
  const ev = new dom.window.KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true });
  input.dispatchEvent(ev);
  if (ev.defaultPrevented) throw new Error('space is still being swallowed by the game handler');
  const p = new dom.window.KeyboardEvent('keydown', { code: 'KeyP', bubbles: true });
  input.dispatchEvent(p);
  if (app.mode !== 'menu') throw new Error('typing P paused / started the game');
  const ev2 = new dom.window.KeyboardEvent('keydown', { code: 'KeyS', bubbles: true });
  input.dispatchEvent(ev2);
  if (ev2.defaultPrevented) throw new Error('letter keys are being swallowed in a field');
});

check('warm-up card lists the moves before kick-off', () => {
  click('btnStart');
  step(2);
  const tut = document.getElementById('tutorial');
  if (!tut || tut.classList.contains('hidden')) throw new Error('warm-up card did not open');
  const moves = tut.querySelectorAll('.move');
  if (moves.length < 12) throw new Error(`only ${moves.length} moves listed`);
  const keys = [...tut.querySelectorAll('.move kbd')].map((k) => k.textContent);
  for (const k of ['W A S D', 'SPACE', 'Q', 'E', 'J', 'K', 'C', '⇧', 'V', 'P / ESC']) {
    if (!keys.includes(k)) throw new Error(`warm-up card missing ${k}`);
  }
  const tips = tut.querySelectorAll('.tut-tip');
  if (tips.length < 4) throw new Error(`only ${tips.length} suggestions`);
  if (!tut.textContent.includes('roll ball')) throw new Error('no roll-ball guidance');
  if (!tut.querySelector('#tutCoach')) throw new Error('no prompt toggle');
  if (app.mode !== 'menu') throw new Error('match should not start before kick off');
  click('btnTutBack');
  step(2);
  if (tut.classList.contains('hidden') === false) throw new Error('warm-up card did not close');
  if (document.getElementById('menu').classList.contains('hidden')) throw new Error('menu did not come back');
});

check('custom team name, colours and logo reach the scoreboard', () => {
  typeInto(document.getElementById('nameHome'), 'Colombo Strikers');
  const prim = document.getElementById('primHome');
  prim.value = '#ff8800';
  prim.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  const sec = document.getElementById('secHome');
  sec.value = '#101820';
  sec.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  app.ui.settings.teams.home.logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
  startMatch();
  const club = app.match.teams[0].club;
  if (club.name !== 'Colombo Strikers') throw new Error(`name is ${club.name}`);
  if (club.primary !== 0xff8800) throw new Error(`primary is ${club.primary.toString(16)}`);
  if (club.secondary !== 0x101820) throw new Error('secondary colour not applied');
  if (!club.logo) throw new Error('logo not carried into the match');
  if (!club.short) throw new Error('no abbreviation generated');
  if (!/Strikers/.test(document.getElementById('clubHome').textContent)) {
    throw new Error(`scorebug shows ${document.getElementById('clubHome').textContent}`);
  }
  if (!document.getElementById('crestHome').innerHTML.includes('<img')) throw new Error('crest logo missing');
});

check('coach tells you what to press', () => {
  const m = app.match;
  const p = m.teams[0].players[2];
  m.giveBall(p, false);
  m.state = 'live';
  m.tryTimer = 0;
  p.x = 0; p.z = 0; p.grace = 4; p.vx = 0; p.vz = 0;
  m.ball.x = 0; m.ball.z = 0;
  m.controlled = p;
  app.coach.used.clear();
  step(3);
  const el = document.getElementById('coach');
  if (el.classList.contains('hidden')) throw new Error('no prompt shown');
  const key = document.getElementById('coachKey').textContent;
  if (!['SPACE', 'Q', 'E', 'K'].includes(key)) throw new Error(`unexpected prompt key ${key}`);
  if (!document.getElementById('coachText').textContent.trim()) throw new Error('prompt has no text');
});

check('touch pad has no camera button and the big button says what it does', () => {
  if (document.getElementById('btnCam')) throw new Error('camera button still on the touch pad');
  const act = document.getElementById('btnAction');
  if (!act) throw new Error('no action button');
  if (act.textContent !== 'PASS') throw new Error(`action button reads "${act.textContent}"`);
  const m = app.match;
  // attacking → PASS
  const mine = m.teams[0].players[1];
  mine.x = 0; mine.z = 0; mine.grace = 6;
  m.giveBall(mine, false);
  m.state = 'live';
  m.tryTimer = 0;
  step(2);
  if (document.getElementById('btnAction').textContent !== 'PASS') throw new Error('should read PASS in possession');
  // defending → DIVE
  const theirs = m.teams[1].players[1];
  theirs.x = 0; theirs.z = 0; theirs.grace = 6;
  m.giveBall(theirs, false);
  m.state = 'live';
  m.tryTimer = 0;
  step(2);
  if (document.getElementById('btnAction').textContent !== 'DIVE') throw new Error('should read DIVE in defence');
});

check('start match from menu', () => {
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
    step(8);
    cam.updateMatrixWorld(true);
    v.set(m.ball.x, 1.0, m.ball.z).project(cam);
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) throw new Error(`${app.cameraName()}: projection NaN`);
    if (v.z > 1) throw new Error(`${app.cameraName()}: ball is behind the camera`);
    if (Math.abs(v.x) > 1.12 || Math.abs(v.y) > 1.12) {
      throw new Error(`${app.cameraName()}: ball off screen at ndc(${v.x.toFixed(2)}, ${v.y.toFixed(2)})`);
    }
    // the player you are steering has to be on screen too
    const c = m.controlled;
    if (c) {
      v.set(c.x, 1.0, c.z).project(cam);
      if (v.z <= 1 && (Math.abs(v.x) > 1.15 || Math.abs(v.y) > 1.15)) {
        throw new Error(`${app.cameraName()}: controlled player off screen at ndc(${v.x.toFixed(2)}, ${v.y.toFixed(2)})`);
      }
    }
  }
  app.setCamera(0);
  step(4);
});

check('drag to look around, then recentre', () => {
  const m = app.match;
  app.setCamera(0);
  step(10);
  const before = app.camera.position.clone();
  app.panCamera(220, -60);
  if (Math.abs(app.lookOffset.yaw) < 0.2) throw new Error('drag did not rotate the view');
  if (document.getElementById('btnRecentre').classList.contains('hidden')) throw new Error('recentre pill hidden while looking around');
  step(20);
  if (app.camera.position.distanceTo(before) < 2) throw new Error('camera did not move when looking around');
  // the ball must still be in frame after orbiting
  const cam = app.camera;
  cam.updateMatrixWorld(true);
  const v = new THREE.Vector3(m.ball.x, 1.0, m.ball.z).project(cam);
  if (Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) throw new Error(`ball left the frame while looking around (${v.x.toFixed(2)}, ${v.y.toFixed(2)})`);
  // zoom + recentre
  app.zoomCamera(0.9);
  if (app.lookOffset.zoom >= 1) throw new Error('zoom did not change');
  click('btnRecentre');
  if (Math.abs(app.lookOffset.yaw) > 0.001 || Math.abs(app.lookOffset.zoom - 1) > 0.001) throw new Error('recentre did not reset the view');
  if (!document.getElementById('btnRecentre').classList.contains('hidden')) throw new Error('recentre pill still up');
  step(6);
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

check('pause freezes the screen, rules panel is opt-in', () => {
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
  if (app.mode !== 'paused') throw new Error('pause did not open');
  const freeze = document.getElementById('freeze');
  if (freeze.classList.contains('hidden')) throw new Error('freeze bar hidden');
  if (!document.getElementById('pause').classList.contains('hidden')) throw new Error('rules panel should not cover the frozen screen');
  // the frozen frame still renders: HUD stays up
  if (document.getElementById('hud').classList.contains('hidden')) throw new Error('hud hidden while frozen');

  click('frzRules');
  if (document.getElementById('pause').classList.contains('hidden')) throw new Error('rules panel did not open');
  const btns = document.querySelectorAll('#segCam button');
  if (btns.length !== 6) throw new Error(`camera buttons in pause: ${btns.length}`);
  if (!document.querySelector('.key-list')) throw new Error('controls sheet missing');
  clickEl(btns[2]);
  if (app.cameraName() !== 'Chase cam') throw new Error(`pause camera pick failed (${app.cameraName()})`);
  click('btnClose');
  if (!document.getElementById('pause').classList.contains('hidden')) throw new Error('rules panel did not close');
  if (app.mode !== 'paused') throw new Error('closing the rules resumed the match');
  click('frzResume');
  if (app.mode !== 'playing') throw new Error('did not resume after camera pick');
  if (!freeze.classList.contains('hidden')) throw new Error('freeze bar still up');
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
  const before = { x: app.match.ball.x, z: app.match.ball.z, clock: app.match.timeLeft };
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
  if (app.mode !== 'paused') throw new Error(`mode ${app.mode}`);
  if (document.getElementById('freeze').classList.contains('hidden')) throw new Error('freeze bar hidden');
  step(6);
  // frozen means frozen: the sim does not advance while paused
  if (app.match.ball.x !== before.x || app.match.ball.z !== before.z) throw new Error('ball moved while paused');
  if (app.match.timeLeft !== before.clock) throw new Error('clock ran while paused');
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { code: 'KeyP', bubbles: true }));
  if (app.mode !== 'playing') throw new Error('P did not resume');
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
  clickEl(card);
  step(2);
  startMatch();
  step(20);
  if (app.mode !== 'playing') throw new Error('did not restart from menu');
});

check('competition run: custom name, rounds, results', () => {
  // finish the current single match and get back to the menu
  const m = app.match;
  for (let i = 0; i < 4000 && app.mode === 'playing'; i++) {
    if (m.timeLeft > 0.1 && (m.state === 'live' || m.state === 'setpiece')) m.timeLeft = 0.05;
    step(1);
  }
  if (app.mode !== 'over') throw new Error('did not reach full time');
  click('btnMenu');
  step(3);

  clickEl(document.querySelector('#segMode button[data-k="comp"]'));
  step(2);
  const item = document.querySelector('.comp-item[data-id="vawdon"]');
  if (!item) throw new Error('competition list missing Vawdon Cup');
  clickEl(item);
  step(2);
  const comps = document.querySelectorAll('.comp-item');
  if (comps.length < 20) throw new Error(`only ${comps.length} competitions listed`);

  typeInto(document.getElementById('compName'), 'Colombo Invitational');
  clickEl(document.querySelector('#segRounds button[data-n="1"]'));
  step(2);

  startMatch();
  const series = app.series;
  if (!series) throw new Error('no competition series started');
  if (series.name !== 'Colombo Invitational') throw new Error(`series name ${series.name}`);
  if (series.rounds !== 1) throw new Error(`rounds ${series.rounds}`);
  if (series.opponents[0] === 0) throw new Error('competition drew your own club as the opponent');
  const chip = document.getElementById('compChipText').textContent;
  if (!chip.includes('Colombo Invitational')) throw new Error(`chip reads "${chip}"`);

  // play it out
  const cm = app.match;
  for (let i = 0; i < 6000 && app.mode === 'playing'; i++) {
    if (cm.timeLeft > 0.1 && (cm.state === 'live' || cm.state === 'setpiece')) cm.timeLeft = 0.05;
    step(1);
  }
  const panel = document.getElementById('series');
  if (panel.classList.contains('hidden')) throw new Error('competition panel did not open at full time');
  const rows = panel.querySelectorAll('.ser-row');
  if (rows.length !== 1) throw new Error(`expected 1 result row, got ${rows.length}`);
  if (!series.results[0].opponent) throw new Error('result has no opponent');

  click('btnSerNext');
  step(4);
  if (app.series !== null) throw new Error('series should finish after the last round');
  if (app.mode !== 'menu') throw new Error(`expected menu, got ${app.mode}`);
});

check('competition mode can be switched off again', () => {
  clickEl(document.querySelector('#segMode button[data-k="single"]'));
  step(2);
  const wrap = document.getElementById('compWrap');
  if (!wrap.classList.contains('hidden')) throw new Error('competition picker still showing');
  startMatch();
  if (app.series !== null) throw new Error('single match created a competition');
  if (app.mode !== 'playing') throw new Error(`expected playing, got ${app.mode}`);
});

console.log(`\nfinal mode: ${app.mode}, score ${app.match.score.join('-')}, half ${app.match.half}`);
if (errors.length) {
  console.log(`\n${errors.length} FAILURES`);
  console.log(errors.join('\n\n').slice(0, 4000));
  process.exitCode = 1;
} else {
  console.log('\napp boot + gameplay loop OK');
}
