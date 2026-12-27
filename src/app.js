import * as THREE from 'three';
import { createAvatar, updateAvatar, getHandPosition } from './render/avatar.js';
import { Match } from './sim/match.js';
import { UI } from './ui/ui.js';
import { SFX } from './audio.js';
import { CLUBS, MATCH_LENGTHS, clamp, teamDir, findCompetition } from './sim/constants.js';
import { customClub, clubParts } from './sim/teams.js';
import { ballTexture } from './render/textures.js';

// Starts the game against a world built by createWorld() (see render/world.js).
// Kept free of renderer construction so it can be driven headlessly in tests.
export function startApp(world, uiRoot, stageEl) {
  const { renderer, scene, camera } = world;
  const ui = new UI(uiRoot);
  const sfx = new SFX();

let match = null;
let avatars = [];
const avByPlayer = new Map();
let mode = 'menu';
let demo = true;
let clockTime = 0;
let shake = 0;
let lastMessage = '';
let lastSeq = 0;
let settings = {
  club: 0, opponent: 1, difficulty: 'normal', length: 'quick',
  mode: 'single', competition: 'twc', compName: '', rounds: 0,
  tutorial: true, coach: true, teams: { home: {}, away: {} },
};
// a competition run: { comp, name, rounds, index, opponents, results }
let series = null;

const isTouch = matchMedia('(hover: none)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');

// Phones and small ("mobile") views skip the tutorials entirely — on a phone the
// warm-up card and the key prompts just cover the pitch and get in the way.
const SMALL_VIEW = '(max-width: 900px)';
// cached so the per-frame coach check does not allocate a MediaQueryList
let mobileView = isTouch;
try {
  const mq = window.matchMedia && window.matchMedia(SMALL_VIEW);
  if (mq) {
    mobileView = isTouch || !!mq.matches;
    const onChange = (e) => { mobileView = isTouch || !!e.matches; };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
} catch { /* no matchMedia — assume desktop */ }
function isMobileView() { return mobileView || isTouch; }

// ------------------------------------------------------------------ props

const ball = new THREE.Mesh(
  new THREE.SphereGeometry(0.115, 24, 18),
  new THREE.MeshStandardMaterial({
    map: ballTexture(), roughness: 0.52, metalness: 0.04,
  }),
);
ball.scale.set(0.74, 0.74, 1.35);
ball.castShadow = true;
scene.add(ball);
const ballBlob = world.ballBlob || null;

const ringGeo = new THREE.RingGeometry(0.5, 0.68, 30);
const ctrlRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
  color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
}));
ctrlRing.rotation.x = -Math.PI / 2;
ctrlRing.position.y = 0.05;
scene.add(ctrlRing);

const targetRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
  color: 0xffe066, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false,
}));
targetRing.rotation.x = -Math.PI / 2;
targetRing.position.y = 0.06;
targetRing.visible = false;
scene.add(targetRing);

const markRing = new THREE.Mesh(
  new THREE.RingGeometry(0.62, 0.78, 32),
  new THREE.MeshBasicMaterial({ color: 0x46e08a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
);
markRing.rotation.x = -Math.PI / 2;
markRing.position.y = 0.055;
markRing.visible = false;
scene.add(markRing);

const retreatLine = new THREE.Mesh(
  new THREE.PlaneGeometry(50, 0.22),
  new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.55, depthWrite: false }),
);
retreatLine.rotation.x = -Math.PI / 2;
retreatLine.position.y = 0.05;
retreatLine.visible = false;
scene.add(retreatLine);

const passLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
const passLine = new THREE.Line(passLineGeo, new THREE.LineBasicMaterial({
  color: 0xffe066, transparent: true, opacity: 0.42,
}));
passLine.visible = false;
scene.add(passLine);

// expanding touch marker pool
const markerMat = () => new THREE.MeshBasicMaterial({
  color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false,
});
const markers = [];
for (let i = 0; i < 8; i++) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.52, 24), markerMat());
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.07;
  m.visible = false;
  m.userData.life = 0;
  scene.add(m);
  markers.push(m);
}
function spawnMarker(x, z, color = 0xffffff) {
  const m = markers.find((k) => k.userData.life <= 0) || markers[0];
  m.position.set(x, 0.07, z);
  m.material.color.setHex(color);
  m.userData.life = 1;
  m.visible = true;
}

// ------------------------------------------------------------------ match

function resolveClubs(opts) {
  const teams = opts.teams || {};
  return [
    customClub(CLUBS[clamp(opts.club | 0, 0, CLUBS.length - 1)] || CLUBS[0], teams.home),
    customClub(CLUBS[clamp(opts.opponent | 0, 0, CLUBS.length - 1)] || CLUBS[1], teams.away),
  ];
}

