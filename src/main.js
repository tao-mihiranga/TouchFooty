import { createWorld } from './render/world.js';
import { startApp } from './app.js';

const boot = document.getElementById('boot');
const bootSub = document.getElementById('bootSub');
const bootErr = document.getElementById('bootErr');

function fail(message) {
  if (boot) boot.classList.remove('gone');
  if (bootSub) bootSub.textContent = 'Something went wrong starting the game.';
  if (bootErr) bootErr.textContent = String(message);
  console.error(message);
}

function ready() {
  if (boot) boot.classList.add('gone');
}

function webglSupport() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

try {
  if (!webglSupport()) {
    throw new Error('This browser could not create a WebGL context. Enable hardware acceleration or try another browser.');
  }
  const stage = document.getElementById('stage');
  if (!stage) throw new Error('#stage element missing from index.html');

  const world = createWorld(stage);
  const app = startApp(world, document.getElementById('ui'), stage);
  app.start();
  window.__tf = app;
  ready();
} catch (err) {
  fail(err && err.stack ? err.stack : err);
}

// surface anything else that explodes so the screen is never silently blank
window.addEventListener('error', (e) => {
  if (!window.__tf) fail(e.message || 'Unknown error');
});
window.addEventListener('unhandledrejection', (e) => {
  if (!window.__tf) fail(e.reason && e.reason.message ? e.reason.message : e.reason);
});
