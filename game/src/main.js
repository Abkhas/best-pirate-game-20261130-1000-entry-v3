// EMBERCHART's shell: boot the simulation, wire the helm to keyboard and mouse, run the
// fixed-step-ish loop, and keep the HUD, renderer and sound fed from the same state.

import { createGame, update, consumeEvents, setAim, fireBroadside, adjustDial, allocateCrew, chooseAmmo, dockAt, undock, buyGood, sellGood, shipyardRepair, shipyardHire, shipyardRefit, gaolRansom, gaolPress } from './sim.js';
import { buildCamera, renderScene } from './render.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { setupShot } from './shots.js';
import { angleDelta, bearingTo, clamp } from './util.js';

const canvas = document.getElementById('world');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const state = createGame(7);
// read-only hook for local play-testing and the screenshot harness
if (!window.__ember) window.__ember = state;
const audio = createAudio();
let camera = null;
let started = false;
let dpr = 1;
let viewW = 1280;
let viewH = 720;

const keys = new Set();
const hud = createHud(state, handleAction);

if (shotName) {
  started = true;
  hud.hideStart();
  const mode = setupShot(state, shotName);
  if (mode === 'ledger') hud.openLedger();
  hud.update();
  document.body.classList.add('shot-mode');
}

function begin() {
  if (started) return;
  started = true;
  state.mode = 'sail';
  hud.hideStart();
  audio.start();
}

function handleAction(action, data) {
  switch (action) {
    case 'start':
      begin();
      break;
    case 'dial':
      adjustDial(state, data.key, Number(data.delta));
      break;
    case 'crew':
      allocateCrew(state, data.key, Number(data.delta));
      break;
    case 'ammo':
      chooseAmmo(state, data.key);
      break;
    case 'close-ledger':
      closeLedger();
      return;
    case 'buy':
      if (state.docked) buyGood(state, state.docked, data.key, 1);
      break;
    case 'sell':
      if (state.docked) sellGood(state, state.docked, data.key, 1);
      break;
    case 'repair':
      shipyardRepair(state);
      break;
    case 'hire':
      shipyardHire(state);
      break;
    case 'refit':
      shipyardRefit(state, data.key);
      break;
    case 'ransom':
      gaolRansom(state);
      break;
    case 'press':
      gaolPress(state);
      break;
    case 'card-continue':
      if (state.card?.kind === 'lost') {
        location.reload();
        return;
      }
      state.card = null;
      state.mode = 'sail';
      break;
    default:
      break;
  }
  hud.update();
  if (state.mode === 'ledger') hud.openLedger();
  if (state.mode === 'sail') hud.closeLedger();
}

function openLedger() {
  if (state.mode === 'sail') {
    state.mode = 'ledger';
    state.ledgerOpen = true;
    hud.openLedger();
  } else if (state.mode === 'ledger') {
    closeLedger();
  }
}

function closeLedger() {
  if (!state.ledgerOpen && state.mode !== 'ledger') return;
  if (state.docked) undock(state);
  else {
    state.mode = 'sail';
    state.ledgerOpen = false;
  }
  hud.closeLedger();
}

function dock() {
  if (state.mode === 'ledger') {
    closeLedger();
    return;
  }
  if (state.mode !== 'sail' || !state.nearestPort) return;
  dockAt(state, state.nearestPort);
  hud.openLedger();
}

// ---- input ------------------------------------------------------------------------------

window.addEventListener('keydown', (event) => {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (!started && (key === 'Enter' || key === ' ')) {
    event.preventDefault();
    begin();
    return;
  }
  if (!started) return;
  if (key === ' ' || key === 'Spacebar') {
    event.preventDefault();
    if (state.mode === 'sail') fireBroadside(state, state.aim.side);
    return;
  }
  if (key === 'w' || key === 'ArrowUp') keys.add('up');
  if (key === 's' || key === 'ArrowDown') keys.add('down');
  if (key === 'a' || key === 'ArrowLeft') keys.add('left');
  if (key === 'd' || key === 'ArrowRight') keys.add('right');
  if (key === '1') chooseAmmo(state, 'round');
  if (key === '2') chooseAmmo(state, 'chain');
  if (key === '3') chooseAmmo(state, 'grape');
  if (key === 'l' || key === 'm') openLedger();
  if (key === 'f') dock();
  if (key === 'Escape') {
    if (state.mode === 'ledger') closeLedger();
  }
  if (key === 'q') adjustDial(state, 'speed', 1);
  if (key === 'e') adjustDial(state, 'guns', 1);
});

window.addEventListener('keyup', (event) => {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key === 'w' || key === 'ArrowUp') keys.delete('up');
  if (key === 's' || key === 'ArrowDown') keys.delete('down');
  if (key === 'a' || key === 'ArrowLeft') keys.delete('left');
  if (key === 'd' || key === 'ArrowRight') keys.delete('right');
});

window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('pointermove', (event) => {
  if (!started || state.mode !== 'sail' || state.card) return;
  const rect = canvas.getBoundingClientRect();
  const hit = camera?.unprojectToSea(event.clientX - rect.left, event.clientY - rect.top);
  if (!hit) return;
  const dx = hit.x - state.player.x;
  const dz = hit.z - state.player.z;
  if (Math.hypot(dx, dz) < 4) return;
  setAim(state, Math.atan2(dx, dz));
});

canvas.addEventListener('pointerdown', (event) => {
  if (!started || state.mode !== 'sail' || state.card) return;
  if (event.button !== 0) return;
  fireBroadside(state, state.aim.side);
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());

// ---- frame -------------------------------------------------------------------------------

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = canvas.clientWidth || window.innerWidth;
  viewH = canvas.clientHeight || window.innerHeight;
  canvas.width = Math.max(1, Math.floor(viewW * dpr));
  canvas.height = Math.max(1, Math.floor(viewH * dpr));
}

window.addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;

  if (started) {
    if (!state.shotMode) {
      state.controls.rudder = (keys.has('left') ? -1 : 0) + (keys.has('right') ? 1 : 0);
      state.controls.sail = (keys.has('up') ? 1 : 0) - (keys.has('down') ? 1 : 0);
      update(state, dt);
      audio.play(consumeEvents(state));
      audio.updateWind(state.wind.strength, state.player.speed);
    } else {
      state.time += dt;
      state.camShake = 0;
      if (state.mode === 'ledger' && document.getElementById('ledger').hidden) hud.openLedger();
    }
    if (state.mode !== 'ledger' && !state.card) {
      const turn = clamp(dt * 3.4, 0, 1);
      state.camHeading += angleDelta(state.camHeading, state.player.heading) * turn;
    }
  }

  camera = buildCamera(viewW, viewH, state);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderScene(ctx, state, camera);
  hud.update();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