function buildMatch(opts, isDemo = false) {
  const length = MATCH_LENGTHS.find((l) => l.id === opts.length) ?? MATCH_LENGTHS[0];
  const [homeClub, awayClub] = resolveClubs(opts);
  match = new Match({
    clubs: [homeClub, awayClub],
    difficulty: opts.difficulty,
    halfSeconds: length.seconds,
    humanControl: !isDemo,
    humanTeam: 0,
    firstPossession: 0,
  });
  demo = isDemo;
  lastMessage = '';
  lastSeq = 0;

  for (const a of avatars) scene.remove(a.group);
  avatars = [];
  avByPlayer.clear();
  for (const team of match.teams) {
    for (const p of team.players) {
      const av = createAvatar(team.club, p.number, p.id);
      av.group.position.set(p.x, 0, p.z);
      scene.add(av.group);
      avatars.push(av);
      avByPlayer.set(p.id, av);
    }
  }
  ui.setClubs(match.teams[0].club, match.teams[1].club);
  camPos.set(0, 17, 40);
  camLook.set(0, 1.2, 0);
  ui.setCompetition(
    series && !isDemo ? series.name : null,
    series ? series.index + 1 : 1,
    series ? series.rounds : 1,
  );
  if (!isDemo) {
    ui.hideMenu();
    ui.hideFullTime();
    ui.hideSeries();
    ui.hideTutorial();
    ui.showFreeze(false);
    ui.showPause(false);
    mode = 'playing';
    coachReset();
    const place = series ? `${series.name} · round ${series.index + 1}` : 'Six touches · play the ball';
    ui.flash('TAP OFF', place, '');
    sfx.ensure();
  }
}

// ------------------------------------------------------------------ competition

function makeSeries(opts) {
  const comp = findCompetition(opts.competition);
  const rounds = clamp(Number(opts.rounds) || comp.rounds, 1, 5);
  const opponents = [];
  for (let i = 0; i < rounds; i++) {
    let idx = (Number(opts.opponent) + 1 + i) % CLUBS.length;
    if (idx === Number(opts.club)) idx = (idx + 1) % CLUBS.length;
    opponents.push(idx);
  }
  return {
    comp,
    name: (opts.compName || '').trim() || comp.name,
    rounds,
    index: 0,
    opponents,
    results: [],
  };
}

function seriesOpts() {
  return { ...settings, opponent: series.opponents[series.index] };
}

function recordSeriesResult() {
  const [a, b] = match.score;
  series.results.push({
    opponent: match.teams[1].club.name,
    score: a,
    oppScore: b,
    result: a > b ? 'W' : a === b ? 'D' : 'L',
  });
}

function showSeriesPanel() {
  const done = series.index + 1 >= series.rounds;
  const wins = series.results.filter((r) => r.result === 'W').length;
  const losses = series.results.filter((r) => r.result === 'L').length;
  mode = 'over';
  ui.showSeries({
    title: series.name,
    round: series.index + 1,
    rounds: series.rounds,
    results: series.results,
    done,
    champion: done && wins > losses,
    yourName: match.teams[0].club.name,
  }, {
    next: () => {
      sfx.ui();
      if (done) {
        series = null;
        mode = 'menu';
        ui.showMenu();
        buildMatch(settings, true);
        return;
      }
      series.index += 1;
      buildMatch(seriesOpts(), false);
    },
    menu: () => {
      sfx.ui();
      series = null;
      mode = 'menu';
      ui.showMenu();
      buildMatch(settings, true);
    },
  });
}

// ------------------------------------------------------------------ coach tips

const coach = { used: new Set(), time: 0 };

function coachReset() {
  coach.used.clear();
  coach.time = 0;
  ui.hideCoach();
}

function coachMark(what) {
  if (what) coach.used.add(what);
}

function nearestDefender(p) {
  let best = 99;
  for (const d of match.teams[1 - match.humanTeam].players) {
    const dd = Math.hypot(d.x - p.x, d.z - p.z);
    if (dd < best) best = dd;
  }
  return best;
}

function updateCoach(dt) {
  if (!match || !settings.coach || mode !== 'playing' || demo || isMobileView()) { ui.hideCoach(); return; }
  coach.time += dt;
  if (coach.time > 150 || coach.used.size >= 5) { ui.hideCoach(); return; }
  const m = match;
  if (m.state !== 'live' && m.state !== 'setpiece') { ui.hideCoach(); return; }
  const c = m.controlled;
  if (!c) { ui.hideCoach(); return; }
  const b = m.ball;
  const mine = m.possession === m.humanTeam;

  if (m.state === 'setpiece' && m.setpiece && m.setpiece.team === m.humanTeam && !coach.used.has('quick')) {
    ui.coach('SPACE', 'Quick play-the-ball — catch them walking back');
    return;
  }
  if (mine && b.mode === 'held' && b.carrier === c) {
    const nd = nearestDefender(c);
    if (nd < 4.2 && !coach.used.has('step')) { ui.coach('Q', 'Sidestep — beat this defender'); return; }
    if (nd < 6.5 && !coach.used.has('dummy')) { ui.coach('E', 'Dummy — sell the pass'); return; }
    if (Math.abs(b.z) > 27 && !coach.used.has('dive')) { ui.coach('K', 'Dive — ground it on the line'); return; }
    if (!coach.used.has('pass')) { ui.coach('SPACE', 'Pass backwards to a support runner'); return; }
  } else if (!mine) {
    if (b.mode === 'loose' && Math.hypot(b.x - c.x, b.z - c.z) < 9 && !coach.used.has('dive')) {
      ui.coach('SPACE', 'Dive on the loose ball');
      return;
    }
    if (!coach.used.has('switch')) { ui.coach('C', 'Switch to the nearest defender'); return; }
  }
  ui.hideCoach();
}

function kickOff() {
  series = settings.mode === 'comp' ? makeSeries(settings) : null;
  buildMatch(series ? seriesOpts() : settings, false);
}

ui.onStart = (s) => {
  settings = s;
  sfx.ensure();
  sfx.ui();
  // no tutorials on phones: straight to the tap
  if (settings.tutorial !== false && !isMobileView()) {
    const comp = settings.mode === 'comp' ? findCompetition(settings.competition) : null;
    const customName = (settings.compName || '').trim();
    ui.showTutorial({
      coach: settings.coach,
      competition: comp
        ? { name: customName || comp.name, label: customName ? 'Warm-up' : comp.short, round: 'Round 1' }
        : null,
    }, {
      play: () => { sfx.ui(); kickOff(); },
      back: () => { sfx.ui(); },
    });
    return;
  }
  kickOff();
};
// Freezing the match keeps the 3D frame on screen — no panel over the top
// unless the player asks for the rules.
function pauseGame() {
  if (mode !== 'playing') return;
  mode = 'paused';
  sfx.ui();
  ui.showFreeze(true);
}

function resumeGame() {
  if (mode !== 'paused') return;
  mode = 'playing';
  sfx.ui();
  ui.showFreeze(false);
  ui.showPause(false);
}

ui.onResume = () => { resumeGame(); };
ui.onRules = () => { sfx.ui(); ui.showPause(true); };
ui.onCloseRules = () => { sfx.ui(); ui.showPause(false); };
ui.onRecentre = () => { sfx.ui(); recentreCamera(); };

// the touch button follows the game state: PASS / PLAY / DIVE
function updateActionLabel() {
  if (!match) return;
  let label = 'PASS';
  if (match.state === 'setpiece') {
    label = match.setpiece && match.setpiece.team === match.humanTeam ? 'PLAY' : 'DIVE';
  } else if (match.possession !== match.humanTeam) {
    label = 'DIVE';
  }
  ui.setActionLabel(label);
}
ui.onQuit = () => {
  mode = 'menu';
  series = null;
  ui.showFreeze(false);
  ui.showPause(false);
  ui.showMenu();
  ui.hideSeries();
  ui.setCompetition(null);
  buildMatch(settings, true);
};

// ---------------------------------------------------------------- cameras

const CAMERAS = [
  { id: 'broadcast', name: 'Broadcast' },
  { id: 'behind', name: 'Behind ball' },
  { id: 'chase', name: 'Chase cam' },
  { id: 'high', name: 'High wide' },
  { id: 'side', name: 'Sideline' },
  { id: 'orbit', name: 'Orbit' },
];

let camIndex = 0;
let camSnap = true;
let orbitAngle = 0;

const camPos = new THREE.Vector3(0, 20, 44);
const camLook = new THREE.Vector3(0, 1.2, 0);
const camDes = new THREE.Vector3(0, 20, 44);
const lookDes = new THREE.Vector3(0, 1.2, 0);

function cameraName() { return CAMERAS[camIndex].name; }

function setCamera(i) {
  const n = CAMERAS.length;
  camIndex = ((Math.round(i) % n) + n) % n;
  camSnap = true;
  ui.setCamera(cameraName());
  ui.setCameraList(CAMERAS.map((c) => c.name), camIndex);
}

function cycleCamera(d = 1) {
  setCamera(camIndex + d);
  ui.tick(`Camera · ${cameraName()}`);
}

ui.setCameraList(CAMERAS.map((c) => c.name), camIndex);
ui.setCamera(cameraName());
ui.onCamera = (i) => { setCamera(i); ui.tick(`Camera · ${cameraName()}`); };

// --- framing helpers: the ball and the player you are steering must both stay
// on screen, whatever rig is running.

const UP = new THREE.Vector3(0, 1, 0);
const focus = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const ballPt = new THREE.Vector3();
const ctrlPt = new THREE.Vector3();
let hasCtrl = false;

// free look: drag the pitch to orbit the view around the action
const look = { yaw: 0, pitch: 0, zoom: 1, idle: 9, dragging: false };

const lookOffsetActive = () => Math.abs(look.yaw) > 0.002 || Math.abs(look.pitch) > 0.002 || Math.abs(look.zoom - 1) > 0.002;

function panCamera(dxPx, dyPx) {
  look.yaw -= dxPx * 0.0055;
  look.pitch = clamp(look.pitch + dyPx * 0.0035, -0.9, 1.6);
  look.idle = 0;
  look.dragging = true;
  ui.showRecentre(lookOffsetActive());
}

function zoomCamera(factor) {
  look.zoom = clamp(look.zoom * factor, 0.5, 2.4);
  look.idle = 0;
  ui.showRecentre(lookOffsetActive());
}

function recentreCamera() {
  look.yaw = 0;
  look.pitch = 0;
  look.zoom = 1;
  look.idle = 9;
  camSnap = true;
  ui.showRecentre(false);
}

function updateFocus() {
  const b = match.ball;
  const c = match.controlled;
  hasCtrl = !!c;
  ballPt.set(b.x, 1.0, b.z);
  if (c) ctrlPt.set(c.x, 1.0, c.z);
  // follow the ball mostly, but lean toward the player you are driving so the
  // defender you control never drifts off the screen
  focus.copy(ballPt);
  if (c) focus.lerp(ctrlPt, 0.38);
}

// pull the camera back until both the ball and the controlled player fit
function fitDistance(lookV, camV, fovDeg) {
  const aspect = camera.aspect || 1.6;
  const vHalf = (fovDeg * Math.PI) / 180 / 2;
  const hHalf = Math.atan(Math.tan(vHalf) * aspect);
  const half = Math.max(0.12, Math.min(vHalf, hHalf) * 0.82);
  let need = ballPt.distanceTo(lookV);
  if (hasCtrl) need = Math.max(need, ctrlPt.distanceTo(lookV));
  const want = need / Math.tan(half);
  const base = camV.distanceTo(lookV);
  if (!Number.isFinite(want) || want <= base) return base;
  return Math.min(want, base * 2.4);
}

function applyLook(camV, lookV) {
  if (!lookOffsetActive()) return;
  tmpA.copy(camV).sub(lookV);
  tmpA.applyAxisAngle(UP, look.yaw);
  tmpA.multiplyScalar(look.zoom);
  tmpA.y = Math.max(2.2, tmpA.y + look.pitch * 9);
  camV.copy(lookV).add(tmpA);
}

function updateCamera(dt, force = false) {
  if (demo) {
    const a = clockTime * 0.045;
    const tx = Math.sin(a) * 50;
    const tz = Math.cos(a) * 56;
    const ty = 27 + Math.sin(a * 1.7) * 4;
    if (force) camPos.set(tx, ty, tz);
    else camPos.lerp(new THREE.Vector3(tx, ty, tz), 1 - Math.exp(-2 * dt));
    camera.position.copy(camPos);
    camera.lookAt(0, 0, -2);
    return;
  }
  if (!match) return;

  const b = match.ball;
  const atk = teamDir(match.possession ?? 0);
  let fovTarget = 44, followK = 5.2, lookK = 6.5;

  updateFocus();
  const fx = focus.x, fz = focus.z;

  switch (CAMERAS[camIndex].id) {
    // classic TV angle, high and side-on, tracking the ball up and down
    case 'broadcast': {
      const tx = clamp(fx * 0.62, -16, 16);
      const tz = clamp(fz + 25.5, -30, 68);
      camDes.set(tx, Math.abs(fz) > 24 ? 14.2 : 15.8, tz);
      lookDes.set(fx * 0.8, 1.3, fz - 8);
      fovTarget = 44; followK = 5.2; lookK = 6.5;
      break;
    }
    // low and directly behind the attacking side, looking downfield
    case 'behind': {
      camDes.set(
        clamp(fx * 0.85, -16, 16),
        8.4,
        clamp(fz - atk * 11.5, -62, 70),
      );
      lookDes.set(fx * 0.9, 1.0, fz + atk * 13);
      fovTarget = 52; followK = 4.4; lookK = 5.8;
      break;
    }
    // over the shoulder of whoever you are steering
    case 'chase': {
      const p = match.controlled || (b.mode === 'held' && b.carrier);
      if (p) {
        const fx2 = Math.sin(p.facing), fz2 = Math.cos(p.facing);
        camDes.set(p.x - fx2 * 6.2, 4.3, p.z - fz2 * 6.2);
        lookDes.set(p.x + fx2 * 10, 1.05, p.z + fz2 * 10);
      }
      fovTarget = 60; followK = 8.0; lookK = 9.0;
      break;
    }
    // coaching-box view: the whole line in frame
    case 'high': {
      camDes.set(clamp(fx * 0.35, -10, 10), 34, clamp(fz + 40, -16, 74));
      lookDes.set(fx * 0.5, 0, fz - 6);
      fovTarget = 46; followK = 3.0; lookK = 3.8;
      break;
    }
    // across the field from the far touchline
    case 'side': {
      const side = b.x >= 0 ? -1 : 1;
      camDes.set(side * 33, 6.6, clamp(fz * 0.9, -52, 58));
      lookDes.set(fx * 0.55, 1.25, fz);
      fovTarget = 50; followK = 4.0; lookK = 5.5;
      break;
    }
    // lazy orbit for showing off the field
    case 'orbit':
    default: {
      orbitAngle += dt * 0.16;
      camDes.set(
        Math.sin(orbitAngle) * 30 + fx * 0.4,
        15 + Math.sin(orbitAngle * 0.7) * 4,
        Math.cos(orbitAngle) * 32 + fz * 0.4,
      );
      lookDes.set(fx, 1.0, fz);
      fovTarget = 48; followK = 2.4; lookK = 4.0;
      break;
    }
  }

  // free look: orbit / tilt / zoom around the focus point
  if (!look.dragging) look.idle += dt;
  if (!look.dragging && look.idle > 5 && lookOffsetActive()) {
    const k = 1 - Math.exp(-1.6 * dt);
    look.yaw += (0 - look.yaw) * k;
    look.pitch += (0 - look.pitch) * k;
    look.zoom += (1 - look.zoom) * k;
    if (!lookOffsetActive()) { look.yaw = 0; look.pitch = 0; look.zoom = 1; ui.showRecentre(false); }
  }
  applyLook(camDes, lookDes);

  // keep the ball and your player inside the frame
  tmpB.copy(camDes).sub(lookDes);
  const dist = tmpB.length() || 1;
  const fit = fitDistance(lookDes, camDes, fovTarget);
  if (fit > dist) {
    tmpB.multiplyScalar(fit / dist);
    camDes.copy(lookDes).add(tmpB);
  }

  camPos.y = Math.max(1.7, camPos.y);
  const kPos = force || camSnap ? 1 : 1 - Math.exp(-followK * dt);
  const kLook = force || camSnap ? 1 : 1 - Math.exp(-lookK * dt);
  camSnap = false;
  camPos.lerp(camDes, kPos);
  camLook.lerp(lookDes, kLook);

  let sx = 0, sy = 0;
  if (shake > 0) {
    sx = (Math.random() - 0.5) * shake * 0.5;
    sy = (Math.random() - 0.5) * shake * 0.35;
    shake = Math.max(0, shake - dt * 1.8);
  }
  camera.position.set(camPos.x + sx, Math.max(1.6, camPos.y + sy), camPos.z);
  camera.lookAt(camLook);
  const target = match.state === 'try' ? fovTarget * 0.86 : fovTarget;
  camera.fov += (target - camera.fov) * (1 - Math.exp(-4 * dt));
  camera.updateProjectionMatrix();
}

// --- drag the pitch to look around (mouse or finger), pinch to zoom
function bindLookControls(el) {
  if (!el || typeof el.addEventListener !== 'function') return;
  const pointers = new Map();
  let pinchStart = 0;
  let moved = 0;

  const dist = () => {
    const [a, b2] = [...pointers.values()];
    return Math.hypot(a.x - b2.x, a.y - b2.y);
  };

  el.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0;
    look.dragging = true;
    look.idle = 0;
    if (pointers.size === 2) pinchStart = dist();
    if (el.setPointerCapture) { try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
  });

  el.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved < 3) return;            // a tap is not a look
      panCamera(dx, dy);
    } else if (pointers.size === 2 && pinchStart > 0) {
      const d = dist();
      if (Math.abs(d - pinchStart) > 6) {
        zoomCamera(d / pinchStart > 1 ? 1.02 : 0.98);
        pinchStart = d;
      }
    }
  });

  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      look.dragging = false;
      look.idle = 0;
    }
    pinchStart = 0;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('pointerleave', end);
}

bindLookControls(renderer.domElement);

// ---------------------------------------------------------------- visuals

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

function updateVisuals(dt) {
  if (!match) return;
  for (const team of match.teams) {
    for (const p of team.players) {
      const av = avByPlayer.get(p.id);
      if (av) updateAvatar(av, p, dt, clockTime);
    }
  }

  const b = match.ball;
  if (ballBlob) {
    ballBlob.position.x = b.x;
    ballBlob.position.z = b.z;
    const air = b.mode === 'held' ? 1.3 : (b.mode === 'flight' || b.mode === 'loose' ? b.y : 0);
    ballBlob.scale.setScalar(Math.max(0.55, 1 - air * 0.35));
    ballBlob.material.opacity = Math.max(0.06, 0.3 - air * 0.12);
  }
  if (b.mode === 'held' && b.carrier) {
    const av = avByPlayer.get(b.carrier.id);
    if (av) {
      getHandPosition(av, tmpV);
      ball.position.copy(tmpV);
      ball.position.y = Math.min(tmpV.y, 1.55);
      ball.rotation.set(0.15, b.carrier.facing, 0.35);
    }
  } else {
    ball.position.set(b.x, b.mode === 'loose' ? Math.max(0.11, b.y) : b.y, b.z);
    if (b.mode === 'flight') {
      ball.rotation.x += dt * 13;
      ball.rotation.z += dt * 5;
    } else {
      ball.rotation.x = 0;
      ball.rotation.z = 0;
      ball.rotation.y += dt * (b.spin > 0 ? 3 : 0);
    }
  }

  // effector markers
  for (const m of markers) {
    if (m.userData.life > 0) {
      m.userData.life -= dt * 2.1;
      const u = 1 - Math.max(0, m.userData.life);
      m.scale.setScalar(1 + u * 3.2);
      m.material.opacity = Math.max(0, m.userData.life) * 0.75;
      if (m.userData.life <= 0) m.visible = false;
    }
  }

  // controlled player ring
  const c = !demo && mode === 'playing' ? match.controlled : null;
  if (c) {
    ctrlRing.visible = true;
    ctrlRing.position.set(c.x, 0.05, c.z);
    const s = 1 + Math.sin(clockTime * 7) * 0.07;
    ctrlRing.scale.setScalar(s);
    ctrlRing.material.color.setHex(match.possession === match.humanTeam ? 0xffffff : 0xff6b6b);
  } else {
    ctrlRing.visible = false;
  }

  // pass target preview
  let target = null;
  if (!demo && match.humanControl && match.possession === match.humanTeam
      && match.ball.mode === 'held' && match.ball.carrier) {
    target = match.bestPassTarget(match.ball.carrier, match.input.x, match.input.z);
  }
  if (target && target !== match.ball.carrier) {
    targetRing.visible = true;
    targetRing.position.set(target.x, 0.06, target.z);
    targetRing.scale.setScalar(1 + Math.sin(clockTime * 8) * 0.08);
    passLine.visible = true;
    const pos = passLineGeo.attributes.position;
    pos.setXYZ(0, match.ball.carrier.x, 1.0, match.ball.carrier.z);
    pos.setXYZ(1, target.x, 0.15, target.z);
    pos.needsUpdate = true;
  } else {
    targetRing.visible = false;
    passLine.visible = false;
  }

  // mark + defensive retreat line while play is restarting
  const sp = match.setpiece;
  const showMark = !demo && match.state === 'setpiece' && sp;
  markRing.visible = !!showMark;
  retreatLine.visible = !!showMark;
  if (showMark) {
    const dir = sp.team === 0 ? -1 : 1;
    markRing.position.set(sp.mark.x, 0.055, sp.mark.z);
    markRing.scale.setScalar(1 + Math.sin(clockTime * 5) * 0.06);
    retreatLine.position.set(0, 0.05, sp.mark.z + dir * sp.gap);
  }
}

// ---------------------------------------------------------------- input

const keys = new Set();
const touchInput = { x: 0, z: 0, active: false };

function ensureAudio() { sfx.ensure(); }

// One context button does the obvious thing: play the ball quickly at a
// restart, pass when your side has it, otherwise dive at the ball.
function primaryAction() {
  if (!match) return;
  if (match.state === 'setpiece') {
    // only your own play-the-ball can be rushed
    if (match.setpiece && match.setpiece.team === match.humanTeam && match.rushSetPiece()) coachMark('quick');
    return;
  }
  if (match.possession === match.humanTeam) { coachMark('pass'); match.humanPass(false); }
  else { coachMark('dive'); match.humanDive(); }
}

function buzz(pattern) {
  if (!isTouch) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  } catch (e) { /* ignore */ }
}

function isTyping(target) {
  if (!target) return false;
  const tag = (target.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
}

window.addEventListener('keydown', (e) => {
  // team names, competition names and anything else typed into a field:
  // spaces and arrows belong to the field, not to the game
  if (isTyping(e.target)) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (mode === 'playing') pauseGame();
    else if (mode === 'paused') resumeGame();
  }
  if (e.code === 'KeyM') {
    const m = sfx.toggleMute();
    ui.tick(m ? 'Sound off' : 'Sound on');
  }
  if ((mode === 'playing' || mode === 'paused') && /^Digit[1-6]$/.test(e.code)) {
    setCamera(Number(e.code.slice(5)) - 1);
    ui.tick(`Camera · ${cameraName()}`);
  }
  if (mode === 'playing' && match) {
    switch (e.code) {
      case 'Space': ensureAudio(); primaryAction(); break;
      case 'KeyK': ensureAudio(); coachMark('dive'); match.humanDive(); break;
      case 'KeyJ': ensureAudio(); coachMark('pass'); match.humanPass(true); break;
      case 'KeyQ': ensureAudio(); coachMark('step'); match.humanStep(); break;
      case 'KeyE': ensureAudio(); coachMark('dummy'); match.humanDummy(); break;
      case 'KeyC': coachMark('switch'); match.switchDefender(); break;
      case 'KeyV': cycleCamera(1); break;
      default: break;
    }
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

function readInput(dt) {
  if (!match) return;
  let x = 0, z = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) z -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) z += 1;
  if (touchInput.active) { x += touchInput.x; z += touchInput.z; }
  const len = Math.hypot(x, z);
  if (len > 1) { x /= len; z /= len; }
  match.input.x = x;
  match.input.z = z;
  match.input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || (touchInput.active && Math.hypot(touchInput.x, touchInput.z) > 0.82);
}

// touch joystick
const stick = document.getElementById('stick');
const knob = document.getElementById('knob');
let stickId = null;

function stickMove(e) {
  const r = stick.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = (e.clientX - cx) / (r.width / 2);
  let dy = (e.clientY - cy) / (r.height / 2);
  const len = Math.hypot(dx, dy);
  if (len > 1) { dx /= len; dy /= len; }
  touchInput.x = dx;
  touchInput.z = dy;
  touchInput.active = true;
  knob.style.transform = `translate(${dx * 34}px, ${dy * 34}px)`;
}
stick.addEventListener('pointerdown', (e) => {
  stickId = e.pointerId;
  stick.setPointerCapture(e.pointerId);
  stickMove(e);
  ensureAudio();
});
stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) stickMove(e); });
const stickEnd = (e) => {
  if (e.pointerId !== stickId) return;
  stickId = null;
  touchInput.active = false;
  touchInput.x = 0; touchInput.z = 0;
  knob.style.transform = '';
};
stick.addEventListener('pointerup', stickEnd);
stick.addEventListener('pointercancel', stickEnd);

function onButton(id, fn) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    ensureAudio();
    if (match && mode === 'playing') fn();
  });
}
onButton('btnAction', () => primaryAction());
onButton('btnStep', () => match.humanStep());
onButton('btnDummy', () => match.humanDummy());
onButton('btnLong', () => match.humanPass(true));
onButton('btnDive', () => match.humanDive());
onButton('btnSwitch', () => match.switchDefender());

// pause / mute buttons in HUD
const btnPause = document.getElementById('btnPause');
const btnMute = document.getElementById('btnMute');
if (btnPause) btnPause.addEventListener('click', () => {
  if (mode === 'playing') pauseGame();
  else if (mode === 'paused') resumeGame();
});
if (btnMute) btnMute.addEventListener('click', () => {
  const m = sfx.toggleMute();
  ui.tick(m ? 'Sound off' : 'Sound on');
});

// ---------------------------------------------------------------- events

function subForMessage() {
  if (!match) return '';
  if (match.state === 'try') {
    const t = match.ball.lastTeam;
    return `${match.teams[t].club.name} · +1 point`;
  }
  return '';
}

function handleEvents() {
  const events = match.drainEvents();
  for (const e of events) {
    switch (e.type) {
      case 'touch':
        sfx.touch();
        buzz(18);
        spawnMarker(e.x, e.z, 0xffffff);
        ui.tick(`Touch ${Math.min(e.touches, 6)}`);
        break;
      case 'whistle':
        sfx.whistle(e.kind);
        break;
      case 'pass':
        sfx.pass();
        break;
      case 'catch':
        sfx.catch();
        break;
      case 'try':
        sfx.try();
        buzz([28, 40, 60]);
        shake = 1;
        break;
      case 'intercept':
        sfx.bad();
        shake = 0.7;
        break;
      case 'dive':
        sfx.noise(0.08, 1200, 0.05);
        if (e.withBall) spawnMarker(match.ball.x, match.ball.z, 0x9be564);
        break;
      case 'step':
        buzz(10);
        sfx.noise(0.05, 700, 0.045);
        ui.tick('Sidestep');
        break;
      case 'dummy':
        sfx.noise(0.05, 480, 0.035);
        ui.tick(e.fooled > 0 ? `Dummy · sold ${e.fooled}` : 'Dummy');
        break;
      case 'quickball':
        sfx.whistle('short');
        ui.tick('Quick play-the-ball');
        break;
      case 'nopass':
        ui.tick('No one to pass to');
        break;
      case 'halftime':
        sfx.whistle('long');
        ui.flash('HALF TIME', `${match.score[0]} — ${match.score[1]}`, '');
        break;
      case 'fulltime':
        onFullTime();
        break;
      case 'grounding':
        spawnMarker(match.ball.x, match.ball.z, 0xffe066);
        break;
      case 'handover':
        spawnMarker(e.mark.x, e.mark.z, 0xff8080);
        break;
      default:
        break;
    }
  }

  if (match.message && match.messageSeq !== lastSeq) {
    lastSeq = match.messageSeq;
    lastMessage = match.message;
    const bad = /HANDOVER|CANNOT|SIXTH|TOUCHED/i.test(match.message);
    const kind = match.state === 'try' ? 'try' : bad ? 'bad' : '';
    ui.flash(match.message, subForMessage(), kind);
  }
}

function onFullTime() {
  if (series) {
    recordSeriesResult();
    showSeriesPanel();
    return;
  }
  mode = 'over';
  ui.showFullTime(match, {
    again: () => { sfx.ui(); buildMatch(settings, false); },
    menu: () => {
      sfx.ui();
      mode = 'menu';
      ui.hideFullTime();
      ui.showMenu();
      buildMatch(settings, true);
    },
  });
}

// ---------------------------------------------------------------- loop

let last = performance.now();
let running = false;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  clockTime += dt;

  if (mode === 'playing' && match) {
    readInput(dt);
    match.update(dt);
    handleEvents();
    if (mode === 'playing') ui.update(match, dt);
    if (mode === 'playing') updateCoach(dt);
    if (mode === 'playing') updateActionLabel();
    updateVisuals(dt);
    updateCamera(dt);
  } else if (mode === 'paused') {
    // hold the frame
  } else {
    // menu / over: live demo in the background
    if (match) {
      match.update(dt);
      match.drainEvents();
      if (demo && match.state === 'fulltime') buildMatch(settings, true);
    }
    updateVisuals(dt);
    updateCamera(dt);
  }

  renderer.render(scene, camera);
  if (running) requestAnimationFrame(frame);
}

  window.addEventListener('resize', () => {
    if (typeof window === 'undefined') return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  function start() {
    if (running) return;
    running = true;
    buildMatch(settings, true);
    ui.showMenu();
    last = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    requestAnimationFrame(frame);
  }

  return {
    start,
    stop() { running = false; },
    frame, ui, sfx, camera, renderer, scene,
    cameras: CAMERAS.map((c) => c.id),
    panCamera, zoomCamera, recentreCamera,
    get lookOffset() { return { yaw: look.yaw, pitch: look.pitch, zoom: look.zoom }; },
    get series() { return series; },
    coach, kickOff, isMobileView, isTouch,
    cameraName,
    setCamera,
    cycleCamera,
    get match() { return match; },
    get mode() { return mode; },
    set demo(v) { demo = v; },
    buildMatch,
    settings: () => ({ ...settings }),
  };
}
